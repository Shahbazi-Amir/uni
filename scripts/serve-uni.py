#!/usr/bin/env python3
"""M03: foreground, course-scoped loopback server; no external dependencies."""
import argparse
import hmac
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import re
import secrets
import signal
import subprocess
from urllib.parse import urlsplit

COURSE_ID = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*\Z')
JSON_PATH = re.compile(r'(?:[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.json\Z')
ASSET_PATH = re.compile(r'public-assets/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:pdf|mp3|m4a|wav|ogg|flac|webm)\Z', re.I)
FIGURE_PATH = re.compile(r'public-assets/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:png|jpe?g)\Z', re.I)
ENGINE = {'engine/core/'+name for name in ('preview.html','preview.mjs','manifest.mjs','course-loader.mjs','shell.mjs','study-store.mjs','study-panel.mjs','exit-panel.mjs','activity-store.mjs','attempt-store.mjs','personal-panel.mjs','private-backup.mjs','backup-panel.mjs','resource-directory.mjs','course-transfer.mjs','ml-review-panel.mjs')} | {'engine/media/'+name for name in ('pdf-panel.mjs','audio-panel.mjs','media-state.mjs','media-library.mjs','pdf-renderer.mjs','course-intake.mjs','video-panel.mjs')}
ENGINE |= {'engine/assessment/question-bank.mjs','engine/assessment/assessment-panel.mjs','engine/assessment/private-assessment-intake.mjs','engine/import/legacy-activity.mjs'}
PDFJS_ROOT = Path(__file__).resolve().parents[1] / 'node_modules/pdfjs-dist'
MIME = {'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.pdf':'application/pdf','.mp3':'audio/mpeg','.m4a':'audio/mp4','.wav':'audio/wav','.ogg':'audio/ogg','.flac':'audio/flac','.webm':'audio/webm','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.bcmap':'application/octet-stream','.pfb':'application/octet-stream','.ttf':'font/ttf','.otf':'font/otf','.wasm':'application/wasm'}


def contained_file(root, relative):
    """Reject symlinks at every level, including the final file."""
    path = root
    for part in relative.split('/'):
        if part in ('','.','..') or '\\' in part:
            raise ValueError('Unsafe path')
        path = path / part
        if path.is_symlink():
            raise ValueError('Symlink denied')
    if not path.is_file() or not path.resolve().is_relative_to(root):
        raise ValueError('Not a contained regular file')
    return path


def build_allowlist(root, course):
    if not COURSE_ID.fullmatch(course):
        raise ValueError('Invalid course id')
    prefix = 'courses/'+course+'/'
    manifest_path = prefix+'course.json'
    manifest = json.loads(contained_file(root, manifest_path).read_text(encoding='utf-8'))
    if not isinstance(manifest, dict) or manifest.get('id') != course or manifest.get('schemaVersion') != 1:
        raise ValueError('Invalid course manifest')
    registry = manifest.get('sourceRegistry')
    if not isinstance(registry, str) or not JSON_PATH.fullmatch(registry):
        raise ValueError('Invalid source registry path')
    registry_path = prefix+registry
    sources = json.loads(contained_file(root, registry_path).read_text(encoding='utf-8'))
    if not isinstance(sources, list):
        raise ValueError('Invalid source registry')
    allowed = ENGINE | {manifest_path, registry_path, prefix+'questions/registry.json'}
    # Never serve an asset solely because it exists in public-assets.
    candidates = {}
    source_map = {s.get('id'):s for s in sources if isinstance(s, dict) and isinstance(s.get('id'),str)}
    def approved(s):
        return isinstance(s,dict) and s.get('reviewStatus') == 'verified' and s.get('publicationStatus') == 'approved' and isinstance(s.get('rightsEvidence'),str) and bool(s['rightsEvidence'].strip())
    for source in sources:
        if not isinstance(source, dict):
            raise ValueError('Invalid source record')
        asset = source.get('assetPath')
        if not isinstance(asset, str) or not (ASSET_PATH.fullmatch(asset) or FIGURE_PATH.fullmatch(asset)):
            continue
        permitted = approved(source)
        if FIGURE_PATH.fullmatch(asset):
            parent_id = source.get('parentSourceId')
            parent = source_map.get(parent_id) if isinstance(parent_id,str) else None
            permitted = permitted and source.get('kind') == 'figure' and approved(parent) and parent.get('kind') in ('exam','exercise','solution','solutions','answer-key','answer_key','official-solution') and parent_id != source.get('id')
            permitted = permitted and all(x.get('kind')=='figure' and x.get('parentSourceId')==parent_id for x in sources if isinstance(x,dict) and x.get('assetPath')==asset)
        elif source.get('kind')=='figure':
            permitted = False
        elif source.get('kind') in ('slide','slides','note','notes','exam','exercise','solution','solutions','answer-key','answer_key','official-solution'):
            permitted = permitted and asset.lower().endswith('.pdf')
        elif source.get('kind') in ('audio','podcast'):
            permitted = permitted and not asset.lower().endswith('.pdf')
        candidates[asset] = candidates.get(asset, True) and permitted
    return allowed | {prefix+asset for asset, allowed in candidates.items() if allowed}

def pdfjs_allowlist():
    try:
        # Only the installed pinned browser distribution, not arbitrary node_modules.
        if PDFJS_ROOT.is_symlink() or PDFJS_ROOT.parent.is_symlink() or not PDFJS_ROOT.is_dir():
            return set()
        package = json.loads(contained_file(PDFJS_ROOT.resolve(), 'package.json').read_text(encoding='utf-8'))
        if package.get('name') != 'pdfjs-dist' or package.get('version') != '4.10.38':
            return set()
        result = {'build/pdf.mjs','build/pdf.worker.mjs'}
        for name in ('cmaps','standard_fonts','wasm'):
            folder = PDFJS_ROOT/name
            if folder.is_dir() and not folder.is_symlink():
                result.update(name+'/'+p.name for p in folder.iterdir() if re.fullmatch(r'[A-Za-z0-9_.-]+',p.name) and not p.is_symlink() and p.is_file() and p.suffix.lower() in MIME)
        return {'vendor/pdfjs/'+p for p in result if contained_file(PDFJS_ROOT.resolve(),p)}
    except (OSError,ValueError,TypeError):
        return set()


class Server(HTTPServer):
    allow_reuse_address = True
    timeout = 0.25

    def __init__(self, root, course, port, staged=False, intake=False, review=False):
        self.root = root.resolve()
        self.course = course
        self.data_root = self.root
        if staged:
            for name in ('local','course-imports'):
                self.data_root = self.data_root / name
                if self.data_root.is_symlink() or not self.data_root.is_dir():
                    raise ValueError('Unsafe or missing staged course directory')
        self.allowed = (ENGINE if intake else build_allowlist(self.data_root, course)) | pdfjs_allowlist()
        self.review = review
        self.review_files = {}
        if review:
            # Run the existing frozen-HTML migration, in memory, without staging or overwriting files.
            result = subprocess.run(['node', str(self.root/'scripts/migrate-ml.mjs'), '--review-json'], cwd=self.root, capture_output=True, check=True, timeout=30)
            draft = json.loads(result.stdout)
            if draft['manifest']['id'] != 'machine-learning' or draft['report']['questions'] != 116:
                raise ValueError('Unexpected ML review draft')
            prefix = 'courses/machine-learning/'
            self.review_files = {prefix+name:json.dumps(draft[key],ensure_ascii=False).encode('utf-8') for name,key in [('course.json','manifest'),('sources/registry.json','sources'),('questions/registry.json','questions'),('review.json','report'),('exclusions.json','exclusions')]}
        self.token = secrets.token_urlsafe(32)
        self.stopping = False
        super().__init__(('127.0.0.1', port), Handler)
        self.host = f'127.0.0.1:{self.server_port}'
        self.origin = 'http://'+self.host

    def get_request(self):
        sock, address = super().get_request()
        sock.settimeout(3)
        return sock, address


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, status, data=b'', mime='text/plain; charset=utf-8', head=False):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Connection','close')
        self.end_headers()
        if not head:
            self.wfile.write(data)

    def host_ok(self):
        return self.headers.get_all('Host') == [self.server.host]

    def read_route(self, head=False):
        if not self.host_ok():
            return self.reply(403, head=head)
        # Do not normalize/percent-decode incoming paths. Only exact allowlisted names.
        try:
            parsed = urlsplit(self.path)
        except ValueError:
            return self.reply(400, head=head)
        if parsed.scheme or parsed.netloc or not parsed.path.startswith('/') or parsed.fragment:
            return self.reply(400, head=head)
        if parsed.path == '/__uni/session':
            return self.reply(200, json.dumps({'token':self.server.token}).encode(), MIME['.json'], head)
        if parsed.path == '/__uni/catalog':
            return self.reply(200, json.dumps({'mlReview':self.server.review}).encode(), MIME['.json'], head)
        relative = parsed.path[1:]
        if relative in self.server.review_files:
            return self.reply(200, self.server.review_files[relative], MIME['.json'], head)
        if relative not in self.server.allowed:
            return self.reply(404, head=head)
        try:
            path = contained_file(PDFJS_ROOT.resolve(), relative[len('vendor/pdfjs/'):]) if relative.startswith('vendor/pdfjs/') else contained_file(self.server.data_root if relative.startswith('courses/') else self.server.root, relative)
            data = path.read_bytes()
        except (ValueError, OSError):
            return self.reply(404, head=head)
        return self.reply(200, data, MIME[path.suffix.lower()], head)

    def do_GET(self):
        self.read_route()

    def do_HEAD(self):
        self.read_route(head=True)

    def do_POST(self):
        if not self.host_ok() or self.headers.get_all('Origin') != [self.server.origin]:
            return self.reply(403)
        if self.path != '/__uni/exit':
            return self.reply(404)
        token = self.headers.get('X-UNI-Session','')
        if not hmac.compare_digest(token.encode(), self.server.token.encode()):
            return self.reply(403)
        if self.headers.get('Content-Length','0') != '0' or self.headers.get('Transfer-Encoding'):
            return self.reply(400)
        self.server.stopping = True
        self.reply(200, b'{"stopped":true}', MIME['.json'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('course',nargs='?')
    parser.add_argument('--intake',action='store_true',help='Start private course intake without any registered course.')
    parser.add_argument('--port', type=int, default=8765, help='Use the same port for persistent browser storage; 0 chooses an available test port.')
    parser.add_argument('--review', action='store_true',help='Unified private intake and frozen ML review; no file writes.')
    parser.add_argument('--staged', action='store_true', help='Read a locally staged course; engine remains in repository root.')
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    if args.review:
        if args.course or args.staged: parser.error('--review cannot be combined with a course or --staged')
        args.intake = True
    if args.intake and (args.course or args.staged) or not args.intake and not args.course:
        parser.error('Choose a course or --intake (without --staged).')
    try:
        with Server(args.root, args.course, args.port, args.staged,args.intake,args.review) as server:
            def stop(*_):
                server.stopping = True
            signal.signal(signal.SIGINT, stop)
            signal.signal(signal.SIGTERM, stop)
            query='intake=1' if args.intake else 'course='+args.course
            print(f'{server.origin}/engine/core/preview.html?{query}', flush=True)
            while not server.stopping:
                server.handle_request()
    except (OSError, ValueError, TypeError, subprocess.SubprocessError) as error:
        parser.exit(1, f'UNI startup failed: {error}\n')


if __name__ == '__main__':
    main()
