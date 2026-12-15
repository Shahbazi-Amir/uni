// M03: explicit app exit, server acknowledgment, best-effort same-session tab notification.
export async function connectExit(control, stopApp, env = window) {
  const doc = control.ownerDocument;
  const button = doc.createElement('button'); button.type = 'button'; button.textContent = 'خروج کامل از UNI';
  const status = doc.createElement('span'); status.setAttribute('role','status'); status.style.marginInlineStart='12px';
  control.replaceChildren(button,status); button.disabled=true;
  let token, channel, stopped=false;
  const stop = () => {if(!stopped){stopped=true;stopApp();}};
  try {
    const response = await env.fetch('/__uni/session',{redirect:'error',cache:'no-store'});
    if(!response.ok)throw Error('session');
    token=(await response.json()).token;
    if(typeof token!=='string'||!token)throw Error('token');
    if(env.BroadcastChannel){channel=new env.BroadcastChannel('uni-exit-'+token);channel.onmessage=event=>{if(event.data==='exit'){stop();button.disabled=true;status.textContent='نشست UNI پایان یافت.';channel.close();}};}
    button.disabled=false;
  } catch {status.textContent='سرور مدیریت‌شده در دسترس نیست؛ برای خروج سرور را از ترمینال متوقف کنید.';return;}
  button.addEventListener('click',async()=>{
    button.disabled=true;stop();status.textContent='در حال توقف سرور…';
    try {
      const response=await env.fetch('/__uni/exit',{method:'POST',headers:{'X-UNI-Session':token},redirect:'error',cache:'no-store'});
      if(!response.ok||!(await response.json()).stopped)throw Error('exit');
      channel?.postMessage('exit');channel?.close();status.textContent='سرور متوقف شد. می‌توانید این برگه را ببندید.';
    } catch {button.disabled=false;status.textContent='توقف سرور تأیید نشد؛ دوباره تلاش کنید یا Ctrl+C بزنید.';}
  });
}
