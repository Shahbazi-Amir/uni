"""M03: browser exit component, real media cleanup and server-ack retry (injected transport)."""
from pathlib import Path
import shutil, io, wave
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
wav=io.BytesIO()
with wave.open(wav,'wb') as w:
    w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\x00\x00'*40000)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--mute-audio','--autoplay-policy=no-user-gesture-required'])
    page=browser.new_page();page.set_default_timeout(6000);errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_content('<header id="controls"></header><div id="app"><main></main></div>')
    code='\n'.join((ROOT/'engine'/f).read_text(encoding='utf-8') for f in ['media/audio-panel.mjs','core/exit-panel.mjs'])
    page.add_script_tag(type='module',content=code+'''
const root=document.querySelector('#app');const lesson={id:'fixture',sourceIds:[]};let calls=0;
window.revoked=[];window.exitCalls=[];window.stopCount=0;
const audio=renderAudioPanel(root,{lesson},{sources:[]},'https://uni.test/',{setPage:()=>false},{URL:{createObjectURL:b=>URL.createObjectURL(b),revokeObjectURL:u=>{revoked.push(u);URL.revokeObjectURL(u)}}});
connectExit(document.querySelector('#controls'),()=>{stopCount++;audio.dispose();root.textContent='stopped';},{fetch:async (url,options)=>{
 if(url==='/__uni/session')return new Response(JSON.stringify({token:'test-session'}));
 exitCalls.push({url,method:options.method,token:options.headers['X-UNI-Session']});calls++;
 return calls===1?new Response('failed',{status:500}):new Response(JSON.stringify({stopped:true}));
}});
''')
    button=page.get_by_role('button',name='خروج کامل از UNI');expect(button).to_be_enabled()
    page.locator('input[type=file]').set_input_files(dict(name='fixture.wav',mimeType='audio/wav',buffer=wav.getvalue()))
    audio=page.locator('audio');expect(audio).to_have_count(1)
    page.wait_for_function('document.querySelector("audio").readyState>=2')
    audio.evaluate('a=>{window.oldAudio=a;a.play().catch(()=>{})}');page.wait_for_function('oldAudio.currentTime>0 && !oldAudio.paused')
    url=audio.get_attribute('src');button.click();expect(page.get_by_role('status')).to_contain_text('تأیید نشد');expect(button).to_be_enabled()
    assert page.evaluate('oldAudio.paused && !oldAudio.hasAttribute("src")');assert url in page.evaluate('revoked');expect(audio).to_have_count(0)
    button.click();expect(page.get_by_role('status')).to_contain_text('سرور متوقف شد');expect(button).to_be_disabled()
    assert page.evaluate('stopCount')==1
    assert page.evaluate('exitCalls')==[dict(url='/__uni/exit',method='POST',token='test-session')]*2
    assert not errors,errors
    browser.close()
print('M03 Chromium: actual playback, explicit stop/release, failed acknowledgment and retry passed.')
