// M01: course-scoped PDF selection; local files never leave the browser.
export function pdfEntries(course, lesson) {
  const ids = new Set(lesson?.sourceIds ?? []);
  return course.sources.filter(s => ids.has(s.id) && ['slide','slides','note','notes'].includes(s.kind) && s.reviewStatus !== 'rejected');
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
export function renderPdfPanel(root, view, course, base, env = window,mediaState=null,library=null) {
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
  let frame=null, objectUrl=null, generation=0, controller=null, disposed=false, page=1,revision=null;
  const forget=library?add('button','حذف نسخه محلی ذخیره‌شده'):null;if(forget){forget.type='button';forget.hidden=true;forget.addEventListener('click',async()=>{const sid=select.value;if(!doc.defaultView.confirm('فقط نسخه ذخیره‌شده مرورگر حذف شود؟'))return;try{await library.remove(sid,revision);if(!disposed&&sid===select.value)update(false);}catch{status.textContent='حذف نسخه مرورگر ناموفق بود.';}});}
  const pageControls=add('div','');pageControls.hidden=true;const pageInput=add('input','',pageControls);pageInput.type='number';pageInput.min='1';pageInput.step='1';pageInput.value='1';pageInput.setAttribute('aria-label','شماره صفحه PDF');const pageGo=add('button','رفتن به صفحه',pageControls);pageGo.type='button';
  const setPage=(next,sourceId)=>{if(!frame||(sourceId!==undefined&&select.value!==sourceId)||!Number.isSafeInteger(next)||next<1)return false;if(next!==page){page=next;frame.src=objectUrl+'#page='+page;if(select.value)remember({pdfId:select.value,pdfRevision:revision,pdfPage:page});}pageInput.value=String(page);return true;};
  pageGo.addEventListener('click',()=>{if(!setPage(Number(pageInput.value)))status.textContent='شماره صفحه معتبر نیست.';});
  const clear = () => {pageControls.hidden=true;generation++;controller?.abort();controller=null;frame?.remove();frame=null;open.hidden=true;open.removeAttribute('href');if(objectUrl){env.URL.revokeObjectURL(objectUrl);objectUrl=null;}page=1;root.dispatchEvent(new Event('uni-pdf-change'));};
  const show = (blob,startPage) => {
    page=startPage;pageInput.value=String(page);pageControls.hidden=false;
    objectUrl=env.URL.createObjectURL(blob.type==='application/pdf'?blob:new Blob([blob],{type:'application/pdf'}));
    frame=add('iframe','');frame.title='نمایش PDF';frame.style.width='100%';frame.style.height='70vh';frame.src=objectUrl+'#page='+page;
    frame.addEventListener('error',()=>{status.textContent='نمایش PDF ناموفق بود؛ از پیوند باز کردن استفاده کنید.';});
    open.href=objectUrl;open.hidden=false;
  };
  const load = async (blob, token,version=null,restore=false) => {await assertPdf(blob);if(token!==generation||disposed)return;const saved=readResume();revision=version;const start=restore&&saved.pdfId===select.value&&saved.pdfRevision===version?saved.pdfPage??1:1;show(blob,start);if(select.value)remember({pdfId:select.value,pdfRevision:version,pdfPage:start});status.textContent='PDF آمادهٔ نمایش است؛ در صورت عدم پشتیبانی مرورگر از پیوند باز کردن استفاده کنید.';root.dispatchEvent(new Event('uni-pdf-change'));};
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
  return {dispose(){if(disposed)return;disposed=true;clear();panel.remove();},setPage};
}
