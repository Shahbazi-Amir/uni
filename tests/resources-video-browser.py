"""Local video and resource directory, representative generated video fixture."""
import base64, hashlib, io, wave, shutil, subprocess, sys, tempfile
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
wav=io.BytesIO()
with wave.open(wav,'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\x00\x00'*80000)
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    root=Path(temp);shutil.copytree(ROOT/'engine',root/'engine')
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--mute-audio','--autoplay-policy=no-user-gesture-required'])
    context=browser.new_context();errors=[];external=[];proc=None;port=0
    def launch():
        global proc,port
        proc=subprocess.Popen([sys.executable,str(ROOT/'scripts/serve-uni.py'),'--intake','--root',temp,'--port',str(port)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        url=proc.stdout.readline().strip();assert url.startswith('http://127.0.0.1:'),url;port=urlsplit(url).port;return url
    def restrict(route):
        if route.request.url.startswith((f'http://127.0.0.1:{port}/','blob:','data:')):route.continue_()
        else:external.append(route.request.url);route.abort()
    context.route('**/*',restrict)
    def open_page(url):
        page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);return page
    try:
        page=open_page(launch())
        # Generated red 160x120 VP8, 8 s, no course content or runner dependencies.
        clip=root/'lecture-original.webm'
        raw=base64.b64decode((ROOT/'tests/fixtures/red-8s.webm.b64').read_text(),validate=True)
        assert hashlib.sha256(raw).hexdigest()=='86fc35d28e6554901d36e53345a04544882db948dc12ff787b646aa4e2684857'
        clip.write_bytes(raw)
        intake=page.locator('[data-course-intake]');intake.get_by_label('عنوان دوره جدید').fill('Video fixture')
        intake.get_by_label('فایل‌های دوره جدید').set_input_files([dict(name=clip.name,mimeType='video/webm',buffer=clip.read_bytes()),dict(name='voice.wav',mimeType='audio/wav',buffer=wav.getvalue())])
        expect(intake.get_by_label('نوع منبع lecture-original.webm')).to_have_value('video')
        intake.get_by_role('button',name='افزودن پیوند منبع').click();intake.get_by_label('عنوان منبع پیوندی').fill('Fixture syllabus reference');intake.get_by_label('نشانی منبع پیوندی').fill('https://example.invalid/syllabus')
        intake.get_by_role('button',name='ثبت و بازکردن دوره').click();expect(intake.locator('[data-intake-status]')).to_contain_text('ثبت نشد',timeout=20000)
        intake.get_by_label('منشأ یا شاهد پیوند').fill('Fixture instructor list');intake.get_by_role('button',name='ثبت و بازکردن دوره').click();page.wait_for_url('**/*local=1*',timeout=20000);course_url=page.url.split('#')[0]
        directory=page.locator('[data-resource-directory]');directory.get_by_label('جست‌وجوی منابع').fill('fixture syllabus');expect(directory.locator('[data-resource-id]')).to_have_count(1);expect(directory.get_by_role('link',name='بازکردن پیوند منبع در بیرون UNI')).to_have_attribute('href','https://example.invalid/syllabus')
        editor=page.locator('[data-reference-editor]');editor.get_by_label('عنوان پیوند جدید').fill('Second fixture reference');editor.get_by_label('نشانی پیوند جدید').fill('https://example.invalid/second');editor.get_by_label('منشأ پیوند جدید').fill('Fixture list two')
        with page.expect_navigation():editor.get_by_role('button',name='ثبت پیوند در دوره').click()
        directory.get_by_label('جست‌وجوی منابع').fill('second fixture');expect(directory.locator('[data-resource-id]')).to_have_count(1);expect(directory.get_by_role('link',name='بازکردن پیوند منبع در بیرون UNI')).to_have_attribute('href','https://example.invalid/second')
        page.locator('nav a[data-lesson-entry]').click();video=page.locator('[data-video-panel] video');audio=page.locator('[data-audio-panel] audio');page.wait_for_function('document.querySelector("video")?.readyState>=2 && document.querySelector("audio")?.readyState>=2')
        assert video.evaluate('v=>v.paused && v.videoWidth===160 && v.duration>=7.9')
        video.evaluate('v=>v.play()');page.wait_for_function('document.querySelector("video").currentTime>0.3');assert audio.evaluate('a=>a.paused')
        audio.evaluate('a=>a.play()');page.wait_for_function('document.querySelector("video").paused && !document.querySelector("audio").paused')
        video.evaluate('v=>v.play()');page.wait_for_function('!document.querySelector("video").paused && document.querySelector("audio").paused')
        video.evaluate('v=>{v.pause();v.currentTime=2.5}');page.wait_for_function('!document.querySelector("video").seeking && Math.abs(document.querySelector("video").currentTime-2.5)<0.1')
        page.locator('[data-video-panel]').get_by_role('button',name='بستن ویدیو',exact=True).click();expect(video).to_have_count(0);page.locator('[data-video-panel]').get_by_role('button',name='بازکردن دوباره ویدیو').click();page.wait_for_function('document.querySelector("video")?.paused && Math.abs(document.querySelector("video").currentTime-2.5)<0.1')
        video.evaluate('v=>v.play()');page.wait_for_function('document.querySelector("video").currentTime>2.7');saved=video.evaluate('v=>v.currentTime');page.close();page=open_page(course_url);page.wait_for_function('(t)=>document.querySelector("video")?.paused && Math.abs(document.querySelector("video").currentTime-t)<0.5',arg=saved)
        video=page.locator('[data-video-panel] video');video.evaluate('v=>{window.previousVideo=v;return v.play()}');page.locator('nav a').filter(has_text='داشبورد').click();expect(page.locator('nav a[aria-current=page]')).to_contain_text('داشبورد');expect(video).to_have_count(0);page.wait_for_function('previousVideo.paused&&!previousVideo.hasAttribute("src")',timeout=2000)
        page.locator('nav a[data-lesson-entry]').click();video=page.locator('[data-video-panel] video');page.wait_for_function('document.querySelector("video")?.readyState>=2');video.evaluate('v=>{window.previousVideo=v;return v.play()}');proc.terminate();proc.wait(timeout=5);page.wait_for_function('previousVideo.paused&&!previousVideo.hasAttribute("src")',timeout=12000)
        page.close();page=open_page(launch());page.get_by_role('link',name='Video fixture',exact=True).click();page.wait_for_function('document.querySelector("video")?.readyState>=2 && document.querySelector("video").paused');video=page.locator('[data-video-panel] video');video.evaluate('v=>{window.previousVideo=v;return v.play()}');page.get_by_role('button',name='خروج کامل از UNI').click();expect(page.locator('#session-controls [role=status]')).to_contain_text('سرور متوقف شد');assert page.evaluate('previousVideo.paused&&!previousVideo.hasAttribute("src")');assert proc.wait(timeout=5)==0;assert not errors,errors;assert not external,external
    finally:
        browser.close()
        if proc is not None and proc.poll() is None:proc.terminate();proc.wait(timeout=5)
print('Video and resources HTTP: actual decoded video, mutual pause, close/reopen, tab resume, navigation, server loss/exit, persistent metadata and no external traffic passed.')
