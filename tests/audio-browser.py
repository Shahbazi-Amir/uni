"""M02 Chromium component test; generated blank PDF and silence, no educational content/network."""
from pathlib import Path
import io, shutil, wave
from playwright.sync_api import sync_playwright, expect
from pypdf import PdfWriter

ROOT=Path(__file__).resolve().parents[1]
writer=PdfWriter();writer.add_blank_page(width=200,height=200);writer.add_blank_page(width=200,height=200)
pdf=io.BytesIO();writer.write(pdf)
wav=io.BytesIO()
with wave.open(wav,'wb') as w:
    w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\x00\x00'*40000)
longwav=io.BytesIO()
with wave.open(longwav,'wb') as w:
    w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\x00\x00'*320000)
base='https://uni.test/courses/fixture-a/'
def source(sid,kind,**extra):
    return dict(id=sid,kind=kind,title=sid,institution='fixture',url='https://example.invalid/'+sid,reviewStatus='verified',publicationStatus='prohibited',**extra)
track=source('track','podcast',pdfSourceId='slide',timeline=[dict(start=0,end=1,page=1),dict(start=1,end=3,page=2),dict(start=4,end=5,page=1)])
sources=[source('slide','slide'),source('notes','notes'),track,source('second-track','audio'),dict(source('link','audio'),publicationStatus='link_only')]
manifest=dict(id='fixture-a',title=dict(fa='fixture',en='fixture'),status='draft',lessons=[dict(id='first',title=dict(fa='first',en='first'),sourceIds=['slide','notes','track','second-track','link']),dict(id='second',title=dict(fa='second',en='second'),sourceIds=[])])
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required','--mute-audio','--disable-background-timer-throttling'])
    page=browser.new_page();page.set_default_timeout(6000);errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_content('<div id="app"></div>')
    code='\n'.join((ROOT/'engine'/f).read_text(encoding='utf-8') for f in ['core/shell.mjs','media/pdf-panel.mjs','media/audio-panel.mjs'])
    page.add_script_tag(type='module',content=code+'''
window.revoked=[];window.requests=[];
window.start=course=>{
 const env={URL:{createObjectURL:b=>URL.createObjectURL(b),revokeObjectURL:u=>{revoked.push(u);URL.revokeObjectURL(u)}},fetch:async u=>{requests.push(u);return new Response('missing',{status:404})}};
 let pdf,audio;mountShell(document.querySelector('#app'),course,window,(root,view)=>{audio?.dispose();pdf?.dispose();pdf=renderPdfPanel(root,view,course,'https://uni.test/courses/fixture-a/',env);audio=renderAudioPanel(root,view,course,'https://uni.test/courses/fixture-a/',pdf,env);});
};
''')
    page.wait_for_function('typeof window.start === "function"',timeout=6000)
    page.evaluate('course=>start(course)',dict(manifest=manifest,sources=sources))
    page.locator('nav a').filter(has_text='first').click()
    pdfpanel=page.locator('[data-pdf-panel]');apanel=page.locator('[data-audio-panel]')
    expect(apanel.get_by_label('انتخاب پادکست').locator('option')).to_have_count(3)
    pdfinput=pdfpanel.locator('input');audioinput=apanel.get_by_label('انتخاب صوت محلی');frame=pdfpanel.locator('iframe');audio=apanel.locator('audio');sync=apanel.locator('[data-sync-status]')
    pdffile=dict(name='fixture.pdf',mimeType='application/pdf',buffer=pdf.getvalue());audiofile=dict(name='fixture.wav',mimeType='audio/wav',buffer=wav.getvalue())
    pdfinput.set_input_files(pdffile);expect(frame).to_have_count(1)
    audioinput.set_input_files(audiofile);expect(audio).to_have_count(1)
    page.wait_for_function('document.querySelector("audio").readyState>=1',timeout=6000)
    assert audio.evaluate('a=>a.duration')==5
    # Use an independently generated long WAV to check the full fifteen-second movement,
    # rather than relying on browser-specific seek-to-EOF behavior on a 5s clip.
    audioinput.set_input_files(dict(name='long.wav',mimeType='audio/wav',buffer=longwav.getvalue()))
    page.wait_for_function('document.querySelector("audio")?.duration===40 && document.querySelector("audio").readyState>=2')
    apanel.get_by_label('سرعت پخش').select_option('1.5');assert audio.evaluate('a=>a.playbackRate')==1.5
    audio.evaluate('a=>a.currentTime=20');page.wait_for_function('!document.querySelector("audio").seeking && Math.abs(document.querySelector("audio").currentTime-20)<0.05')
    # Keyboard activation in the unstyled component harness, pointer in real HTTP test.
    page.evaluate("window.seekEvents=[];document.addEventListener('click',e=>seekEvents.push([e.target.textContent,document.querySelector('audio')?.currentTime]),true)")
    for label,target in [('۱۵ ثانیه جلو',35),('۱۵ ثانیه عقب',20)]:
        apanel.get_by_role('button',name=label).press('Enter')
        try:page.wait_for_function('target=>!document.querySelector("audio").seeking && Math.abs(document.querySelector("audio").currentTime-target)<0.05',arg=target)
        except Exception:
            print('seek diagnostic',page.evaluate('({events:seekEvents,time:document.querySelector("audio")?.currentTime,paused:document.querySelector("audio")?.paused,ready:document.querySelector("audio")?.readyState})'),flush=True);raise
    apanel.get_by_label('سرعت پخش').select_option('1')
    audioinput.set_input_files(audiofile);page.wait_for_function('document.querySelector("audio")?.duration===5 && document.querySelector("audio").readyState>=2')
    audio.evaluate('a=>a.currentTime=1.5');expect(sync).to_contain_text('صفحهٔ درخواستی: 2');assert frame.get_attribute('src').endswith('#page=2')
    audio.evaluate('a=>a.currentTime=3.5');expect(sync).to_contain_text('صفحه‌ای ثبت نشده')
    audio.evaluate('a=>a.currentTime=1.5');expect(sync).to_contain_text('صفحهٔ درخواستی: 2')
    pdfpanel.locator('select').select_option('notes');expect(sync).to_contain_text('سند PDF مرتبط');pdfinput.set_input_files(pdffile);expect(frame).to_have_count(1);expect(sync).to_contain_text('سند PDF مرتبط');assert frame.get_attribute('src').endswith('#page=1')
    pdfpanel.locator('select').select_option('slide');pdfinput.set_input_files(pdffile);expect(sync).to_contain_text('صفحهٔ درخواستی: 2');assert frame.get_attribute('src').endswith('#page=2')
    page.wait_for_function('document.querySelector("audio").readyState>=2 && !document.querySelector("audio").seeking',timeout=6000)
    print('Checking playback and cleanup...',flush=True)
    audio.evaluate('a=>{window.oldAudio=a;a.play().catch(e=>{window.playError=String(e)})}');page.wait_for_function('oldAudio.currentTime>1.55 && !oldAudio.paused',timeout=6000, polling=100)
    oldurl=audio.get_attribute('src');apanel.get_by_label('انتخاب پادکست').select_option('second-track');expect(audio).to_have_count(0);assert page.evaluate('oldAudio.paused && !oldAudio.hasAttribute("src")');assert oldurl in page.evaluate('revoked')
    audioinput.set_input_files(dict(name='fake.html',mimeType='text/html',buffer=b'bad'));expect(apanel.get_by_role('status')).to_contain_text('نامعتبر')
    audioinput.set_input_files(audiofile);expect(audio).to_have_count(1);expect(sync).to_contain_text('زمان‌بندی صفحه ثبت نشده')
    page.wait_for_function('document.querySelector("audio").readyState>=2 && !document.querySelector("audio").seeking',timeout=6000)
    print('Checking playback and cleanup...',flush=True)
    audio.evaluate('a=>{window.oldAudio=a;a.play().catch(e=>{window.playError=String(e)})}');page.wait_for_function('oldAudio.currentTime>0 && !oldAudio.paused',timeout=6000, polling=100)
    # Ended on a local track advances to the next registered source without fetching a link-only asset.
    apanel.get_by_label('پخش خودکار بعدی').check();audio.evaluate("a=>a.dispatchEvent(new Event('ended'))")
    expect(apanel.get_by_label('انتخاب پادکست')).to_have_value('link');expect(audio).to_have_count(0)
    apanel.get_by_label('انتخاب پادکست').select_option('second-track');audioinput.set_input_files(audiofile);expect(audio).to_have_count(1)
    page.wait_for_function('document.querySelector("audio").readyState>=2 && !document.querySelector("audio").seeking');audio.evaluate('a=>{window.oldAudio=a;a.play().catch(()=>{})}');page.wait_for_function('oldAudio.currentTime>0 && !oldAudio.paused')
    oldurl=audio.get_attribute('src');page.locator('nav a').filter(has_text='second').click();expect(audio).to_have_count(0);assert page.evaluate('oldAudio.paused && !oldAudio.hasAttribute("src")');assert oldurl in page.evaluate('revoked')
    page.locator('nav a').filter(has_text='first').click();apanel.get_by_label('انتخاب پادکست').select_option('link');expect(apanel.get_by_role('link',name='باز کردن منبع صوت اصلی')).to_have_attribute('href','https://example.invalid/link');expect(audio).to_have_count(0)
    assert not page.evaluate('requests');assert not errors,errors
    browser.close()
print('M02 Chromium: real 5-second WAV decoding/playback, seek and PDF fragment, gap, wrong PDF, track/lesson stop, invalid file, link-only, cleanup passed.')
