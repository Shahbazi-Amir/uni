"""New course from UI: no manifest editing, original files, real colored PDF pages and local next track."""
import io, wave, shutil, subprocess, sys, tempfile
from pathlib import Path
from urllib.parse import urlsplit
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
def pdf_bytes(colors):
    writer=PdfWriter()
    for color in colors:
        page=writer.add_blank_page(width=200,height=200);stream=DecodedStreamObject();stream.set_data((color+' rg 0 0 200 200 re f').encode());page[NameObject('/Contents')]=writer._add_object(stream)
    out=io.BytesIO();writer.write(out);return out.getvalue()
wav=io.BytesIO()
with wave.open(wav,'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\x00\x00'*24000)
wav_long=io.BytesIO()
with wave.open(wav_long,'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\x00\x00'*96000)
files=[dict(name='slides-original.pdf',mimeType='application/pdf',buffer=pdf_bytes(['1 0 0','0 1 0'])),dict(name='notes-original.pdf',mimeType='application/pdf',buffer=pdf_bytes(['0 0 1','1 1 0'])),dict(name='part-01.wav',mimeType='audio/wav',buffer=wav.getvalue()),dict(name='part-02.wav',mimeType='audio/wav',buffer=wav_long.getvalue())]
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
        page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);expect(page.get_by_role('button',name='خروج کامل از UNI')).to_be_enabled();return page
    def stop(page):
        page.get_by_role('button',name='خروج کامل از UNI').click();expect(page.locator('#session-controls [role=status]')).to_contain_text('سرور متوقف شد');assert proc.wait(timeout=5)==0;page.close()
    def rgb(canvas):
        return canvas.evaluate('c=>Array.from(c.getContext("2d").getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data).slice(0,3)')
    try:
        url=launch();page=open_page(url);intake=page.locator('[data-course-intake]');expect(intake).to_be_visible()
        intake.get_by_label('عنوان دوره جدید').fill('Private fixture course');intake.get_by_label('فایل‌های دوره جدید').set_input_files(files)
        expect(intake.get_by_label('نوع منبع slides-original.pdf')).to_have_value('slide');expect(intake.get_by_label('نوع منبع notes-original.pdf')).to_have_value('notes-a')
        for index,name in enumerate(('slides-original.pdf','notes-original.pdf','part-01.wav','part-02.wav'),1):intake.get_by_label('ترتیب '+name).fill(str(index))
        for index,name in enumerate(('part-01.wav','part-02.wav'),1):
            row=intake.locator('article').filter(has_text=name);row.get_by_label('سند اسلاید '+name).select_option(label='slides-original.pdf');row.get_by_label('سند جزوه A '+name).select_option(label='notes-original.pdf');row.get_by_role('button',name='افزودن بازه').click()
            row.get_by_label('پایان ثانیه').fill(str(3 if index==1 else 12));row.get_by_label('صفحه اسلاید').fill(str(index));row.get_by_label('صفحه جزوه A').fill(str(3-index))
        first=intake.locator('article').filter(has_text='part-01.wav');first.get_by_label('صفحه اسلاید').fill('999');intake.get_by_role('button',name='ثبت و بازکردن دوره').click();expect(intake.locator('[data-intake-status]')).to_contain_text('ثبت نشد',timeout=20000)
        first.get_by_label('صفحه اسلاید').fill('1');intake.get_by_role('button',name='ثبت و بازکردن دوره').click();page.wait_for_url('**/*local=1*',timeout=20000)
        course_url=page.url.split('#')[0];expect(page.locator('[data-count=lessons]')).to_have_text('1')
        page.locator('nav a[data-lesson-entry]').click()
        pdf=page.locator('[data-pdf-panel]');audio_panel=page.locator('[data-audio-panel]');canvas=pdf.locator('canvas');audio=audio_panel.locator('audio')
        expect(canvas).to_have_attribute('data-rendered-page','1');expect(canvas).to_have_attribute('data-page-count','2');assert rgb(canvas)==[255,0,0]
        expect(audio_panel.get_by_label('انتخاب پادکست').locator('option')).to_have_count(2);page.wait_for_function('document.querySelector("audio")?.readyState>=2')
        audio.evaluate('a=>a.currentTime=1');page.wait_for_function('!document.querySelector("audio").seeking && document.querySelector("audio").currentTime>=1')
        pdf.get_by_label('انتخاب سند').select_option(label='notes-original.pdf');expect(canvas).to_have_attribute('data-rendered-page','2');assert rgb(canvas)==[255,255,0]
        pdf.get_by_role('button',name='Fit Page').click();expect(canvas).to_have_attribute('data-fit-page','true')
        audio_panel.get_by_label('پخش خودکار بعدی').check();audio.evaluate('a=>{window.firstTrack=a;a.currentTime=2.7;a.play().catch(()=>{})}')
        expect(audio_panel.get_by_label('انتخاب پادکست')).to_have_value(audio_panel.get_by_label('انتخاب پادکست').locator('option').nth(1).get_attribute('value'))
        page.wait_for_function('document.querySelector("audio")?.currentTime>0 && !document.querySelector("audio").paused')
        assert page.evaluate('firstTrack.paused&&!firstTrack.hasAttribute("src")')
        expect(canvas).to_have_attribute('data-rendered-page','1');assert rgb(canvas)==[0,0,255]
        pdf.get_by_label('انتخاب سند').select_option(label='slides-original.pdf');expect(canvas).to_have_attribute('data-rendered-page','2');assert rgb(canvas)==[0,255,0]
        audio.evaluate('a=>a.pause()');assert audio.evaluate('a=>a.paused && a.hasAttribute("src")')
        audio_panel.get_by_label('سرعت پخش').select_option('1.5');audio.evaluate('a=>a.currentTime=1.25');page.wait_for_function('!document.querySelector("audio").seeking && Math.abs(document.querySelector("audio").currentTime-1.25)<0.05')
        audio.evaluate('a=>a.play()');page.wait_for_function('document.querySelector("audio").currentTime>=1.5 && !document.querySelector("audio").paused');saved=audio.evaluate('a=>a.currentTime');page.close();page=open_page(course_url);expect(page.locator('nav a[aria-current=page]')).to_contain_text('درس ۱')
        page.wait_for_function('(t)=>document.querySelector("audio")?.readyState>=2 && Math.abs(document.querySelector("audio").currentTime-t)<0.5',arg=saved)
        resumed=page.locator('audio').evaluate('a=>a.currentTime');assert page.locator('audio').evaluate('a=>a.paused');expect(page.get_by_label('سرعت پخش')).to_have_value('1.5');expect(page.locator('[data-pdf-panel] canvas')).to_have_attribute('data-rendered-page','2')
        stop(page);url=launch();page=open_page(url);page.get_by_role('link',name='Private fixture course').click();expect(page.locator('nav a[aria-current=page]')).to_contain_text('درس ۱');expect(page.locator('[data-pdf-panel] canvas')).to_have_attribute('data-rendered-page','2')
        page.wait_for_function('(t)=>document.querySelector("audio")?.readyState>=2 && Math.abs(document.querySelector("audio").currentTime-t)<0.05',arg=resumed);assert page.locator('audio').evaluate('a=>a.paused')
        page.goto(url);intake=page.locator('[data-course-intake]');intake.get_by_label('عنوان دوره جدید').fill('Second private course');intake.get_by_label('فایل‌های دوره جدید').set_input_files([files[0],files[2]]);intake.get_by_role('button',name='ثبت و بازکردن دوره').click();page.wait_for_url('**/*local=1*',timeout=20000);assert page.url.split('#')[0]!=course_url;page.locator('nav a[data-lesson-entry]').click();expect(page.locator('[data-pdf-panel] canvas')).to_have_attribute('data-rendered-page','1');page.wait_for_function('document.querySelector("audio")?.readyState>=2');assert page.locator('audio').evaluate('a=>a.paused && a.currentTime===0');page.goto(url);expect(page.get_by_role('link',name='Private fixture course',exact=True)).to_be_visible();expect(page.get_by_role('link',name='Second private course',exact=True)).to_be_visible();stop(page);assert not errors,errors;assert not external,external
    finally:
        browser.close()
        if proc is not None and proc.poll() is None:proc.terminate();proc.wait(timeout=5)
print('Private course intake HTTP: unchanged filenames, invalid mapping rejected, actual page pixels, local next audio, pause, tab reopen and restart passed.')
