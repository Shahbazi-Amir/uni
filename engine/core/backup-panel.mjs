// File selection and export are entirely local; no fetch, upload or server writes.
import {captureBackup,validateBackup,inspectRestore,restoreBackup} from './private-backup.mjs';
import {inspectLegacyBackup} from '../import/legacy-activity.mjs';
export function renderBackupPanel(root,view,storage,manifest,bank){
  if(view.lesson||view.assessment||view.practice)return;
  const doc=root.ownerDocument,panel=doc.createElement('section');
  panel.className='card';panel.dataset.backupPanel='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;};
  add('h2','پشتیبان‌گیری و انتقال اطلاعات شخصی');
  add('p','فایل‌ها فقط در این مرورگر خوانده می‌شوند. پشتیبان ممکن است حاوی اطلاعات خصوصی باشد؛ آن را به Git یا فضای عمومی منتقل نکنید.');
  const feedback=add('p','');feedback.setAttribute('role','status');
  if(!storage){feedback.textContent='فضای ذخیره‌سازی در دسترس نیست.';return;}
  function download(name,text){
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=doc.createElement('a');
    a.href=url;a.download=name;panel.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const exportBtn=add('button','دریافت پشتیبان دوره');exportBtn.type='button';
  exportBtn.addEventListener('click',()=>{try{download(manifest.id+'-private-backup.json',JSON.stringify(captureBackup(storage,manifest.id),null,2));feedback.textContent='فایل پشتیبان ساخته شد؛ آن را در محل خصوصی نگه دارید.';}catch{feedback.textContent='پشتیبان‌گیری ناموفق بود.';}});
  const archiveBtn=add('button','دریافت فایل قدیمی محفوظ');archiveBtn.type='button';
  const refreshArchive=()=>{try{archiveBtn.hidden=manifest.id!=='machine-learning'||storage.getItem('uni:legacy:v1:machine-learning')===null;}catch{archiveBtn.hidden=true;}};
  refreshArchive();archiveBtn.addEventListener('click',()=>{try{const archive=JSON.parse(storage.getItem('uni:legacy:v1:machine-learning'));if(typeof archive.raw!=='string')throw Error('missing');download('ml-legacy-original.json',archive.raw);}catch{feedback.textContent='خواندن آرشیو قدیمی ممکن نیست.';}});
  const form=add('div','');form.className='backup-form';
  const field=(tag,label)=>{const wrap=add('label',label,form),el=add(tag,'',wrap);el.setAttribute('aria-label',label);return el;};
  const file=field('input','انتخاب فایل پشتیبان');file.type='file';file.accept='.json,application/json';
  const confirmRevision=field('input','تأیید می‌کنم سؤال‌های فایل قدیمی با نسخهٔ پایهٔ ML یکسان هستند');confirmRevision.type='checkbox';confirmRevision.parentElement.hidden=manifest.id!=='machine-learning';
  const review=add('button','بررسی فایل بدون انتقال',form);review.type='button';
  const report=add('p','',form);report.dataset.backupReport='';
  const confirmation=field('input','پشتیبان فعلی را نگه داشته‌ام و تب‌های دیگر را بسته‌ام');confirmation.type='checkbox';
  const apply=add('button','انتقال بدون بازنویسی',form);apply.type='button';apply.disabled=true;
  let planned=null,version=0;
  const update=()=>{apply.disabled=!planned||!confirmation.checked||planned.conflicts>0;};
  const invalidate=()=>{version++;planned=null;confirmation.checked=false;report.textContent='';update();};
  file.addEventListener('change',invalidate);confirmRevision.addEventListener('change',invalidate);confirmation.addEventListener('change',update);
  review.addEventListener('click',async()=>{
    invalidate();const gen=version;
    try{
      const selected=file.files?.[0];if(!selected||selected.size>5*1024*1024)throw Error('Missing or too large');
      const raw=await selected.text();if(gen!==version||!panel.isConnected)return;
      const parsed=JSON.parse(raw);
      const legacy=parsed?.format!=='uni-private-backup';
      const result=legacy?inspectLegacyBackup(raw,manifest,bank,{confirmQuestionRevision:confirmRevision.checked}):{backup:validateBackup(parsed,manifest.id)};
      const summary=inspectRestore(storage,result.backup,manifest.id);
      planned={backup:result.backup,conflicts:summary.conflicts};
      report.textContent='رکورد جدید: '+summary.additions+' · یکسان: '+summary.identical+' · تعارض: '+summary.conflicts+
        (result.report?' · درس: '+result.report.lessons+' · سؤال شخصی: '+result.report.personalQuestions+' · پاسخ قدیمی قابل انتقال: '+result.report.officialResponses+' · موارد نیازمند بررسی: '+result.report.unmapped+' · متن فایل اصلی محفوظ می‌ماند.':'');
      feedback.textContent=summary.conflicts?'تعارض وجود دارد؛ چیزی منتقل نمی‌شود.':'بررسی انجام شد؛ هنوز چیزی منتقل نشده است.';update();
    }catch{if(gen===version&&panel.isConnected){planned=null;report.textContent='فایل نامعتبر، بزرگ یا متعلق به دورهٔ دیگری است.';feedback.textContent='هیچ داده‌ای منتقل نشد.';update();}}
  });
  apply.addEventListener('click',()=>{
    if(!planned||!confirmation.checked||planned.conflicts)return;
    try{const result=restoreBackup(storage,planned.backup,manifest.id);invalidate();feedback.textContent='انتقال انجام شد؛ '+result.added+' رکورد جدید، '+result.identical+' یکسان. برای به‌روزرسانی داشبورد و درس‌ها صفحه را تازه کنید.';refreshArchive();}
    catch(error){invalidate();feedback.textContent='انتقال ناموفق: '+error.message;}
  });
}
