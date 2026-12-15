"""M03: real HTTP requests, process shutdown, policy and port reuse."""
import http.client
import json
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);course=root/'courses/fixture'; assets=course/'public-assets';assets.mkdir(parents=True)
    (course/'sources').mkdir();(root/'local').mkdir();(root/'local/private.txt').write_text('private')
    (root/'engine/core').mkdir(parents=True);(root/'engine/core/preview.html').write_text('<html>fixture</html>')
    (course/'course.json').write_text(json.dumps(dict(id='fixture',schemaVersion=1,sourceRegistry='sources/registry.json')))
    def source(name, **overrides):
        return dict(dict(assetPath='public-assets/'+name,reviewStatus='verified',publicationStatus='approved',rightsEvidence='fixture',kind='slide'),**overrides)
    registry=[source('ok.pdf'),source('pending.pdf',publicationStatus='pending'),source('link.pdf',publicationStatus='link_only'),source('denied.pdf',rightsEvidence=''),source('symlink.pdf'),source('conflict.pdf'),source('conflict.pdf',publicationStatus='prohibited'),source('wrong.wav'),source('wrong-audio.pdf',kind='podcast'),source('ok.wav',kind='podcast'),source('mixed.pdf'),source('mixed.pdf',kind='podcast')]
    (course/'sources/registry.json').write_text(json.dumps(registry))
    for name in ['ok','pending','link','denied','unregistered','conflict']:(assets/(name+'.pdf')).write_bytes(b'%PDF-fixture')
    for name in ['wrong.wav','wrong-audio.pdf','ok.wav','mixed.pdf']:(assets/name).write_bytes(b'technical fixture')
    (assets/'symlink.pdf').symlink_to(root/'local/private.txt')
    (course/'index.html').write_text('legacy');(root/'other.json').write_text('private')
    def launch(port=0):
        p=subprocess.Popen([sys.executable,str(ROOT/'scripts/serve-uni.py'),'fixture','--root',tmp,'--port',str(port)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        line=p.stdout.readline().strip();assert line.startswith('http://127.0.0.1:'),(line,p.poll(),p.stderr.read() if p.poll() is not None else '')
        return p,urlsplit(line).port
    p,port=launch()
    count=0
    def check(path,expected,method='GET',headers=None):
        global count
        c=http.client.HTTPConnection('127.0.0.1',port,timeout=4)
        try:
            c.request(method,path,headers=headers or {});r=c.getresponse();data=r.read();assert r.status==expected,(path,r.status,expected);assert r.getheader('Access-Control-Allow-Origin') is None;count+=1;return data
        finally:c.close()
    try:
        origin=f'http://127.0.0.1:{port}'
        check('/engine/core/preview.html?course=fixture',200);check('/courses/fixture/course.json',200);check('/courses/fixture/sources/registry.json',200)
        assert check('/courses/fixture/public-assets/ok.pdf',200)==b'%PDF-fixture'
        check('/courses/fixture/public-assets/ok.pdf',200,'HEAD')
        check('/courses/fixture/public-assets/ok.wav',200)
        for name in ['wrong.wav','wrong-audio.pdf','mixed.pdf']:check('/courses/fixture/public-assets/'+name,404)
        for path in ['/','/.git/config','/local/private.txt','/other.json','/courses/fixture/index.html','/courses/other/course.json','/engine/core/../../local/private.txt','/engine/core/%2e%2e/%2e%2e/local/private.txt','/courses/fixture/public-assets/pending.pdf','/courses/fixture/public-assets/link.pdf','/courses/fixture/public-assets/denied.pdf','/courses/fixture/public-assets/unregistered.pdf','/courses/fixture/public-assets/symlink.pdf','/courses/fixture/public-assets/conflict.pdf']:check(path,404)
        check('/__uni/session',403,headers={'Host':'evil.example'});token=json.loads(check('/__uni/session',200))['token']
        check('/__uni/exit',403,'POST',{'X-UNI-Session':token});check('/__uni/exit',403,'POST',{'Origin':'https://evil.example','X-UNI-Session':token});check('/__uni/exit',403,'POST',{'Origin':origin,'X-UNI-Session':'wrong'});check('/__uni/exit',404)
        assert json.loads(check('/__uni/exit',200,'POST',{'Origin':origin,'X-UNI-Session':token}))['stopped']
        assert p.wait(timeout=5)==0
        with socket.socket() as s:assert s.connect_ex(('127.0.0.1',port))!=0
        p,port=launch(port);assert json.loads(check('/__uni/session',200))['token']!=token
        p.terminate();assert p.wait(timeout=5)==0
        with socket.socket() as s:assert s.connect_ex(('127.0.0.1',port))!=0
    finally:
        if p.poll() is None:p.kill();p.wait()
    print(f'M03: {count} real HTTP requests passed; process exit, socket closure, port reuse and SIGTERM passed.')
