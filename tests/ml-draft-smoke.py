"""L02 preparation: exercise the real ML draft CLI in an isolated temporary workspace.

No change to the checked-out course, no network sources, no publication.
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / 'courses/machine-learning/index.html'
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    for name in ('engine', 'scripts'):
        shutil.copytree(ROOT / name, root / name)
    course = root / 'courses/machine-learning'
    course.mkdir(parents=True)
    shutil.copyfile(HTML, course / 'index.html')
    baseline = HTML.read_bytes()
    def cli(*args, expected=0):
        result = subprocess.run(['node', *args], cwd=root, capture_output=True, text=True, timeout=30)
        assert result.returncode == expected, result.stderr
        return json.loads(result.stdout) if expected == 0 else None
    report = cli('scripts/migrate-ml.mjs')
    assert report['questions'] == 116 and report['publicationApproved'] is False
    assert not (root/'local').exists()
    written = cli('scripts/migrate-ml.mjs', '--write-draft')
    draft = root/'local/ml-migration/machine-learning'
    assert written['inspection']['questions'] == 116
    assert (draft/'archive/index.html').read_bytes() == baseline
    originals = {p: (draft/p).read_bytes() for p in ('course.json','sources/registry.json','questions/registry.json')}
    questions = json.loads(originals['questions/registry.json'])
    assert len(questions) == 116 and all(q['publicationStatus'] == 'pending' for q in questions)
    cli('scripts/migrate-ml.mjs', '--write-draft', expected=1)
    assert all((draft/p).read_bytes() == data for p,data in originals.items())
    staged = cli('scripts/import-course.mjs', str(draft), '--stage')
    target = root/'local/course-imports/courses/machine-learning'
    assert staged['questions'] == 116 and staged['sources'] == 156 and staged['publicationApproved'] is False
    assert all((target/p).read_bytes() == data for p,data in originals.items())
    assert not (target/'archive').exists()
    cli('scripts/import-course.mjs', str(draft), '--stage', expected=1)
    assert all((target/p).read_bytes() == data for p,data in originals.items())
    proc = subprocess.Popen([sys.executable, str(root/'scripts/serve-uni.py'), 'machine-learning', '--staged', '--port', '0'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        url = proc.stdout.readline().strip()
        assert url.startswith('http://127.0.0.1:'), 'Staged server did not start'
        u = urlsplit(url)
        origin = f'{u.scheme}://{u.netloc}'
        for path, data in originals.items():
            with urllib.request.urlopen(origin+'/courses/machine-learning/'+path, timeout=5) as response:
                assert response.read() == data
        with urllib.request.urlopen(origin+'/__uni/session', timeout=5) as response:
            token = json.load(response)['token']
        req = urllib.request.Request(origin+'/__uni/exit', data=b'', method='POST', headers={'Origin':origin,'X-UNI-Session':token})
        with urllib.request.urlopen(req, timeout=5) as response:
            assert json.load(response)['stopped'] is True
        assert proc.wait(timeout=5) == 0
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=5)
    assert (course/'index.html').read_bytes() == baseline and HTML.read_bytes() == baseline
print('ML draft CLI: real write, inspection, staging, byte preservation, overwrite rejection, local serving and exit passed.')
