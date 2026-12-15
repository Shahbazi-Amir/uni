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
export function renderPdfPanel(root, view, course, base, env = window) {
  if (!view.lesson) return {dispose(){},setPage(){return false;}};
  const doc = root.ownerDocument;
  const panel = doc.createElement('section'); panel.className = 'card'; panel.dataset.pdfPanel = ''; panel.style.marginTop = '12px'; root.querySelector('main').append(panel);
  const add = (tag,text,parent=panel) => {const e=doc.createElement(tag); e.textContent=text; parent.append(e); return e;};
  add('h2','اسلاید و جزوه');
  const entries = pdfEntries(course,view.lesson);
  const select = add('select',''); select.setAttribute('aria-label','انتخاب سند');
  for (const s of entries) {const o=add('option',s.title||s.id,select);o.value=s.id;}
  select.disabled = !entries.length;
  const status = add('p',''); status.setAttribute('role','status');
  const official = add('a','باز کردن منبع اصلی'); official.target='_blank';official.rel='noopener noreferrer';official.hidden=true;
  const input = add('input','');input.type='file';input.accept='.pdf,application/pdf';input.setAttribute('aria-label','انتخاب PDF محلی');input.style.display='block';
  const open = add('a','باز کردن PDF در پنجره جدا');open.target='_blank';open.rel='noopener noreferrer';open.hidden=true;
  let frame=null, objectUrl=null, generation=0, controller=null, disposed=false, page=1;
  const clear = () => {generation++;controller?.abort();controller=null;frame?.remove();frame=null;open.hidden=true;open.removeAttribute('href');if(objectUrl){env.URL.revokeObjectURL(objectUrl);objectUrl=null;}page=1;root.dispatchEvent(new Event('uni-pdf-change'));};
  const show = blob => {
    objectUrl=env.URL.createObjectURL(blob.type==='application/pdf'?blob:new Blob([blob],{type:'application/pdf'}));
    frame=add('iframe','');frame.title='نمایش PDF';frame.style.width='100%';frame.style.height='70vh';frame.src=objectUrl+'#page=1';
    frame.addEventListener('error',()=>{status.textContent='نمایش PDF ناموفق بود؛ از پیوند باز کردن استفاده کنید.';});
    open.href=objectUrl;open.hidden=false;
  };
  const load = async (blob, token) => {await assertPdf(blob);if(token!==generation||disposed)return;show(blob);status.textContent='PDF آمادهٔ نمایش است؛ در صورت عدم پشتیبانی مرورگر از پیوند باز کردن استفاده کنید.';root.dispatchEvent(new Event('uni-pdf-change'));};
  const update = async () => {
    clear();input.value='';official.hidden=true;official.removeAttribute('href');
    const access=pdfAccess(entries.find(s=>s.id===select.value),base);
    status.textContent='فایل PDF محلی را انتخاب کنید.';
    if(access.mode==='link'){official.href=access.url;official.hidden=false;status.textContent='منبع فقط از پیوند رسمی باز می‌شود.';}
    if(access.mode!=='asset')return;
    const token=generation;controller=new AbortController();status.textContent='در حال خواندن PDF…';
    try{const response=await env.fetch(access.url,{redirect:'error',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);await load(await response.blob(),token);}
    catch{if(token===generation&&!disposed){clear();status.textContent='خواندن PDF ناموفق بود؛ فایل محلی را انتخاب کنید.';}}
  };
  select.addEventListener('change',update);
  input.addEventListener('change',async()=>{
    clear();const file=input.files?.[0],token=generation;
    if(!file){status.textContent='فایلی انتخاب نشده است.';return;}
    if(!/\.pdf$/i.test(file.name)){status.textContent='فقط فایل PDF پذیرفته می‌شود.';return;}
    try{await load(file,token);}catch{if(token===generation&&!disposed){clear();status.textContent='فایل PDF معتبر نیست یا خوانده نشد.';}}
  });
  update();
  return {dispose(){if(disposed)return;disposed=true;clear();panel.remove();},setPage(next,sourceId){if(!frame||(sourceId!==undefined&&select.value!==sourceId)||!Number.isSafeInteger(next)||next<1)return false;if(next!==page){page=next;frame.src=objectUrl+'#page='+page;}return true;}};
}
