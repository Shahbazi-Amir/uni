// M02: one active audio element per lesson; timeline is metadata, not content.
export function audioEntries(course, lesson) {
  const sources=new Map(course.sources.map(s=>[s.id,s]));
  return (lesson?.sourceIds??[]).map(id=>sources.get(id)).filter(s=>s&&['podcast','audio'].includes(s.kind)&&s.reviewStatus!=='rejected');
}
const formats={mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac',webm:'audio/webm'};
export function audioType(name,type='') {
  const ext=/\.([a-z0-9]+)$/i.exec(String(name))?.[1].toLowerCase();
  if(!Object.prototype.hasOwnProperty.call(formats,ext))return null;
  if(type&&!['application/octet-stream','video/mp4','application/ogg'].includes(type)&&!type.startsWith('audio/'))return null;
  return formats[ext];
}
export function audioAccess(source,base) {
  if(!source||source.reviewStatus!=='verified')return {mode:'local'};
  if(source.publicationStatus==='approved'&&typeof source.rightsEvidence==='string'&&source.rightsEvidence.trim()&&typeof source.assetPath==='string'&&/^public-assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:mp3|m4a|wav|ogg|flac|webm)$/i.test(source.assetPath)){
    const root=new URL(base),url=new URL(source.assetPath,root);
    if(['https:','http:'].includes(root.protocol)&&root.pathname.endsWith('/')&&!root.search&&!root.hash&&url.href.startsWith(root.href))return {mode:'asset',url:url.href,name:source.assetPath};
  }
  if(['approved','link_only'].includes(source.publicationStatus)){
    try{const u=new URL(source.url);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return {mode:'link',url:u.href};}catch{}
  }
  return {mode:'local'};
}
export function timelineFor(source,pdfIds) {
  if(!source||source.timeline===undefined)return null;
  if(!pdfIds.includes(source.pdfSourceId)||!Array.isArray(source.timeline)||!source.timeline.length)throw Error('Invalid timeline document or intervals');
  let end=0;
  return source.timeline.map(s=>{
    if(!s||!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<end||s.end<=s.start||!Number.isSafeInteger(s.page)||s.page<1)throw Error('Invalid timeline interval');
    if(s.pages!==undefined&&(!Array.isArray(s.pages)||new Set(s.pages.map(p=>p?.sourceId)).size!==s.pages.length||s.pages.some(p=>!p||!pdfIds.includes(p.sourceId)||p.sourceId===source.pdfSourceId||!Number.isSafeInteger(p.page)||p.page<1)))throw Error('Invalid additional page mapping');
    end=s.end;return {start:s.start,end:s.end,page:s.page,...(s.pages===undefined?{}:{pages:s.pages.map(p=>({sourceId:p.sourceId,page:p.page}))})};
  });
}
export function pageAt(timeline,seconds) {
  if(!Array.isArray(timeline)||!Number.isFinite(seconds)||seconds<0)return null;
  return timeline.find(s=>seconds>=s.start&&seconds<s.end)?.page??null;
}
export function renderAudioPanel(root,view,course,base,pdf,env=window,mediaState=null,library=null) {
  if(!view.lesson)return {dispose(){}};
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.audioPanel='';panel.style.marginTop='12px';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const e=doc.createElement(tag);e.textContent=text;parent.append(e);return e;};
  add('h2','پادکست و همگام‌سازی');
  const entries=audioEntries(course,view.lesson),pdfIds=course.sources.filter(s=>(view.lesson.sourceIds??[]).includes(s.id)&&['slide','slides','note','notes'].includes(s.kind)&&s.reviewStatus!=='rejected').map(s=>s.id);
  const select=add('select','');select.setAttribute('aria-label','انتخاب پادکست');
  for(const s of entries){const o=add('option',s.title||s.id,select);o.value=s.id;}select.disabled=!entries.length;
  const readResume=()=>{try{return mediaState?.get(view.lesson.id)??{};}catch{return {};}};
  const remember=patch=>{try{mediaState?.update(view.lesson.id,patch);}catch{}};
  const prior=readResume();if(entries.some(s=>s.id===prior.audioId))select.value=prior.audioId;
  const status=add('p','');status.setAttribute('role','status');
  const syncStatus=add('p','');syncStatus.dataset.syncStatus='';syncStatus.setAttribute('aria-live','polite');
  const official=add('a','باز کردن منبع صوت اصلی');official.target='_blank';official.rel='noopener noreferrer';official.hidden=true;
  const input=add('input','');input.type='file';input.accept='audio/*,.mp3,.m4a,.wav,.ogg,.flac,.webm';input.setAttribute('aria-label','انتخاب صوت محلی');input.style.display='block';
  const controls=add('div','');controls.hidden=true;controls.dataset.audioControls='';
  const speedLabel=add('label','سرعت پخش ',controls),speed=add('select','',speedLabel);speed.setAttribute('aria-label','سرعت پخش');
  for(const n of [0.75,1,1.25,1.5,2]){const opt=add('option',n+'×',speed);opt.value=String(n);}speed.value=String(prior.audioRate??1);
  const autoLabel=add('label',' پخش خودکار بعدی',controls),auto=add('input','',autoLabel);auto.type='checkbox';auto.setAttribute('aria-label','پخش خودکار بعدی');
  let audio=null,url=null,controller=null,generation=0,disposed=false,track=null,timeline=null,revision=null,ready=false;
  const savePosition=()=>{if(ready&&audio&&track&&Number.isFinite(audio.currentTime))remember({audioId:track.id,audioRevision:revision,audioSeconds:audio.currentTime,audioRate:Number(speed.value)});};
  const forget=library?add('button','حذف صوت محلی ذخیره‌شده'):null;if(forget){forget.type='button';forget.hidden=true;forget.addEventListener('click',async()=>{const sid=select.value;if(!doc.defaultView.confirm('فقط نسخه ذخیره‌شده مرورگر حذف شود؟'))return;try{await library.remove(sid,revision);if(!disposed&&sid===select.value)update(false,false);}catch{status.textContent='حذف نسخه مرورگر ناموفق بود.';}});}
  speed.addEventListener('change',()=>{if(audio){audio.playbackRate=Number(speed.value);savePosition();}});
  const close=add('button','بستن پخش‌کننده');close.type='button';close.hidden=true;const reopen=add('button','باز کردن دوباره صوت');reopen.type='button';reopen.hidden=true;
  close.addEventListener('click',()=>{clear();reopen.hidden=false;status.textContent='پخش‌کننده بسته شد؛ موقعیت ذخیره شده است.';});
  reopen.addEventListener('click',()=>{reopen.hidden=true;const file=input.files?.[0];if(file&&revision==='local:temporary'){try{show(file,file.name,generation,false,'local:temporary',true);}catch{status.textContent='فایل صوتی نامعتبر است.';}}else update(false,true);});
  const clear=()=>{savePosition();ready=false;close.hidden=true;controls.hidden=true;generation++;controller?.abort();controller=null;if(audio){const old=audio;audio=null;old.pause();old.removeAttribute('src');old.load();old.remove();}if(url){env.URL.revokeObjectURL(url);url=null;}syncStatus.textContent='';};
  const sync=()=>{
    if(!audio||!timeline)return;
    const interval=timeline.find(s=>audio.currentTime>=s.start&&audio.currentTime<s.end),selected=pdf.getSourceId?.()??track.pdfSourceId;
    const page=interval?(selected===track.pdfSourceId?interval.page:interval.pages?.find(p=>p.sourceId===selected)?.page??null):null;
    const message=!interval?'برای این زمان صفحه‌ای ثبت نشده است.':page===null?'برای همگام‌سازی، سند PDF مرتبط را انتخاب کنید.':pdf.setPage(page,selected)?'صفحهٔ درخواستی: '+page:'برای همگام‌سازی، سند PDF مرتبط را انتخاب کنید.';
    if(syncStatus.textContent!==message)syncStatus.textContent=message;
  };
  const setupTimeline=()=>{try{timeline=timelineFor(track,pdfIds);syncStatus.textContent=timeline?'همگام‌سازی بر اساس زمان ثبت‌شده.':'زمان‌بندی صفحه ثبت نشده است.';}catch{timeline=null;syncStatus.textContent='زمان‌بندی نامعتبر؛ صوت بدون همگام‌سازی پخش می‌شود.';}};
  const show=(blob,name,token,autoplay=false,version=null,restore=false)=>{
    if(token!==generation||disposed)return;
    const type=audioType(name,blob.type);if(!type||!blob.size)throw Error('Invalid audio');
    const saved=readResume();revision=version;const resume=restore&&saved.audioId===track?.id&&saved.audioRevision===version?saved.audioSeconds??0:0;
    url=env.URL.createObjectURL(new Blob([blob],{type}));audio=add('audio','');const active=audio;active.controls=true;active.preload='auto';active.style.width='100%';
    active.addEventListener('loadedmetadata',()=>{if(audio!==active)return;if(resume>0&&Number.isFinite(active.duration))active.currentTime=Math.max(0,Math.min(active.duration-0.01,resume));ready=true;savePosition();sync();});
    for(const event of ['timeupdate','seeked','pause','play'])active.addEventListener(event,()=>{if(audio===active){savePosition();sync();}});
    active.addEventListener('error',()=>{if(audio===active){clear();status.textContent='فایل صوتی قابل پخش نیست.';}});
    active.playbackRate=Number(speed.value);active.after(controls);controls.hidden=false;close.hidden=false;reopen.hidden=true;
    active.addEventListener('ended',()=>{if(audio!==active||disposed||!auto.checked||select.selectedIndex+1>=entries.length)return;select.selectedIndex++;update(true,false);});
    active.src=url;status.textContent='صوت آمادهٔ پخش است.';setupTimeline();
    if(autoplay)active.play().catch(()=>{if(audio===active)status.textContent='پخش خودکار ممکن نیست؛ دکمه پخش را بزنید.';});
  };
  const update=async(autoplay=false,restore=false)=>{
    clear();reopen.hidden=true;input.value='';track=entries.find(s=>s.id===select.value);timeline=null;official.hidden=true;official.removeAttribute('href');
    if(forget)forget.hidden=true;const token=generation,sid=select.value,previous=readResume();revision=null;
    if(library&&sid){try{const record=await library.get(sid);if(token!==generation||disposed)return;if(record){show(record.file,record.file.name,token,autoplay,record.revision,restore);if(forget)forget.hidden=false;status.textContent='صوت محلی ذخیره‌شده: '+record.file.name;return;}}catch{if(token!==generation||disposed)return;if(previous.audioId===sid&&typeof previous.audioRevision==='string'&&previous.audioRevision.startsWith('local:')){status.textContent='خواندن صوت محلی ناموفق بود؛ دوباره انتخاب کنید.';return;}}}
    if(restore&&previous.audioId===sid&&typeof previous.audioRevision==='string'&&previous.audioRevision.startsWith('local:')){status.textContent='صوت محلی قبلی در مرورگر موجود نیست؛ دوباره انتخاب کنید.';return;}
    const access=audioAccess(track,base);status.textContent='فایل صوتی محلی را انتخاب کنید.';
    if(access.mode==='link'){official.href=access.url;official.hidden=false;status.textContent='منبع فقط از پیوند رسمی باز می‌شود.';}
    if(access.mode!=='asset'){if(sid&&!restore)remember({audioId:sid,audioRevision:null,audioSeconds:0,audioRate:Number(speed.value)});return;}
    controller=new AbortController();status.textContent='در حال خواندن صوت…';
    try{const response=await env.fetch(access.url,{redirect:'error',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);show(await response.blob(),access.name,token,autoplay,'asset:'+access.url,restore);}
    catch{if(token===generation&&!disposed){clear();status.textContent='خواندن صوت ناموفق بود؛ فایل محلی را انتخاب کنید.';}}
  };
  select.addEventListener('change',()=>update());
  input.addEventListener('change',()=>{clear();const file=input.files?.[0];if(!file){status.textContent='فایلی انتخاب نشده است.';return;}try{show(file,file.name,generation,false,'local:temporary');}catch{clear();status.textContent='نوع فایل صوتی نامعتبر است.';}});
  root.addEventListener('uni-pdf-change',sync);update(false,true);
  return {dispose(){if(disposed)return;disposed=true;root.removeEventListener('uni-pdf-change',sync);clear();panel.remove();}};
}
