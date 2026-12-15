// Local video only: use native playback, no embeds, service calls or inferred synchronization.
export function videoType(name,type=''){
  const ext=/\.([a-z0-9]+)$/i.exec(String(name))?.[1].toLowerCase();
  if(ext==='mp4'&&(!type||type==='application/octet-stream'||type==='video/mp4'))return 'video/mp4';
  if(ext==='webm'&&type==='video/webm')return 'video/webm';
  return null;
}
export async function inspectVideo(file,env=window){
  if(!videoType(file.name,file.type)||!file.size)throw Error('Invalid video type');
  const media=env.document.createElement('video'),url=env.URL.createObjectURL(file);
  try{return await new Promise((resolve,reject)=>{const timer=env.setTimeout(()=>reject(Error('Video metadata timeout')),8000);
    const done=(fn,value)=>{env.clearTimeout(timer);fn(value);};
    media.addEventListener('loadedmetadata',()=>Number.isFinite(media.duration)&&media.duration>0&&media.videoWidth>0&&media.videoHeight>0?done(resolve,media.duration):done(reject,Error('Not a playable video')),{once:true});
    media.addEventListener('error',()=>done(reject,Error('Unreadable video')),{once:true});media.preload='metadata';media.src=url;
  });}finally{media.pause();media.removeAttribute('src');media.load();env.URL.revokeObjectURL(url);}
}
export function renderVideoPanel(root,view,course,env=window,mediaState=null,library=null){
  const lesson=view.lesson,entries=(lesson?.sourceIds??[]).map(id=>course.sources.find(s=>s.id===id)).filter(s=>s?.kind==='video'&&s.reviewStatus!=='rejected');
  if(!entries.length)return {dispose(){}};
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.videoPanel='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;};
  add('h2','ویدیوی درس');add('p','پخش محلی؛ بدون همگام‌سازی گفتار یا دریافت از اینترنت.');
  const pick=add('select','');pick.setAttribute('aria-label','انتخاب ویدیو');for(const s of entries){const o=add('option',s.title||s.id,pick);o.value=s.id;}
  const status=add('p','');status.setAttribute('role','status');
  const close=add('button','بستن ویدیو'),reopen=add('button','بازکردن دوباره ویدیو');close.type=reopen.type='button';close.hidden=reopen.hidden=true;
  const host=add('div','');
  let active=null,url=null,generation=0,disposed=false,sid=null,revision=null,ready=false;
  const read=()=>{try{return mediaState?.get(lesson.id)??{};}catch{return {};}};
  const save=()=>{if(ready&&active&&sid&&Number.isFinite(active.currentTime))try{mediaState?.update(lesson.id,{videoId:sid,videoRevision:revision,videoSeconds:active.currentTime});}catch{}};
  const clear=()=>{save();ready=false;generation++;if(active){const old=active;active=null;old.pause();old.removeAttribute('src');old.load();old.remove();}if(url){env.URL.revokeObjectURL(url);url=null;}close.hidden=true;};
  const pauseOther=()=>{for(const media of root.querySelectorAll('audio'))media.pause();};
  const stopForAudio=e=>{if(active&&e.target?.tagName==='AUDIO')active.pause();};
  root.addEventListener('play',stopForAudio,true);
  async function load(restore=false){
    clear();reopen.hidden=true;const g=generation;sid=pick.value;revision=null;status.textContent='در حال خواندن ویدیو…';
    try{
      const record=await library?.get(sid);if(disposed||g!==generation)return;if(!record)throw Error('Missing local video');
      const type=videoType(record.file.name,record.file.type);if(!type)throw Error('Invalid type');
      const previous=read();revision=record.revision;const seconds=restore&&previous.videoId===sid&&previous.videoRevision===revision?previous.videoSeconds??0:0;
      url=env.URL.createObjectURL(new Blob([record.file],{type}));active=add('video','',host);const v=active;v.controls=true;v.playsInline=true;v.preload='metadata';v.style.cssText='display:block;width:100%;max-height:70vh;background:#000';v.setAttribute('aria-label','پخش‌کننده ویدیوی درس');
      v.addEventListener('loadedmetadata',()=>{if(active!==v)return;if(!v.videoWidth||!v.videoHeight||!Number.isFinite(v.duration)){clear();status.textContent='فایل ویدیوی قابل پخش نیست.';return;}if(seconds>0)v.currentTime=Math.max(0,Math.min(v.duration-.01,seconds));ready=true;save();});
      for(const event of ['timeupdate','seeked','pause'])v.addEventListener(event,()=>{if(active===v)save();});
      v.addEventListener('play',()=>{if(active===v){pauseOther();save();}});
      v.addEventListener('error',()=>{if(active===v){clear();status.textContent='ویدیو قابل پخش نیست.';}});
      v.src=url;close.hidden=false;status.textContent='ویدیوی محلی: '+record.file.name;
    }catch{if(g===generation&&!disposed)status.textContent='فایل محلی ویدیو در دسترس نیست؛ از داشبورد معرفی کنید.';}
  }
  const prior=read();if(entries.some(s=>s.id===prior.videoId))pick.value=prior.videoId;
  pick.addEventListener('change',()=>load(false));close.addEventListener('click',()=>{clear();reopen.hidden=false;status.textContent='ویدیو بسته شد؛ موقعیت ذخیره شده است.';});reopen.addEventListener('click',()=>load(true));load(true);
  return {dispose(){if(disposed)return;disposed=true;root.removeEventListener('play',stopForAudio,true);clear();panel.remove();}};
}
