"""T02 real browser-over-loopback acceptance. No mock HTTP transport, no academic data."""
import json
import base64
import urllib.request
import urllib.error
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
    sources = [source('slide','slide',assetPath='public-assets/slide.pdf'), source('track','podcast',assetPath='public-assets/track.wav',pdfSourceId='slide',timeline=[dict(start=0,end=1,page=1),dict(start=1,end=5,page=2)]), source('track-next','podcast',assetPath='public-assets/track.wav'), source('track-long','podcast',assetPath='public-assets/long.wav'), source('exam','exam'), source('answer','solution'), source('figure','figure',parentSourceId='exam',assetPath='public-assets/figure.png'), source('answer-figure','figure',parentSourceId='answer',assetPath='public-assets/answer.png'), source('missing-figure','figure',parentSourceId='exam',assetPath='public-assets/missing.png'), {**source('private-figure','figure',parentSourceId='exam',assetPath='public-assets/private.png'),'publicationStatus':'prohibited'}]
    manifest = dict(schemaVersion=1,id=cid,title=dict(fa=cid,en=cid),status='draft',syllabus=[],lessons=[dict(id='same',title=dict(fa='same',en='same'),sourceIds=['slide','track','track-next','track-long'])],sourceRegistry='sources/registry.json',languages=['fa','en'],assessments=[dict(id='exam-1',kind='exam',sourceId='exam',questionIds=['q1'])])
    manifest['practice']=dict(order='bank',groups=[dict(id='fixture-group',title=dict(fa='fixture group',en='fixture group'),lessonIds=['same'])])
    question = dict(id='q1',sourceId='exam',locator=dict(page=1,question=1),lessonIds=['same'],lessonEvidence=[dict(lessonId='same',sourceId='slide',locator=dict(page=1))],type='descriptive',points=1,original=dict(language='en',text='technical fixture',options=[],formula='x² < y & z',figures=[dict(sourceId='figure',locator=dict(page=1),caption=dict(en='Technical figure',fa='شکل آزمون')),dict(sourceId='missing-figure',locator=dict(page=1)),dict(sourceId='private-figure',locator=dict(page=1))]),translation=dict(language='fa',text='fixture',options=[],formula='x² < y',reviewStatus='verified'),officialSolution=dict(status='verified',sourceId='answer',locator=dict(page=1),text='answer en',translation='answer fa',formulas=dict(en='x = 1',fa='x = 1'),figures=[dict(sourceId='answer-figure',locator=dict(page=1))]),educationalExplanation=dict(text=None,origin=None,reviewStatus='pending'),publicationStatus='approved')
    for name,value in [('course.json',manifest),('sources/registry.json',sources),('questions/registry.json',[question])]:
        (root/name).write_text(json.dumps(value),encoding='utf-8')
    png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=')
    for name in ('figure.png','answer.png','private.png','unregistered.png'):(root/'public-assets'/name).write_bytes(png)
    writer=PdfWriter();writer.add_blank_page(width=200,height=200);writer.add_blank_page(width=200,height=200)
    with (root/'public-assets/slide.pdf').open('wb') as out:writer.write(out)
    with wave.open(str(root/'public-assets/track.wav'),'wb') as out:
        out.setnchannels(1);out.setsampwidth(2);out.setframerate(8000);out.writeframes(b'\x00\x00'*40000)
    with wave.open(str(root/'public-assets/long.wav'),'wb') as out:
        out.setnchannels(1);out.setsampwidth(2);out.setframerate(8000);out.writeframes(b'\x00\x00'*320000)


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
            page.goto(url+'#/course/'+url.split('course=')[-1],timeout=10000)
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
            page.locator('#study-note').fill('fixture A');page.locator('#study-status').select_option('complete')
            study_panel=page.locator('[data-study-panel]')
            study_panel.get_by_role('button',name='ذخیره',exact=True).press('Enter')
            expect(study_panel.get_by_role('status')).to_have_text('ذخیره شد.')
            saved=page.evaluate("JSON.parse(localStorage.getItem('uni:study:v1:fixture-a'))")
            assert saved['entries'][0]['note']=='fixture A', 'Initial note was not persisted'

            pp=page.locator('[data-personal-panel]')
            pp.locator('summary').click()
            pp.get_by_label('نوع سؤال').select_option('descriptive')
            pp.get_by_label('صورت فارسی سؤال').fill('<img> private fixture')
            pp.get_by_label('صورت انگلیسی (اختیاری)').fill('private en')
            pp.get_by_label('پاسخ یا توضیح فارسی (اختیاری)').fill('private solution')
            pp.get_by_role('button',name='افزودن به سؤال‌های شخصی').click()
            expect(pp.locator('[data-personal-question]')).to_have_count(1)
            assert pp.locator('img').count()==0
            pp.get_by_label('پاسخ به سؤال شخصی').fill('personal fa')
            pp.get_by_label('Personal question response').fill('personal en')
            page.locator('[data-assessment-panel] .assessment-language.fa').get_by_label('پاسخ شخصی',exact=True).fill('official fa')
            page.locator('[data-assessment-panel] .assessment-language.en').get_by_label('Your answer').fill('official en')
            page.locator('[data-assessment-panel] .assessment-language.en').get_by_label('Self-assessment').select_option('partial')
            assert page.evaluate("JSON.parse(localStorage.getItem('uni:study:v1:fixture-a'))")==saved, 'Study state changed during assessment/private activity'
            page.locator('nav a').filter(has_text='داشبورد').click();study_panel.get_by_label('محل یادداشت',exact=True).fill('fixture page');study_panel.get_by_label('متن یادداشت').fill('center persisted');study_panel.get_by_role('button',name='ثبت یادداشت مرکز').click();expect(study_panel.locator('[data-all-notes]')).to_contain_text('center persisted')
            page.locator('nav a').filter(has_text='same').click();expect(page.locator('#study-note')).to_have_value('fixture A');saved=page.evaluate("JSON.parse(localStorage.getItem('uni:study:v1:fixture-a'))")
            before_reload=page.evaluate("JSON.parse(localStorage.getItem('uni:study:v1:fixture-a'))")
            assert before_reload==saved, 'Study state changed during assessment/private activity'
            page.get_by_role('button',name='تغییر پوسته').click();assert page.locator('html').get_attribute('data-theme')=='dark'
            page.reload();expect(page.locator('#study-note')).to_have_value('fixture A');assert page.locator('html').get_attribute('data-theme')=='dark'
            page.get_by_role('button',name='تغییر پوسته').click();assert page.locator('html').get_attribute('data-theme')=='light'
            expect(pp.get_by_label('پاسخ به سؤال شخصی')).to_have_value('personal fa')
            expect(pp.get_by_label('Personal question response')).to_have_value('personal en')
            pp.get_by_role('button',name='بایگانی سؤال').click()
            expect(pp.get_by_role('button',name='بازیابی سؤال')).to_be_visible()
            pp.get_by_role('button',name='بازیابی سؤال').click()
            expect(pp.get_by_label('پاسخ به سؤال شخصی')).to_have_value('personal fa')
            expect(page.locator('[data-assessment-panel] [data-question]')).to_have_count(1)
            expect(page.locator('#study-status')).to_have_value('complete');expect(study_panel.locator('[data-extra-notes] textarea')).to_have_value('center persisted');expect(study_panel.get_by_label('محل یادداشت افزوده 1')).to_have_value('fixture page')
            audio=page.locator('audio');frame=page.locator('[data-pdf-panel] canvas')
            expect(frame).to_have_count(1);expect(audio).to_have_count(1)
            page.wait_for_function('document.querySelector("audio").readyState>=2')
            audio.evaluate('a=>{a.currentTime=1.5}');expect(page.locator('[data-sync-status]')).to_contain_text('صفحهٔ درخواستی: 2')
            expect(frame).to_have_attribute('data-rendered-page','2');expect(frame).to_have_attribute('data-page-count','2')
            # Native seek still works; custom fifteen-second controls are intentionally removed.
            page.get_by_label('انتخاب پادکست').select_option('track-long')
            page.wait_for_function('document.querySelector("audio")?.duration===40 && document.querySelector("audio").readyState>=2')
            audio.evaluate('a=>a.currentTime=20');page.wait_for_function('!document.querySelector("audio").seeking && Math.abs(document.querySelector("audio").currentTime-20)<0.05')
            expect(page.get_by_role('button',name='۱۵ ثانیه جلو')).to_have_count(0);audio.evaluate('a=>a.currentTime=35');page.wait_for_function('!document.querySelector("audio").seeking && Math.abs(document.querySelector("audio").currentTime-35)<0.05',timeout=8000)
            expect(page.get_by_role('button',name='۱۵ ثانیه عقب')).to_have_count(0);audio.evaluate('a=>a.currentTime=20');page.wait_for_function('!document.querySelector("audio").seeking && Math.abs(document.querySelector("audio").currentTime-20)<0.05',timeout=8000)
            page.get_by_label('انتخاب پادکست').select_option('track');page.wait_for_function('document.querySelector("audio")?.duration===5 && document.querySelector("audio").readyState>=2')
            # Actual media ended event and autoplay on a second approved local HTTP track.
            page.get_by_label('پخش خودکار بعدی').check()
            audio.evaluate('a=>{window.endedTrack=a;a.currentTime=4.8;a.play().catch(()=>{})}')
            expect(page.get_by_label('انتخاب پادکست')).to_have_value('track-next')
            page.wait_for_function('document.querySelector("audio")?.currentTime>0 && !document.querySelector("audio").paused')
            assert page.evaluate('endedTrack.paused && !endedTrack.hasAttribute("src")')
            page.locator('nav a').filter(has_text='exam').click()
            expect(page.locator('audio')).to_have_count(0)
            fa=page.locator('[data-assessment-panel] .assessment-language.fa');en=page.locator('[data-assessment-panel] .assessment-language.en')
            expect(fa.get_by_label('پاسخ شخصی',exact=True)).to_have_value('official fa');expect(en.get_by_label('Your answer')).to_have_value('official en');expect(en.get_by_label('Self-assessment')).to_have_value('partial');expect(fa.get_by_label('خودارزیابی پاسخ')).to_have_value('')
            expect(page.locator('[data-personal-panel]')).to_have_count(0)
            expect(en.locator('.assessment-formula').first).to_have_text('x² < y & z')
            expect(fa.locator('.assessment-formula').first).to_have_text('x² < y')
            assert en.locator('.assessment-formula').first.get_attribute('dir')=='ltr'
            page.wait_for_function('document.querySelector(".assessment-language.en img")?.naturalWidth===1')
            expect(en.locator('img')).to_have_count(1)
            expect(fa.locator('img')).to_have_count(1)
            expect(en.get_by_text('Technical figure',exact=True)).to_be_visible()
            assert not page.locator('img[src$="answer.png"]').count()
            expect(en.get_by_text('Figure unavailable; see the original document.',exact=True)).to_have_count(2)
            for path in ('private.png','unregistered.png'):
                try:
                    urllib.request.urlopen(f'http://127.0.0.1:{port}/courses/fixture-a/public-assets/{path}',timeout=5)
                    raise AssertionError('Denied figure served')
                except urllib.error.HTTPError as error: assert error.code==404
            fa.get_by_role('button',name='جواب').click();expect(fa.locator('.assessment-answer')).to_be_visible();expect(en.locator('.assessment-answer')).not_to_be_visible()
            expect(fa.locator('.assessment-answer .assessment-formula')).to_have_text('x = 1')
            page.wait_for_function('document.querySelector(".assessment-language.fa .assessment-answer img")?.naturalWidth===1')
            expect(en.locator('.assessment-answer img')).to_have_count(0)
            fa.get_by_role('button',name='جواب').click();expect(fa.locator('.assessment-answer img')).to_have_count(0)
            page.locator('nav a').filter(has_text='آزمون جامع تمرینی').click();panel=page.locator('[data-assessment-panel]')
            panel.get_by_label('گروه درس آزمون').select_option('fixture-group');panel.get_by_label('پنهان‌بودن پاسخ تا گزارش نمره').check();panel.get_by_role('button',name='شروع آزمون تمرینی').click()
            expect(panel.get_by_label('Your answer')).to_have_value('');expect(panel.get_by_role('button',name='Solution')).to_be_disabled();panel.get_by_label('Your answer').fill('independent attempt')
            attempt_id=panel.get_by_label('نوبت‌های آزمون').input_value();assert attempt_id
            page.reload();expect(panel.get_by_label('نوبت‌های آزمون')).to_be_visible();panel.get_by_label('نوبت‌های آزمون').select_option(attempt_id);panel.get_by_role('button',name='بازگشایی نوبت').click();expect(panel.get_by_label('Your answer')).to_have_value('independent attempt')
            page.once('dialog',lambda dialog:dialog.accept());panel.get_by_role('button',name='گزارش پاسخ‌ها و نمره').click();expect(panel.locator('[data-attempt-status]')).to_contain_text('ثبت نهایی');expect(panel.get_by_role('button',name='Solution')).to_be_enabled();assert panel.get_by_label('Your answer').get_attribute('readonly') is not None
            panel.get_by_role('button',name='شروع آزمون تمرینی').click();expect(panel.get_by_label('Your answer')).to_have_value('');assert panel.get_by_label('نوبت‌های آزمون').input_value()!=attempt_id
            page.locator('nav a').filter(has_text='exam').click();expect(en.get_by_label('Your answer')).to_have_value('official en')
            second=context.new_page();open_course(second,url)
            second.wait_for_function('document.querySelector("audio")?.readyState>=2')
            second.locator('audio').evaluate('a=>{window.prior=a;a.play().catch(()=>{})}');second.wait_for_function('prior.currentTime>0 && !prior.paused')
            exit_course(page);expect(second.locator('#session-controls [role=status]')).to_contain_text('نشست UNI پایان یافت')
            assert second.evaluate('prior.paused && !prior.hasAttribute("src")')
            page.close();second.close()
            url=launch('fixture-b');page=context.new_page();open_course(page,url);expect(page.locator('#study-note')).to_have_value('');expect(page.locator('[data-personal-question]')).to_have_count(0);expect(page.locator('[data-assessment-panel] .assessment-language.en').get_by_label('Your answer')).to_have_value('');exit_course(page);page.close()
            url=launch('fixture-a');page=context.new_page();open_course(page,url);expect(page.locator('#study-note')).to_have_value('fixture A');expect(page.locator('[data-personal-panel]').get_by_label('Personal question response')).to_have_value('personal en');expect(page.locator('[data-assessment-panel] .assessment-language.en').get_by_label('Your answer')).to_have_value('official en');page.locator('nav a').filter(has_text='آزمون جامع تمرینی').click();panel=page.locator('[data-assessment-panel]');panel.get_by_label('نوبت‌های آزمون').select_option(attempt_id);panel.get_by_role('button',name='بازگشایی نوبت').click();expect(panel.get_by_label('Your answer')).to_have_value('independent attempt');expect(panel.locator('[data-attempt-status]')).to_contain_text('ثبت نهایی');exit_course(page)
            # External server termination while audio is playing must stop/release the blob.
            page.close();url=launch('fixture-a');page=context.new_page();open_course(page,url)
            page.get_by_label('انتخاب پادکست').select_option('track-long');page.wait_for_function('document.querySelector("audio")?.duration===40 && document.querySelector("audio").readyState>=2')
            page.locator('audio').evaluate('a=>{window.interrupted=a;a.play().catch(()=>{})}');page.wait_for_function('interrupted.currentTime>0 && !interrupted.paused')
            process.terminate();assert process.wait(timeout=5)==0
            expect(page.locator('#session-controls [role=status]')).to_contain_text('ارتباط با سرور قطع شد',timeout=12000)
            assert page.evaluate('interrupted.paused && !interrupted.hasAttribute("src")');expect(page.locator('audio')).to_have_count(0)
            assert not errors,errors
            assert not external,external
        finally:
            browser.close()
            if process is not None and process.poll() is None:process.terminate();process.wait(timeout=5)
    print('T02: real module boot, loopback-only requests, reload/restart persistence, two courses, media, assessment, multi-tab exit and process closure passed.')


if __name__=='__main__':main()
