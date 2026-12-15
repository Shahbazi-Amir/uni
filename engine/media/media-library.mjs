// Browser-local copies only; never upload, never infer an academic source from a filename.
import {assertPdf} from './pdf-panel.mjs';
import {audioType} from './audio-panel.mjs';
import {videoType,inspectVideo} from './video-panel.mjs';
const pdfKinds=['slide','slides','note','notes','exam','exercise','solution','solutions','answer-key','answer_key','official-solution'],audioKinds=['audio','podcast'];
const basename=v=>typeof v==='string'?v.split(/[\\/]/).at(-1):null;
const urlFilename=value=>{try{return decodeURIComponent(new URL(value).pathname.split('/').at(-1));}catch{return null;}};
export async function fileFingerprint(file){const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return {name:file.name,size:file.size,sha256:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')};}
export function localCandidates(course,file){
  const kind=/\.pdf$/i.test(file.name)?pdfKinds:videoType(file.name,file.type)?['video']:audioType(file.name,file.type)?audioKinds:[];
  const order=new Map();for(const [i,l] of course.manifest.lessons.entries())for(const [j,s] of (l.sourceIds??[]).entries())if(!order.has(s))order.set(s,{lesson:l.title.fa,index:i+1,sourceOrder:j+1});
  for(const [i,a] of (course.manifest.assessments??[]).entries())for(const sid of [a.sourceId,a.solutionSourceId,a.legacySolutionSourceId].filter(Boolean))if(!order.has(sid))order.set(sid,{lesson:a.navigationTitle||a.id,index:course.manifest.lessons.length+i+1,sourceOrder:1});
  if(course.privateLocal===true&&course.manifest.id.startsWith('local-'))for(const [i,s] of course.sources.entries())if(s.localFilename&&s.localRole!=='link'&&!order.has(s.id))order.set(s.id,{lesson:'منبع مستقل',index:course.manifest.lessons.length+(course.manifest.assessments??[]).length+i+1,sourceOrder:1});
  return course.sources.filter(s=>kind.includes(s.kind)&&s.reviewStatus!=='rejected'&&order.has(s.id)).map(s=>({id:s.id,title:s.title||s.id,kind:s.kind,...order.get(s.id),exact:[s.assetPath,s.localFilename,s.legacy?.path,s.legacy?.file,course.mlReview?urlFilename(s.url):null].some(v=>basename(v)===file.name)})).sort((a,b)=>a.index-b.index||a.sourceOrder-b.sourceOrder);
}
export function openMediaDB(indexedDB){
  if(!indexedDB)throw Error('Browser media storage unavailable');
  return new Promise((resolve,reject)=>{const req=indexedDB.open('uni-private-media-v1',2);req.onupgradeneeded=()=>{for(const name of ['files','courses'])if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Media storage blocked'));});
}
export function createMediaLibrary(indexedDB,course){
  if(!indexedDB)throw Error('Browser media storage unavailable');
  const cid=course.manifest.id;
  const db=()=>openMediaDB(indexedDB);
  const transaction=async(mode,fn)=>{const connection=await db();try{return await new Promise((resolve,reject)=>{const tx=connection.transaction('files',mode),store=tx.objectStore('files');let result;const request=fn(store);request.onsuccess=()=>{result=request.result;};tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Media transaction aborted'));});}finally{connection.close();}};
  const binding=sid=>transaction('readonly',s=>s.get([cid,sid]));
  const bindings=async()=>{const connection=await db();try{return await new Promise((resolve,reject)=>{const tx=connection.transaction('files','readonly'),out=new Map(),store=tx.objectStore('files');for(const s of course.sources){const r=store.get([cid,s.id]);r.onsuccess=()=>{if(r.result)out.set(s.id,r.result);};}tx.oncomplete=()=>resolve(out);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Read aborted'));});}finally{connection.close();}};
  const get=async sid=>{const r=await binding(sid);return r&&r.file&&typeof r.revision==='string'?r:null;};
  const evidenceLocked=sid=>course.privateLocal===true&&course.sources.some(s=>s.id===sid&&s.localEvidenceLocked===true);
  async function put(sid,file,expectedRevision){
    const prior=await binding(sid);
    const missing=prior&&!prior.file&&prior.fingerprint;
    if(evidenceLocked(sid)&&!missing)throw Error('Original evidence file is locked; create a separate course for a new revision');
    if(!localCandidates(course,file).some(s=>s.id===sid))throw Error('Incompatible registered source');
    if(/\.pdf$/i.test(file.name))await assertPdf(file);else if(videoType(file.name,file.type))await inspectVideo(file);else if(!audioType(file.name,file.type)||!file.size)throw Error('Invalid audio file');
    const fingerprint=await fileFingerprint(file);
    if(missing&&JSON.stringify(fingerprint)!==JSON.stringify(prior.fingerprint))throw Error('File differs from backed-up original; association retained');
    const record={file,fingerprint,revision:missing?prior.revision:'local:'+crypto.randomUUID()};
    await change(sid,expectedRevision,record,missing?true:false);return record;
  }
  async function change(sid,expectedRevision,record,reattach=false){
    const connection=await db();try{await new Promise((resolve,reject)=>{const tx=connection.transaction('files','readwrite'),store=tx.objectStore('files');let conflict=false;
      const req=store.get([cid,sid]);req.onsuccess=()=>{if((req.result?.revision??null)!==expectedRevision||reattach&&!!req.result?.file){conflict=true;tx.abort();return;}if(record)store.put(record,[cid,sid]);else store.delete([cid,sid]);};
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(conflict?Error('Local file changed; original retained'):tx.error??Error('Media transaction aborted'));
    });}finally{connection.close();}
  }
  const remove=(sid,expectedRevision)=>{if(evidenceLocked(sid))throw Error('Original evidence file is locked');return change(sid,expectedRevision,null);};
  return {get,binding,bindings,put,remove};
}
export function renderMediaImport(root,view,course,library){
  if(view.lesson||view.assessment||view.practice)return;
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.mediaImport='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const e=doc.createElement(tag);e.textContent=text;parent.append(e);return e;};
  add('h2','معرفی فایل‌های محلی');add('p','نام فایل‌ها را تغییر ندهید. پیشنهاد فقط از تطابق دقیق نام ثبت‌شده است؛ نقش و ترتیب پیشنهادی را پیش از ثبت تأیید کنید. فایل در همین مرورگر می‌ماند و در Git یا پشتیبان JSON وارد نمی‌شود.');
  if(!library){add('p','ذخیره فایل در این مرورگر در دسترس نیست.');return;}
  const missingList=add('div','');let savedBindings=new Map();const bindingsReady=library.bindings().then(m=>{savedBindings=m;for(const [sid,r] of m)if(!r.file&&r.fingerprint)add('p','نیاز به اتصال مجدد: '+r.fingerprint.name+' · '+sid,missingList);}).catch(()=>add('p','خواندن ارتباط فایل‌ها ممکن نیست.',missingList));
  const input=add('input','');input.type='file';input.multiple=true;input.accept='.pdf,audio/*,video/mp4,video/webm,.mp4,.mp3,.m4a,.wav,.ogg,.flac,.webm';input.setAttribute('aria-label','معرفی چند فایل محلی');
  const rows=add('div','');let selectionGeneration=0;input.addEventListener('change',async()=>{const g=++selectionGeneration;rows.replaceChildren();await bindingsReady;if(g!==selectionGeneration||!panel.isConnected)return;for(const file of input.files??[]){
    const row=add('article','',rows);add('h3',file.name,row);const candidates=localCandidates(course,file),restored=candidates.filter(s=>{const b=savedBindings.get(s.id);return b&&!b.file&&b.fingerprint?.name===file.name&&b.fingerprint?.size===file.size;}),exact=restored.length?restored:candidates.filter(s=>s.exact);
    const select=add('select','',row);select.setAttribute('aria-label','نقش فایل '+file.name);const blank=add('option','انتخاب منبع ثبت‌شده',select);blank.value='';
    for(const s of candidates){const o=add('option',s.index+' / '+s.sourceOrder+' · '+s.lesson+' · '+s.kind+' · '+s.title,select);o.value=s.id;}
    if(exact.length===1)select.value=exact[0].id;
    const status=add('p',exact.length===1?'پیشنهاد از نام دقیق؛ تأیید شما لازم است.':candidates.length?'تطبیق قطعی نیست؛ منبع را خودتان انتخاب کنید.':'منبع سازگار ثبت نشده؛ فایل منتسب نمی‌شود.',row);
    const save=add('button','ثبت این فایل در مرورگر',row);save.type='button';save.disabled=!candidates.length;save.addEventListener('click',async()=>{if(!select.value){status.textContent='ابتدا منبع را انتخاب کنید.';return;}save.disabled=true;const sid=select.value;try{const prior=await library.binding(sid);if(prior?.file&&!doc.defaultView.confirm('فایل محلی همین منبع جایگزین شود؟'))return;const saved=await library.put(sid,file,prior?.revision??null);savedBindings.set(sid,saved);status.textContent='فایل ثبت شد؛ در درس مرتبط قابل بازگشایی است.';if(prior&&!prior.file){missingList.replaceChildren();for(const [id,r] of savedBindings)if(!r.file&&r.fingerprint)add('p','نیاز به اتصال مجدد: '+r.fingerprint.name+' · '+id,missingList);}}catch(error){status.textContent='ثبت فایل انجام نشد؛ فایل اصلی و ارتباط قبلی محفوظ است. '+(error?.message??'');}finally{save.disabled=false;}});
  }});
}
