"""Real loopback, browser-local files with explicit source association and session recovery."""
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('fixture',ROOT/'tests/http-browser.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    root=Path(temp);shutil.copytree(ROOT/'engine',root/'engine')
    for cid in ('fixture-a','fixture-b'):module.fixture(root,cid)
    course=root/'local/course-imports/courses/fixture-a'
    registry=course/'sources/registry.json';sources=json.loads(registry.read_text())
    sources.extend([dict(id='notes-local',kind='notes',title='Private notes',reviewStatus='pending',publicationStatus='prohibited',legacy=dict(path='private/Original Notes.pdf')),dict(id='audio-local',kind='podcast',title='Private audio',reviewStatus='pending',publicationStatus='prohibited',legacy=dict(path='private/Podcast Original.wav'),pdfSourceId='notes-local',timeline=[dict(start=0,end=1,page=1),dict(start=1,end=5,page=2)])])
    registry.write_text(json.dumps(sources));manifest_path=course/'course.json';manifest=json.loads(manifest_path.read_text());manifest['lessons'][0]['sourceIds'].extend(['notes-local','audio-local']);manifest_path.write_text(json.dumps(manifest))
    pdf=(course/'public-assets/slide.pdf').read_bytes();wav=(course/'public-assets/track.wav').read_bytes()
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--mute-audio'])
    context=browser.new_context();errors=[];external=[];proc=None;port=0
    def restrict(route):
        if route.request.url.startswith((f'http://127.0.0.1:{port}/','blob:','data:')):route.continue_()
        else:external.append(route.request.url);route.abort()
    context.route('**/*',restrict)
    def launch(cid):
        global proc,port
        proc=subprocess.Popen([sys.executable,str(ROOT/'scripts/serve-uni.py'),cid,'--root',temp,'--staged','--port',str(port)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        url=proc.stdout.readline().strip();assert url.startswith('http://127.0.0.1:'),url;port=urlsplit(url).port;return url
    def open_page(url):
        page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);expect(page.get_by_role('button',name='خروج کامل از UNI')).to_be_enabled();return page
    def stop(page):
        page.get_by_role('button',name='خروج کامل از UNI').click();expect(page.locator('#session-controls [role=status]')).to_contain_text('سرور متوقف شد');assert proc.wait(timeout=5)==0;page.close()
    try:
        url=launch('fixture-a');page=open_page(url)
        panel=page.locator('[data-media-import]');expect(panel).to_be_visible()
        panel.get_by_label('معرفی چند فایل محلی').set_input_files([dict(name='Original Notes.pdf',mimeType='application/pdf',buffer=pdf),dict(name='Podcast Original.wav',mimeType='audio/wav',buffer=wav),dict(name='track.wav',mimeType='audio/wav',buffer=wav)])
        expect(panel.get_by_label('نقش فایل Original Notes.pdf')).to_have_value('notes-local')
        expect(panel.get_by_label('نقش فایل Podcast Original.wav')).to_have_value('audio-local')
        expect(panel.get_by_label('نقش فایل track.wav')).to_have_value('')
        ambiguous=panel.locator('article').filter(has_text='track.wav');ambiguous.get_by_role('button',name='ثبت این فایل در مرورگر').click();expect(ambiguous).to_contain_text('ابتدا منبع')
        for name in ('Original Notes.pdf','Podcast Original.wav'):
            row=panel.locator('article').filter(has_text=name);row.get_by_role('button',name='ثبت این فایل در مرورگر').click();expect(row).to_contain_text('فایل ثبت شد')
        page.locator('nav a').filter(has_text='same').click();pdfpanel=page.locator('[data-pdf-panel]');apanel=page.locator('[data-audio-panel]')
        pdfpanel.get_by_label('انتخاب سند').select_option('notes-local');expect(pdfpanel.get_by_role('status')).to_contain_text('Original Notes.pdf')
        apanel.get_by_label('انتخاب پادکست').select_option('audio-local');expect(apanel.get_by_role('status')).to_contain_text('Podcast Original.wav')
        audio=apanel.locator('audio');frame=pdfpanel.locator('canvas')
        page.wait_for_function('document.querySelector("audio")?.readyState>=2')
        apanel.get_by_label('سرعت پخش').select_option('1.5')
        audio.evaluate('a=>a.currentTime=1.5');expect(apanel.locator('[data-sync-status]')).to_contain_text('صفحهٔ درخواستی: 2');expect(frame).to_have_attribute('data-rendered-page','2');expect(frame).to_have_attribute('data-page-count','2')
        audio.evaluate('a=>{window.closedPlayer=a;a.play().catch(()=>{})}');page.wait_for_function('closedPlayer.currentTime>1.5&&!closedPlayer.paused')
        apanel.get_by_role('button',name='بستن پخش‌کننده').press('Enter');expect(audio).to_have_count(0);assert page.evaluate('closedPlayer.paused&&!closedPlayer.hasAttribute("src")')
        apanel.get_by_role('button',name='باز کردن دوباره صوت').press('Enter');page.wait_for_function('document.querySelector("audio")?.readyState>=2 && document.querySelector("audio").currentTime>=1.5')
        assert audio.evaluate('a=>a.paused')
        pdfpanel.get_by_label('شماره صفحه PDF').fill('999');pdfpanel.get_by_role('button',name='رفتن به صفحه').click();expect(pdfpanel.get_by_role('status')).to_contain_text('شماره صفحه معتبر نیست');expect(frame).to_have_attribute('data-rendered-page','2');pdfpanel.get_by_role('button',name='Fit Page').click();expect(frame).to_have_attribute('data-fit-page','true')
        audio.evaluate('a=>a.currentTime=1.5');page.wait_for_function('!document.querySelector("audio").seeking && Math.abs(document.querySelector("audio").currentTime-1.5)<0.05')
        page.reload();expect(apanel.get_by_label('انتخاب پادکست')).to_have_value('audio-local');expect(pdfpanel.get_by_label('انتخاب سند')).to_have_value('notes-local')
        page.wait_for_function('document.querySelector("audio")?.readyState>=2 && Math.abs(document.querySelector("audio").currentTime-1.5)<0.05')
        expect(apanel.get_by_label('سرعت پخش')).to_have_value('1.5');expect(apanel.locator('[data-sync-status]')).to_contain_text('صفحهٔ درخواستی: 2');expect(frame).to_have_attribute('data-rendered-page','2');expect(frame).to_have_attribute('data-page-count','2');assert audio.evaluate('a=>a.paused')
        stop(page);url=launch('fixture-a');page=open_page(url);expect(page.locator('nav a[aria-current=page]')).to_contain_text('same')
        expect(page.get_by_label('انتخاب سند')).to_have_value('notes-local');expect(page.get_by_label('انتخاب پادکست')).to_have_value('audio-local')
        page.wait_for_function('document.querySelector("audio")?.readyState>=2 && Math.abs(document.querySelector("audio").currentTime-1.5)<0.05')
        expect(page.locator('[data-sync-status]')).to_contain_text('صفحهٔ درخواستی: 2')
        # Explicit removal only deletes browser copy. No unapproved asset is fetched.
        page.once('dialog',lambda dialog:dialog.accept());page.get_by_role('button',name='حذف صوت محلی ذخیره‌شده').press('Enter');expect(page.locator('audio')).to_have_count(0)
        expect(page.locator('[data-audio-panel] [role=status]')).to_contain_text('فایل صوتی محلی را انتخاب کنید')
        stop(page);url=launch('fixture-b');page=open_page(url);expect(page.locator('[data-media-import]')).to_be_visible();page.locator('nav a').filter(has_text='same').click()
        expect(page.get_by_label('انتخاب پادکست')).to_have_value('track');expect(page.get_by_label('انتخاب سند')).to_have_value('slide')
        stop(page);assert not errors,errors;assert not external,external
    finally:
        browser.close()
        if proc is not None and proc.poll() is None:proc.terminate();proc.wait(timeout=5)
print('Media resume HTTP: original filenames, ambiguous confirmation, IndexedDB, synchronized page/time, close/reopen, restart, removal and course isolation passed.')
