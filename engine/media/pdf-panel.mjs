// M01: course-scoped PDF selection; local files never leave the browser.
export function pdfEntries(course, lesson) {
  const sources = new Map(course.sources.map(s=>[s.id,s]));
  return (lesson?.sourceIds ?? []).map(id=>sources.get(id)).filter(s => s && ['slide','slides','note','notes'].includes(s.kind) && s.reviewStatus !== 'rejected');
}
export function pdfAccess(source, base) {
  if (!source || source.reviewStatus !== 'verified') return {mode:'local'};
  if (source.publicationStatus === 'approved' && typeof source.rightsEvidence === 'string' && source.rightsEvidence.trim() && typeof source.assetPath === 'string' && /^public-assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.pdf$/i.test(source.assetPath)) {
    const root = new URL(base);
    if (['http:','https:'].includes(root.protocol) && root.pathname.endsWith('/') && !root.search && !root.hash) {
      const url = new URL(source.assetPath, root);
      if (url.href.startsWith(root.href)) return {mode:'asset',url:url.href};
    }
  }
  if (['approved','link_only'].includes(source.publicationStatus)) {
    try {
      const url = new URL(source.url);
      if (['https:','http:'].includes(url.protocol) && !url.username && !url.password) return {mode:'link',url:url.href};
    } catch {}
  }
  return {mode:'local'};
}
export async function assertPdf(blob) {
  if (!blob || (blob.type && blob.type !== 'application/pdf')) throw Error('PDF MIME required');
  const head = await blob.slice(0,5).text();
  if (head !== '%PDF-') throw Error('PDF signature missing');
}
export function renderPdfPanel(root, view, course, base, env = window,mediaState=null,library=null,viewerFactory=null) {
  if (!view.lesson) return {dispose(){},setPage(){return false;}};
  const doc = root.ownerDocument;
  const panel = doc.createElement('section'); panel.className = 'card'; panel.dataset.pdfPanel = ''; panel.style.marginTop = '12px'; root.querySelector('main').append(panel);
  const add = (tag,text,parent=panel) => {const e=doc.createElement(tag); e.textContent=text; parent.append(e); return e;};
  add('h2','اسلاید و جزوه');
  const entries = pdfEntries(course,view.lesson);
  const select = add('select',''); select.setAttribute('aria-label','انتخاب سند');
  for (const s of entries) {const o=add('option',s.title||s.id,select);o.value=s.id;}
  select.disabled = !entries.length;
  const readResume=()=>{try{return mediaState?.get(view.lesson.id)??{};}catch{return {};}};
  const remember=patch=>{try{mediaState?.update(view.lesson.id,patch);}catch{}};
  const prior=readResume();if(entries.some(s=>s.id===prior.pdfId))select.value=prior.pdfId;
  const status = add('p',''); status.setAttribute('role','status');
  const official = add('a','باز کردن منبع اصلی'); official.target='_blank';official.rel='noopener noreferrer';official.hidden=true;
  const input = add('input','');input.type='file';input.accept='.pdf,application/pdf';input.setAttribute('aria-label','انتخاب PDF محلی');input.style.display='block';
  const open = add('a','باز کردن PDF در پنجره جدا');open.target='_blank';open.rel='noopener noreferrer';open.hidden=true;
  let frame=null, viewer=null, pageCount=0, objectUrl=null, generation=0, controller=null, disposed=false, page=1,revision=null,fit=true,loading=false;
  const forget=library?add('button','حذف نسخه محلی ذخیره‌شده'):null;if(forget){forget.type='button';forget.hidden=true;forget.addEventListener('click',async()=>{const sid=select.value;if(!doc.defaultView.confirm('فقط نسخه ذخیره‌شده مرورگر حذف شود؟'))return;try{await library.remove(sid,revision);if(!disposed&&sid===select.value)update(false);}catch{status.textContent='حذف نسخه مرورگر ناموفق بود.';}});}
  const pageControls=add('div','');pageControls.hidden=true;const pageInput=add('input','',pageControls);pageInput.type='number';pageInput.min='1';pageInput.step='1';pageInput.value='1';pageInput.setAttribute('aria-label','شماره صفحه PDF');const pageGo=add('button','رفتن به صفحه',pageControls);pageGo.type='button';
  const prev=add('button','صفحه قبل',pageControls),next=add('button','صفحه بعد',pageControls),fitButton=add('button','Fit Page',pageControls),total=add('span','',pageControls);prev.type=next.type=fitButton.type='button';total.dataset.pageCount='';
  const controls=()=>{pageInput.value=String(page);pageInput.max=String(pageCount);total.textContent=page+' / '+pageCount;prev.disabled=page<=1;next.disabled=page>=pageCount;};
  const draw=number=>{const g=generation,sid=select.value,version=revision;if(viewer){const active=viewer;active.render(number,fit).then(ok=>{if(ok&&g===generation&&active===viewer&&sid)remember({pdfId:sid,pdfRevision:version,pdfPage:number});}).catch(()=>{if(g===generation)status.textContent='نمایش صفحه ناموفق بود.';});}else if(frame){frame.src=objectUrl+'#page='+number;if(sid)remember({pdfId:sid,pdfRevision:version,pdfPage:number});}};
  const setPage=(number,sourceId)=>{if(loading||(!frame&&!viewer)||(sourceId!==undefined&&select.value!==sourceId)||!Number.isSafeInteger(number)||number<1||number>pageCount)return false;if(number!==page){page=number;draw(page);}controls();return true;};
  prev.addEventListener('click',()=>setPage(page-1));next.addEventListener('click',()=>setPage(page+1));fitButton.addEventListener('click',()=>{fit=true;if(viewer)draw(page);});
  pageGo.addEventListener('click',()=>{if(!setPage(Number(pageInput.value)))status.textContent='شماره صفحه معتبر نیست.';});
  const clear = () => {pageControls.hidden=true;loading=false;generation++;controller?.abort();controller=null;viewer?.dispose();viewer=null;pageCount=0;frame?.remove();frame=null;open.hidden=true;open.removeAttribute('href');if(objectUrl){env.URL.revokeObjectURL(objectUrl);objectUrl=null;}page=1;root.dispatchEvent(new Event('uni-pdf-change'));};
  const host=add('div','');host.dataset.pdfCanvasHost='';host.style.minWidth='0';
  const load = async (blob, token,version=null,restore=false) => {
    await assertPdf(blob);if(token!==generation||disposed)return;
    const saved=readResume();revision=version;loading=true;
    if(viewerFactory){const opened=await viewerFactory(blob,host,env);if(token!==generation||disposed){opened.dispose();return;}viewer=opened;pageCount=viewer.numPages;}
    else{pageCount=typeof env.inspectPdf==='function'?await env.inspectPdf(blob):1;if(token!==generation||disposed)return;}
    if(!Number.isSafeInteger(pageCount)||pageCount<1)throw Error('Invalid PDF page count');
    const requested=restore&&saved.pdfId===select.value&&saved.pdfRevision===version?saved.pdfPage??1:1;
    page=requested>=1&&requested<=pageCount?requested:1;controls();
    objectUrl=env.URL.createObjectURL(blob.type==='application/pdf'?blob:new Blob([blob],{type:'application/pdf'}));open.href=objectUrl;open.hidden=false;
    if(viewer){const active=viewer;if(!await active.render(page,true)||token!==generation||disposed)return;}
    else{frame=add('iframe','',host);frame.title='نمایش PDF';frame.style.width='100%';frame.style.height='70vh';frame.src=objectUrl+'#page='+page;}
    if(select.value)remember({pdfId:select.value,pdfRevision:version,pdfPage:page});
    loading=false;pageControls.hidden=false;status.textContent='PDF آمادهٔ نمایش است.';root.dispatchEvent(new Event('uni-pdf-change'));
  };
  const update = async (restore=false) => {
    clear();input.value='';official.hidden=true;official.removeAttribute('href');
    if(forget)forget.hidden=true;const sid=select.value,token=generation,previous=readResume();revision=null;
    if(library&&sid){try{const record=await library.get(sid);if(token!==generation||disposed)return;if(record){await load(record.file,token,record.revision,restore);if(token!==generation||disposed)return;if(forget)forget.hidden=false;status.textContent='فایل محلی ذخیره‌شده: '+record.file.name;return;}}catch{if(token!==generation||disposed)return;if(previous.pdfId===sid&&typeof previous.pdfRevision==='string'&&previous.pdfRevision.startsWith('local:')){status.textContent='خواندن نسخه محلی ناموفق بود؛ فایل را دوباره انتخاب کنید.';return;}}}
    if(restore&&previous.pdfId===sid&&typeof previous.pdfRevision==='string'&&previous.pdfRevision.startsWith('local:')){status.textContent='فایل محلی قبلی در مرورگر موجود نیست؛ دوباره انتخاب کنید.';return;}
    const access=pdfAccess(entries.find(s=>s.id===sid),base);
    status.textContent='فایل PDF محلی را انتخاب کنید.';
    if(access.mode==='link'){official.href=access.url;official.hidden=false;status.textContent='منبع فقط از پیوند رسمی باز می‌شود.';}
    if(access.mode!=='asset'){if(sid&&!restore)remember({pdfId:sid,pdfRevision:null,pdfPage:1});return;}
    controller=new AbortController();status.textContent='در حال خواندن PDF…';
    try{const response=await env.fetch(access.url,{redirect:'error',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);await load(await response.blob(),token,'asset:'+access.url,restore);}
    catch{if(token===generation&&!disposed){clear();status.textContent='خواندن PDF ناموفق بود؛ فایل محلی را انتخاب کنید.';}}
  };
  select.addEventListener('change',()=>update(false));
  input.addEventListener('change',async()=>{
    clear();const file=input.files?.[0],token=generation;
    if(!file){status.textContent='فایلی انتخاب نشده است.';return;}
    if(!/\.pdf$/i.test(file.name)){status.textContent='فقط فایل PDF پذیرفته می‌شود.';return;}
    try{await load(file,token,'local:temporary');}catch{if(token===generation&&!disposed){clear();status.textContent='فایل PDF معتبر نیست یا خوانده نشد.';}}
  });
  update(true);
  return {dispose(){if(disposed)return;disposed=true;clear();panel.remove();},setPage,getSourceId:()=>select.value,getPageCount:()=>pageCount};
}
