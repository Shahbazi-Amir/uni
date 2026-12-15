"""T02 real browser-over-loopback acceptance. No mock HTTP transport, no academic data."""
import json
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
import wave
from playwright.sync_api import sync_playwright, expect
from pypdf import PdfWriter

ROOT = Path(__file__).resolve().parents[1]


def fixture(workspace, cid):
    root = workspace/'local/course-imports/courses'/cid
    for part in ('sources', 'questions', 'public-assets'):
        (root/part).mkdir(parents=True, exist_ok=True)
    def source(sid, kind, **extra):
        return dict(id=sid, kind=kind, title=sid, institution='fixture', url='https://example.invalid/'+sid, reviewStatus='verified', publicationStatus='approved', rightsEvidence='technical test fixture', **extra)
    sources = [source('slide','slide',assetPath='public-assets/slide.pdf'), source('track','podcast',assetPath='public-assets/track.wav',pdfSourceId='slide',timeline=[dict(start=0,end=1,page=1),dict(start=1,end=5,page=2)]), source('exam','exam'), source('answer','solution')]
    manifest = dict(schemaVersion=1,id=cid,title=dict(fa=cid,en=cid),status='draft',syllabus=[],lessons=[dict(id='same',title=dict(fa='same',en='same'),sourceIds=['slide','track'])],sourceRegistry='sources/registry.json',languages=['fa','en'],assessments=[dict(id='exam-1',kind='exam',sourceId='exam',questionIds=['q1'])])
    question = dict(id='q1',sourceId='exam',locator=dict(page=1,question=1),lessonIds=['same'],lessonEvidence=[dict(lessonId='same',sourceId='slide',locator=dict(page=1))],type='fixture',points=1,original=dict(language='en',text='technical fixture',options=[],figures=[]),translation=dict(language='fa',text='fixture',options=[],reviewStatus='verified'),officialSolution=dict(status='verified',sourceId='answer',locator=dict(page=1),text='answer en',translation='answer fa'),educationalExplanation=dict(text=None,origin=None,reviewStatus='pending'),publicationStatus='approved')
    for name,value in [('course.json',manifest),('sources/registry.json',sources),('questions/registry.json',[question])]:
        (root/name).write_text(json.dumps(value),encoding='utf-8')
    writer=PdfWriter();writer.add_blank_page(width=200,height=200);writer.add_blank_page(width=200,height=200)
    with (root/'public-assets/slide.pdf').open('wb') as out:writer.write(out)
    with wave.open(str(root/'public-assets/track.wav'),'wb') as out:
        out.setnchannels(1);out.setsampwidth(2);out.setframerate(8000);out.writeframes(b'\x00\x00'*40000)


def main():
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        workspace=Path(temp);shutil.copytree(ROOT/'engine',workspace/'engine')
        fixture(workspace,'fixture-a');fixture(workspace,'fixture-b')
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--mute-audio','--autoplay-policy=no-user-gesture-required'])
        context=browser.new_context();errors=[];external=[];process=None;port=0
        def restrict(route):
            url=route.request.url
            if url.startswith(f'http://127.0.0.1:{port}/') or url.startswith(('blob:','data:')):route.continue_()
            else:external.append(url);route.abort()
        context.route('**/*',restrict)
        def launch(cid):
            nonlocal process,port
            process=subprocess.Popen([sys.executable,str(ROOT/'scripts/serve-uni.py'),cid,'--root',temp,'--staged','--port',str(port)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
            url=process.stdout.readline().strip();assert url.startswith('http://127.0.0.1:'),url
            port=urlsplit(url).port
            return url
        def open_course(page,url):
            page.on('pageerror',lambda error:errors.append(str(error)))
            page.goto(url,timeout=10000)
            expect(page.locator('[data-count=lessons]')).to_have_text('1')
            expect(page.get_by_role('button',name='خروج کامل از UNI')).to_be_enabled()
            page.locator('nav a').filter(has_text='same').click()
            expect(page.locator('#study-note')).to_be_visible()
        def exit_course(page):
            page.get_by_role('button',name='خروج کامل از UNI').click()
            expect(page.locator('#session-controls [role=status]')).to_contain_text('سرور متوقف شد')
            assert process.wait(timeout=5)==0
            with socket.socket() as sock:assert sock.connect_ex(('127.0.0.1',port))!=0
        try:
            url=launch('fixture-a');page=context.new_page();open_course(page,url)
            page.locator('#study-note').fill('fixture A');page.locator('#study-status').select_option('complete');page.get_by_role('button',name='ذخیره').click()
            page.reload();expect(page.locator('#study-note')).to_have_value('fixture A')
            expect(page.locator('#study-status')).to_have_value('complete')
            audio=page.locator('audio');frame=page.locator('[data-pdf-panel] iframe')
            expect(frame).to_have_count(1);expect(audio).to_have_count(1)
            page.wait_for_function('document.querySelector("audio").readyState>=2')
            audio.evaluate('a=>{a.currentTime=1.5}');expect(page.locator('[data-sync-status]')).to_contain_text('صفحهٔ درخواستی: 2')
            assert frame.get_attribute('src').endswith('#page=2')
            page.locator('nav a').filter(has_text='exam').click()
            expect(page.locator('audio')).to_have_count(0)
            fa=page.locator('.assessment-language.fa');en=page.locator('.assessment-language.en')
            fa.get_by_role('button',name='جواب').click();expect(fa.locator('.assessment-answer')).to_be_visible();expect(en.locator('.assessment-answer')).not_to_be_visible()
            second=context.new_page();open_course(second,url)
            second.wait_for_function('document.querySelector("audio")?.readyState>=2')
            second.locator('audio').evaluate('a=>{window.prior=a;a.play().catch(()=>{})}');second.wait_for_function('prior.currentTime>0 && !prior.paused')
            exit_course(page);expect(second.locator('#session-controls [role=status]')).to_contain_text('نشست UNI پایان یافت')
            assert second.evaluate('prior.paused && !prior.hasAttribute("src")')
            page.close();second.close()
            url=launch('fixture-b');page=context.new_page();open_course(page,url);expect(page.locator('#study-note')).to_have_value('');exit_course(page);page.close()
            url=launch('fixture-a');page=context.new_page();open_course(page,url);expect(page.locator('#study-note')).to_have_value('fixture A');exit_course(page)
            assert not errors,errors
            assert not external,external
        finally:
            browser.close()
            if process is not None and process.poll() is None:process.terminate();process.wait(timeout=5)
    print('T02: real module boot, loopback-only requests, reload/restart persistence, two courses, media, assessment, multi-tab exit and process closure passed.')


if __name__=='__main__':main()
