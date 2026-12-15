// Private course transfer: JSON metadata + SHA-256 file bindings, never binary files or external upload.
import {openMediaDB,fileFingerprint,localCandidates} from '../media/media-library.mjs';
import {validateLocal} from '../media/course-intake.mjs';
import {captureBackup,validateBackup,inspectRestore,restoreBackup} from './private-backup.mjs';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const meta=r=>({manifest:r.manifest,sources:r.sources,questions:r.questions});
const validBinding=b=>obj(b)&&typeof b.sourceId==='string'&&typeof b.revision==='string'&&b.revision.startsWith('local:')&&obj(b.fingerprint)&&typeof b.fingerprint.name==='string'&&b.fingerprint.name.length>0&&Number.isSafeInteger(b.fingerprint.size)&&b.fingerprint.size>0&&/^[a-f0-9]{64}$/.test(b.fingerprint.sha256);
async function readDb(indexedDB,cid,sourceIds){
  const db=await openMediaDB(indexedDB);try{return await new Promise((resolve,reject)=>{const tx=db.transaction(['courses','files'],'readonly'),out={record:null,files:new Map()},req=tx.objectStore('courses').get(cid);req.onsuccess=()=>{out.record=req.result??null;};for(const sid of sourceIds){const r=tx.objectStore('files').get([cid,sid]);r.onsuccess=()=>{if(r.result)out.files.set(sid,r.result);};}tx.oncomplete=()=>resolve(out);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Read aborted'));});}finally{db.close();}
}
async function bindingOf(sourceId,r){
  const fingerprint=r.file?await fileFingerprint(r.file):r.fingerprint;
  const b={sourceId,revision:r.revision,fingerprint};if(!validBinding(b)||r.fingerprint&&!same(r.fingerprint,fingerprint))throw Error('Invalid local file binding');return b;
}
export async function captureCourseTransfer(indexedDB,storage,course,bank){
  const cid=course.manifest.id,record=meta({...course,questions:bank.all()}),db=await readDb(indexedDB,cid,record.sources.map(s=>s.id));
  if(course.privateLocal){if(!same(db.record,record))throw Error('Course changed; reload before exporting');validateLocal(record);}else if(!course.mlReview)throw Error('Unsupported transfer course');
  const files=[];for(const [sid,r] of db.files)files.push(await bindingOf(sid,r));
  const fresh=await readDb(indexedDB,cid,record.sources.map(s=>s.id));if(!same(fresh.record,db.record)||fresh.files.size!==db.files.size||[...db.files].some(([sid,r])=>fresh.files.get(sid)?.revision!==r.revision||!!fresh.files.get(sid)?.file!==!!r.file))throw Error('Course or file changed during export; retry');
  const activity=captureBackup(storage,cid);validateBackup(activity,cid);
  return {format:'uni-course-transfer',schemaVersion:1,courseId:cid,record,files,activity};
}
export function validateCourseTransfer(input,mlRecord=null){
  const b=typeof input==='string'?JSON.parse(input):input;
  if(!obj(b)||b.format!=='uni-course-transfer'||b.schemaVersion!==1||b.record?.manifest?.id!==b.courseId||!Array.isArray(b.files))throw Error('Invalid course transfer');
  const cid=b.courseId,record=b.record;
  if(cid==='machine-learning'){if(!mlRecord||!same(record,mlRecord))throw Error('ML baseline differs; nothing restored');}
  else validateLocal(record);
  const sourceIds=new Set(record.sources.filter(s=>s.localRole!=='link').map(s=>s.id));
  const fileCourse={...record,mlReview:cid==='machine-learning',privateLocal:cid!=='machine-learning'};
  if(!b.files.every(x=>validBinding(x)&&sourceIds.has(x.sourceId)&&localCandidates(fileCourse,{name:x.fingerprint.name,type:record.sources.find(s=>s.id===x.sourceId)?.kind==='video'?'video/'+(x.fingerprint.name.toLowerCase().endsWith('.webm')?'webm':'mp4'):''}).some(s=>s.id===x.sourceId))||new Set(b.files.map(x=>x.sourceId)).size!==b.files.length)throw Error('Invalid file bindings');
  const activity=validateBackup(b.activity,cid);
  const lessons=new Map(record.manifest.lessons.map(l=>[l.id,l]));
  for(const e of activity.entries)if(e.key==='uni:media:v1:'+cid){const d=JSON.parse(e.value);if(d.lastLesson&&!lessons.has(d.lastLesson)||d.entries.some(x=>!lessons.has(x.lessonId)||['pdfId','audioId','videoId'].some(k=>x[k]!=null&&!lessons.get(x.lessonId).sourceIds.includes(x[k]))))throw Error('Invalid media association');}
  return {format:b.format,schemaVersion:1,courseId:cid,record,files:b.files,activity};
}
export function unboundPositions(backup){const state=backup.activity.entries.find(e=>e.key==='uni:media:v1:'+backup.courseId);if(!state)return 0;return JSON.parse(state.value).entries.reduce((n,e)=>n+['pdf','audio','video'].filter(k=>typeof e[k+'Revision']==='string'&&e[k+'Revision'].startsWith('local:')&&!backup.files.some(f=>f.sourceId===e[k+'Id']&&f.revision===e[k+'Revision'])).length,0);}
export async function inspectCourseTransfer(indexedDB,storage,input,mlRecord=null){
  const b=validateCourseTransfer(input,mlRecord),db=await readDb(indexedDB,b.courseId,b.record.sources.map(s=>s.id)),plan=inspectRestore(storage,b.activity,b.courseId);
  let conflicts=plan.conflicts,missing=0;
  if(db.record&&!same(db.record,b.record))conflicts++;
  const existing=new Map();
  for(const [sid,r] of db.files){existing.set(sid,r);const expected=b.files.find(x=>x.sourceId===sid);if(!expected||!same(await bindingOf(sid,r),expected))conflicts++;}
  for(const f of b.files)if(!existing.get(f.sourceId)?.file)missing++;
  const unknown=b.courseId==='machine-learning'?0:b.record.sources.filter(s=>s.localRole!=='link'&&!b.files.some(f=>f.sourceId===s.id)).length;
  return {backup:b,conflicts,missing,unknown,unbound:unboundPositions(b),additions:plan.additions,existing};
}
export async function restoreCourseTransfer(indexedDB,storage,input,mlRecord=null){
  const plan=await inspectCourseTransfer(indexedDB,storage,input,mlRecord),b=plan.backup,cid=b.courseId;if(plan.conflicts)throw Error('Existing data conflicts; nothing written');
  const additions=b.activity.entries.filter(e=>storage.getItem(e.key)===null);
  const db=await openMediaDB(indexedDB);
  try{
    restoreBackup(storage,b.activity,cid);
    try{await new Promise((resolve,reject)=>{const tx=db.transaction(['courses','files'],'readwrite'),courses=tx.objectStore('courses'),files=tx.objectStore('files');let conflict=false;
      const fail=()=>{conflict=true;tx.abort();};
      const cr=courses.get(cid);cr.onsuccess=()=>{if(cr.result&&!same(cr.result,b.record))return fail();if(!cr.result&&cid!=='machine-learning')courses.add(b.record,cid);};
      for(const s of b.record.sources){const expected=b.files.find(f=>f.sourceId===s.id),previous=plan.existing.get(s.id),r=files.get([cid,s.id]);r.onsuccess=()=>{const current=r.result;if(current){if(!previous||current.revision!==previous.revision||!!current.file!==!!previous.file||!same(current.fingerprint,previous.fingerprint))return fail();}else if(previous)return fail();else if(expected)files.add({file:null,revision:expected.revision,fingerprint:expected.fingerprint},[cid,s.id]);};}
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(conflict?Error('Storage changed during restore'):tx.error??Error('Restore aborted'));
    });}catch(error){let failed=false;for(const e of additions)try{if(storage.getItem(e.key)===e.value)storage.removeItem(e.key);if(storage.getItem(e.key)!==null)failed=true;}catch{failed=true;}if(failed)throw Error('Restore incomplete; rollback not verified. Keep backup and inspect data');throw error;}
    return {missing:plan.missing};
  }finally{db.close();}
}
export function renderCourseTransfer(root,view,env,course,bank,catalog){
  if(view.lesson||view.assessment||view.practice||course&&!course.privateLocal&&!course.mlReview)return;
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.courseTransfer='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const e=doc.createElement(tag);e.textContent=text;parent.append(e);return e;};
  add('h2','انتقال کامل فراداده دوره');add('p','بانک، ارتباط منابع، بازبینی و موقعیت رسانه در JSON؛ فایل‌های بزرگ جدا می‌مانند. پس از انتقال همان فایل را با نام و محتوای دقیق از داشبورد معرفی کنید. فایل پشتیبان خصوصی است؛ تب‌های دیگر را ببندید.');
  const status=add('p','');status.dataset.transferStatus='';status.setAttribute('role','status');
  if(course){const exportBtn=add('button','دریافت پشتیبان کامل فراداده');exportBtn.type='button';exportBtn.addEventListener('click',async()=>{exportBtn.disabled=true;try{const b=await captureCourseTransfer(env.indexedDB,env.localStorage,course,bank),url=env.URL.createObjectURL(new Blob([JSON.stringify(b,null,2)],{type:'application/json'})),a=add('a','');a.href=url;a.download=b.courseId+'-course-transfer.json';a.click();a.remove();env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);status.textContent='پشتیبان ساخته شد؛ فایل‌های اصلی را جدا نگه دارید. '+(unboundPositions(b)?'موقعیت رسانه بدون اتصال قابل بازیابی دقیق: '+unboundPositions(b)+'؛ داده خام محفوظ است.':'');}catch(e){status.textContent='پشتیبان ناموفق: '+e.message;}finally{exportBtn.disabled=false;}});}
  const file=add('input','');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','انتخاب پشتیبان کامل دوره');
  const inspect=add('button','بررسی پشتیبان کامل');inspect.type='button';const confirm=add('input','',add('label','پشتیبان اصلی محفوظ و تب‌های دیگر بسته‌اند '));confirm.type='checkbox';confirm.setAttribute('aria-label','تأیید انتقال کامل');const apply=add('button','بازیابی کامل بدون بازنویسی');apply.type='button';apply.disabled=true;
  let planned=null,ml=null,generation=0;const refresh=()=>apply.disabled=!planned||!confirm.checked||planned.conflicts>0;
  file.addEventListener('change',()=>{generation++;planned=null;confirm.checked=false;refresh();});confirm.addEventListener('change',refresh);
  const readMl=async()=>{const base='/courses/machine-learning/';const read=async p=>{const r=await env.fetch(base+p,{redirect:'error'});if(!r.ok)throw Error('ML review unavailable');return r.json();};return {manifest:await read('course.json'),sources:await read('sources/registry.json'),questions:await read('questions/registry.json')};};
  inspect.addEventListener('click',async()=>{const gen=++generation;planned=null;refresh();try{const selected=file.files?.[0];if(!selected||selected.size>50*1024*1024)throw Error('Invalid backup size');const b=JSON.parse(await selected.text());if(course&&b.courseId!==course.manifest.id)throw Error('Different course; restore from intake');ml=b.courseId==='machine-learning'&&catalog.mlReview?await readMl():null;const result=await inspectCourseTransfer(env.indexedDB,env.localStorage,b,ml);if(gen!==generation||!panel.isConnected)return;planned=result;status.textContent='تعارض: '+result.conflicts+' · فایل نیازمند اتصال مجدد: '+result.missing+' · منبع بدون اثرانگشت فایل: '+result.unknown+' · موقعیت بدون اتصال قابل بازیابی دقیق: '+result.unbound+' · رکورد مطالعه جدید: '+result.additions;refresh();}catch(e){if(gen===generation)status.textContent='بررسی ناموفق؛ هیچ داده‌ای نوشته نشد. '+e.message;}});
  apply.addEventListener('click',async()=>{if(!planned||!confirm.checked||planned.conflicts)return;apply.disabled=true;try{const b=planned.backup;await restoreCourseTransfer(env.indexedDB,env.localStorage,b,ml);env.location.href='?course='+encodeURIComponent(b.courseId)+(b.courseId==='machine-learning'?'':'&local=1')+'#/course/'+encodeURIComponent(b.courseId);}catch(e){status.textContent='بازیابی ناموفق؛ داده قبلی محفوظ بماند. '+e.message;planned=null;refresh();}});
}
