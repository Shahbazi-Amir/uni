// I01/I04: private course intake from unchanged user-selected files.
// Reuse the shared manifest/source/question validators; no publication or server file upload.
import {validateManifest} from '../core/manifest.mjs';
import {validateSourceRegistry,validateSourceLinks} from '../core/course-loader.mjs';
import {createQuestionBank} from '../assessment/question-bank.mjs';
import {assertPdf} from './pdf-panel.mjs';
import {audioType,timelineFor} from './audio-panel.mjs';
import {inspectPdfPages} from './pdf-renderer.mjs';
import {openMediaDB} from './media-library.mjs';
import {videoType,inspectVideo} from './video-panel.mjs';
import {safeSourceUrl} from '../core/resource-directory.mjs';
import {buildPrivateQuestions,renderPrivateQuestionEditor,draftsFromRecord} from '../assessment/private-assessment-intake.mjs';
const roleKinds={'slide':'slide','notes-a':'notes','notes-b':'notes','audio':'podcast','exam':'exam','exercise':'exercise','solution':'solution','video':'video','link':'link'};
const pdfRoles=['slide','notes-a','notes-b','exam','exercise','solution'];
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
export function fileRole(file){
  if(videoType(file.name,file.type))return {type:'video',role:'video'};
  if(audioType(file.name,file.type))return {type:'audio',role:'audio'};
  if(!/\.pdf$/i.test(file.name))return {type:'unsupported',role:''};
  const name=file.name.toLowerCase();
  if(/(^|[^a-z])(solutions?|answer[-_ ]?keys?|answers?)([^a-z]|$)|پاسخنامه|پاسخ‌نامه/.test(name))return {type:'pdf',role:'solution'};
  if(/(^|[^a-z])(exam|midterm|final|quiz)([^a-z]|$)|آزمون/.test(name))return {type:'pdf',role:'exam'};
  if(/(^|[^a-z])(exercise|homework|assignment)([^a-z]|$)|تمرین/.test(name))return {type:'pdf',role:'exercise'};
  const slide=/(^|[^a-z])slides?([^a-z]|$)|اسلاید/.test(name),note=/(^|[^a-z])notes?([^a-z]|$)|جزوه/.test(name);
  return {type:'pdf',role:slide===note?'':slide?'slide':/(^|[^a-z])b([^a-z]|$)/.test(name)?'notes-b':'notes-a'};
}
export function validateLocal(record){
  const {manifest,sources,questions}=record??{};
  if(!manifest?.id?.startsWith('local-')||manifest.status!=='draft'||!Array.isArray(sources)||sources.some(s=>s.reviewStatus!=='pending'||s.publicationStatus!=='prohibited'||s.assetPath!=null||s.url!=null||s.localRole==='link'&&(s.kind!=='link'||!safeSourceUrl(s.localLink)||!nonempty(s.localOrigin))||s.localRole!=='link'&&s.localLink!=null)||!Array.isArray(questions))throw Error('Invalid private draft');
  for(const result of [validateManifest(manifest,manifest.id),validateSourceRegistry(sources),validateSourceLinks(manifest,sources)])if(!result.ok)throw Error(result.errors.join('; '));
  createQuestionBank({manifest,sources,privateLocal:true},questions);
  if(questions.length){const rebuiltManifest=structuredClone(manifest),rebuilt=buildPrivateQuestions(rebuiltManifest,sources,draftsFromRecord(record));if(JSON.stringify(rebuilt)!==JSON.stringify(questions)||JSON.stringify(rebuiltManifest.assessments)!==JSON.stringify(manifest.assessments))throw Error('Private review draft and bank differ; original retained');}
  return record;
}
export function buildLocalDraft(cid,title,items,drafts=[]){
  if(!/^local-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cid)||!nonempty(title)||!Array.isArray(items)||!items.length)throw Error('Course title and files required');
  if(new Set(items.map(x=>x.id)).size!==items.length||items.some(x=>!nonempty(x.id)||!nonempty(x.name)||!nonempty(x.lesson)||!Number.isSafeInteger(x.order)||x.order<1||!Object.hasOwn(roleKinds,x.role)||(pdfRoles.includes(x.role)?!Number.isSafeInteger(x.pageCount)||x.pageCount<1:x.role==='link'?!safeSourceUrl(x.link)||!nonempty(x.origin):!Number.isFinite(x.duration)||x.duration<=0)))throw Error('Invalid file role, order or media');
  const lessons=[],sources=[],groups=new Map(),byId=new Map(items.map(x=>[x.id,x]));
  for(const item of items.filter(x=>!['exam','exercise','solution'].includes(x.role))){if(!groups.has(item.lesson))groups.set(item.lesson,[]);groups.get(item.lesson).push(item);}
  for(const [name,group] of groups){
    if(new Set(group.map(x=>x.order)).size!==group.length)throw Error('Duplicate order within a lesson');
    group.sort((a,b)=>a.order-b.order);
    lessons.push({id:'lesson-'+(lessons.length+1),title:{fa:name,en:name},sourceIds:group.map(x=>x.id)});
  }
  for(const x of items){
    const s={id:x.id,kind:roleKinds[x.role],title:x.name,localFilename:x.name,localRole:x.role,reviewStatus:'pending',publicationStatus:'prohibited',url:null,rightsEvidence:null};
    if(pdfRoles.includes(x.role))s.localPageCount=x.pageCount;
    else if(x.role==='link'){s.localLink=safeSourceUrl(x.link);s.localOrigin=x.origin;delete s.localFilename;}
    else if(x.role==='video'){s.localDuration=x.duration;}
    else{
      s.localDuration=x.duration;
      const intervals=x.intervals??[];
      if(intervals.length){
        const primary=byId.get(x.primary),a=x.noteA?byId.get(x.noteA):null,b=x.noteB?byId.get(x.noteB):null;
        if(!primary||primary.role!=='slide'||primary.lesson!==x.lesson||x.noteA&&(!a||a.role!=='notes-a'||a.lesson!==x.lesson)||x.noteB&&(!b||b.role!=='notes-b'||b.lesson!==x.lesson)||new Set([primary.id,a?.id,b?.id].filter(Boolean)).size!==[primary.id,a?.id,b?.id].filter(Boolean).length)throw Error('Unknown or incompatible mapped document');
        s.pdfSourceId=primary.id;
        s.timeline=intervals.map(t=>{
          const pages=[];
          if(!Number.isFinite(t.start)||!Number.isFinite(t.end)||t.end>x.duration||!Number.isSafeInteger(t.page)||t.page<1||t.page>primary.pageCount)throw Error('Invalid time or slide page');
          for(const [doc,num] of [[a,t.pageA],[b,t.pageB]])if(doc){if(!Number.isSafeInteger(num)||num<1||num>doc.pageCount)throw Error('Invalid note page');pages.push({sourceId:doc.id,page:num});}else if(num!=null)throw Error('Note page without document');
          return {start:t.start,end:t.end,page:t.page,...(pages.length?{pages}:{})};
        });
        timelineFor(s,items.filter(i=>i.lesson===x.lesson&&pdfRoles.includes(i.role)).map(i=>i.id));
      }else if(x.primary||x.noteA||x.noteB)throw Error('Document selected without a time interval');
    }
    if(['exam','exercise','solution','slide'].includes(x.role))s.localEvidenceLocked=true;
    if(x.institution?.trim())s.institution=x.institution.trim();if(x.year?.trim())s.year=x.year.trim();if(x.term?.trim())s.term=x.term.trim();
    sources.push(s);
  }
  const assessments=items.filter(x=>['exam','exercise'].includes(x.role)).sort((a,b)=>a.order-b.order).map(x=>{const solution=x.solutionId?byId.get(x.solutionId):null;if(x.solutionId&&solution?.role!=='solution')throw Error('Invalid linked answer key');return {id:'assessment-'+x.id,kind:x.role,sourceId:x.id,questionIds:[],...(solution?{solutionSourceId:solution.id}:{})};});
  const manifest={schemaVersion:1,id:cid,title:{fa:title,en:title},status:'draft',syllabus:[],languages:['fa','en'],sourceRegistry:'sources/registry.json',lessons,assessments};
  const questions=buildPrivateQuestions(manifest,sources,drafts);return validateLocal({manifest,sources,questions});
}
export async function inspectAudioDuration(file,env=window){
  if(!audioType(file.name,file.type)||!file.size)throw Error('Invalid audio type');
  const url=env.URL.createObjectURL(file),audio=new env.Audio();
  try{return await new Promise((resolve,reject)=>{const timer=env.setTimeout(()=>reject(Error('Audio metadata timeout')),8000);
    const done=(fn,value)=>{env.clearTimeout(timer);fn(value);};
    audio.addEventListener('loadedmetadata',()=>Number.isFinite(audio.duration)&&audio.duration>0?done(resolve,audio.duration):done(reject,Error('Invalid audio duration')),{once:true});
    audio.addEventListener('error',()=>done(reject,Error('Unreadable audio')),{once:true});audio.preload='metadata';audio.src=url;
  });}finally{audio.pause();audio.removeAttribute('src');audio.load();env.URL.revokeObjectURL(url);}
}
export async function saveLocalCourse(indexedDB,record,files){
  validateLocal(record);const cid=record.manifest.id;
  const fileSources=record.sources.filter(s=>s.localRole!=='link');
  if(fileSources.length!==files.size||fileSources.some(s=>!files.has(s.id)||files.get(s.id).name!==s.localFilename))throw Error('File association mismatch');
  const db=await openMediaDB(indexedDB);
  try{await new Promise((resolve,reject)=>{const tx=db.transaction(['courses','files'],'readwrite');
    tx.objectStore('courses').add(record,cid);
    for(const [sid,file] of files)tx.objectStore('files').add({file,revision:'local:'+crypto.randomUUID()},[cid,sid]);
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Course save aborted'));
  });}finally{db.close();}
}
async function queryCourses(indexedDB,fn){
  const db=await openMediaDB(indexedDB);try{return await new Promise((resolve,reject)=>{const tx=db.transaction('courses','readonly'),r=fn(tx.objectStore('courses'));let value;r.onsuccess=()=>{value=r.result;};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Course read aborted'));});}finally{db.close();}
}
export async function readLocalCourse(indexedDB,cid){const r=await queryCourses(indexedDB,s=>s.get(cid));if(!r||r.manifest?.id!==cid)throw Error('Private course not found');return validateLocal(r);}
export async function updateLocalRecord(indexedDB,prior,next){
  if(next.manifest.id!==prior.manifest.id)throw Error('Course identity changed');validateLocal(next);
  const db=await openMediaDB(indexedDB);try{await new Promise((resolve,reject)=>{const tx=db.transaction('courses','readwrite'),store=tx.objectStore('courses'),req=store.get(prior.manifest.id);let stale=false;
    req.onsuccess=()=>{if(JSON.stringify(req.result)!==JSON.stringify(prior)){stale=true;tx.abort();return;}store.put(next,prior.manifest.id);};
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(stale?Error('Course changed; reopen before editing'):tx.error??Error('Review save aborted'));
  });}finally{db.close();}
}
export async function saveQuestionReview(indexedDB,prior,drafts){const next=structuredClone(prior);next.questions=buildPrivateQuestions(next.manifest,next.sources,drafts);const old=new Map(prior.questions.map(q=>[q.id,q]));const changed=next.questions.filter(q=>JSON.stringify(q)!==JSON.stringify(old.get(q.id)));const ids=new Set(changed.flatMap(q=>[q.sourceId,...q.lessonEvidence.map(e=>e.sourceId),...(q.officialSolution.status==='verified'?[q.officialSolution.sourceId]:[])]));if(ids.size){const db=await openMediaDB(indexedDB);try{await new Promise((resolve,reject)=>{const tx=db.transaction('files','readonly');let missing=false;for(const sid of ids){const r=tx.objectStore('files').get([prior.manifest.id,sid]);r.onsuccess=()=>{if(!r.result?.file)missing=true;};}tx.oncomplete=()=>missing?reject(Error('Reconnect the original evidence files before changing a review')):resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Read aborted'));});}finally{db.close();}}return updateLocalRecord(indexedDB,prior,next);}
export function addLocalReference(prior,{id,title,url,origin,lessonId}){
  const next=structuredClone(prior),lesson=next.manifest.lessons.find(l=>l.id===lessonId),link=safeSourceUrl(url);
  if(!lesson||!/^link-[a-zA-Z0-9-]+$/.test(id)||next.sources.some(s=>s.id===id)||!nonempty(title)||!nonempty(origin)||!link)throw Error('Reference needs title, valid URL, provenance and an existing lesson');
  next.sources.push({id,kind:'link',title:title.trim(),localRole:'link',localLink:link,localOrigin:origin.trim(),reviewStatus:'pending',publicationStatus:'prohibited',url:null,rightsEvidence:null});lesson.sourceIds.push(id);return validateLocal(next);
}
export function renderLocalReferenceEditor(root,view,record,env=window){
  if(view.lesson||view.assessment||view.practice||!record.manifest.lessons.length)return;
  const panel=root.ownerDocument.createElement('section');panel.className='card';panel.dataset.referenceEditor='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const el=root.ownerDocument.createElement(tag);el.textContent=text;parent.append(el);return el;};
  add('h2','افزودن پیوند به دورهٔ موجود');add('p','پیوند و منشأ را خودتان معرفی کنید. هیچ درخواست خارجی یا تأیید علمی خودکار انجام نمی‌شود.');
  const form=add('form',''),input=(label,type='text')=>{const wrap=add('label',label+' ',form);wrap.style.display='block';const el=add('input','',wrap);el.type=type;el.required=true;el.setAttribute('aria-label',label);return el;};
  const title=input('عنوان پیوند جدید'),url=input('نشانی پیوند جدید','url'),origin=input('منشأ پیوند جدید'),pick=add('select','',add('label','درس پیوند جدید ',form));pick.setAttribute('aria-label','درس پیوند جدید');for(const l of record.manifest.lessons){const o=add('option',l.title.fa,pick);o.value=l.id;}
  const submit=add('button','ثبت پیوند در دوره',form),status=add('p','',form);submit.type='submit';status.setAttribute('role','status');
  form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{const next=addLocalReference(record,{id:'link-'+crypto.randomUUID(),title:title.value,url:url.value,origin:origin.value,lessonId:pick.value});await updateLocalRecord(env.indexedDB,record,next);env.location.reload();}catch(e){status.textContent='پیوند ثبت نشد؛ نسخه قبلی محفوظ است. '+e.message;submit.disabled=false;}});
}
export function renderLocalQuestionReview(root,view,record,env=window){
  if(view.lesson||view.assessment||view.practice||!record.manifest.assessments.length)return;
  const doc=root.ownerDocument,section=doc.createElement('section');section.className='card';section.dataset.questionReview='';root.querySelector('main').append(section);
  const details=doc.createElement('details'),summary=doc.createElement('summary');summary.textContent='بازبینی بانک سؤال خصوصی';details.append(summary);section.append(details);
  const host=doc.createElement('div');details.append(host);
  const getSources=()=>record.sources.map(s=>({id:s.id,name:s.localFilename,role:s.localRole,solutionId:record.manifest.assessments.find(a=>a.sourceId===s.id)?.solutionSourceId??''}));
  const getFile=async sid=>{const db=await openMediaDB(env.indexedDB);try{return await new Promise((resolve,reject)=>{const tx=db.transaction('files','readonly'),req=tx.objectStore('files').get([record.manifest.id,sid]);req.onsuccess=()=>resolve(req.result?.file);req.onerror=()=>reject(req.error);});}finally{db.close();}};
  const editor=renderPrivateQuestionEditor(host,getSources,draftsFromRecord(record),getFile),save=doc.createElement('button'),status=doc.createElement('p');save.type='button';save.textContent='ذخیره بازبینی بانک';status.setAttribute('role','status');details.append(save,status);
  save.addEventListener('click',async()=>{save.disabled=true;try{await saveQuestionReview(env.indexedDB,record,editor.read());env.location.reload();}catch(e){status.textContent='ذخیره نشد؛ نسخه قبلی محفوظ است. '+e.message;save.disabled=false;}});
}
export async function listLocalCourses(indexedDB){return (await queryCourses(indexedDB,s=>s.getAll())).map(validateLocal).map(r=>r.manifest);}
export function intakeCourse(){return {manifest:{schemaVersion:1,id:'local-intake',title:{fa:'ورود دوره محلی',en:'Local course intake'},status:'draft',syllabus:[],languages:['fa','en'],sourceRegistry:'sources/registry.json',lessons:[],assessments:[]},sources:[],questions:[]};}
export function renderCourseIntake(root,view,env=window,catalog={}){
  if(view.lesson||view.assessment||view.practice)return;
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.courseIntake='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;};
  add('h2','دورهٔ خصوصی از فایل‌های فعلی');
  if(catalog.mlReview){const a=add('a','یادگیری ماشین — بانک مهاجرت‌یافته برای بازبینی');a.href='?course=machine-learning';a.style.display='block';}
  const list=add('div','');const courseHref=cid=>'?course='+encodeURIComponent(cid)+'&local=1';
  listLocalCourses(env.indexedDB).then(manifests=>{for(const m of manifests){const a=add('a',m.title.fa,list);a.href=courseHref(m.id);a.style.display='block';}}).catch(()=>add('p','خواندن دوره‌های محلی ممکن نیست.',list));
  if(view.courseId!=='local-intake'){const a=add('a','ایجاد دوره محلی جدید');a.href='?intake=1';return;}
  add('p','فایل‌ها با نام و محتوای اصلی در مرورگر ذخیره می‌شوند. ترتیب نام‌ها پیشنهادی است؛ نقش نامشخص را انتخاب کنید. نگاشت زمان-صفحه اختیاری و فقط بر اساس اعلام شماست. هیچ منبعی منتشر نمی‌شود.');
  const form=add('form',''),labelInput=(label,parent,type='text')=>{const el=add('input','',parent);el.type=type;el.setAttribute('aria-label',label);return el;};
  const title=labelInput('عنوان دوره جدید',form);title.required=true;
  const files=labelInput('فایل‌های دوره جدید',form,'file');files.multiple=true;files.accept='.pdf,audio/*,video/mp4,video/webm,.mp4,.mp3,.m4a,.wav,.ogg,.flac,.webm';
  const table=add('div','',form),questionHost=add('div','',form),linkHost=add('fieldset','',form),status=add('p','',form);status.dataset.intakeStatus='';status.setAttribute('role','status');
  const submit=add('button','ثبت و بازکردن دوره',form);submit.type='submit';submit.disabled=true;
  let rows=[],questionEditor=null,links=[];
  add('legend','پیوند منابع تکمیلی (اختیاری)',linkHost);add('p','نشانی و منشأ واقعی را خودتان وارد کنید؛ پیوند خصوصی است و مستقلاً بررسی نمی‌شود.',linkHost);
  const linkRows=add('div','',linkHost),linkPlus=add('button','افزودن پیوند منبع',linkHost);linkPlus.type='button';
  const updateSubmit=()=>{submit.disabled=!rows.length&&!links.length;};
  linkPlus.addEventListener('click',()=>{const row=add('div','',linkRows),name=labelInput('عنوان منبع پیوندی',add('label','عنوان ',row)),url=labelInput('نشانی منبع پیوندی',add('label','نشانی ',row),'url'),origin=labelInput('منشأ یا شاهد پیوند',add('label','منشأ ',row)),lesson=labelInput('درس منبع پیوندی',add('label','درس ',row)),remove=add('button','حذف پیوند از پیش‌نویس',row);lesson.value='درس ۱';remove.type='button';const link={id:'link-'+crypto.randomUUID(),name,url,origin,lesson};links.push(link);remove.addEventListener('click',()=>{links=links.filter(x=>x!==link);row.remove();updateSubmit();});updateSubmit();});
  const option=(select,value,text)=>{const o=add('option',text,select);o.value=value;};
  const number=(label,parent,value)=>{const el=labelInput(label,parent,'number');el.step='any';if(value!==undefined)el.value=String(value);return el;};
  files.addEventListener('change',()=>{
    table.replaceChildren();rows=[];status.textContent='';
    const selected=[...(files.files??[])].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    for(const [i,file] of selected.entries()){
      const card=add('article','',table);card.dataset.intakeFile=file.name;add('h3',file.name,card);const suggestion=fileRole(file),id='source-'+(i+1);
      const role=add('select','',card);role.setAttribute('aria-label','نوع منبع '+file.name);option(role,'','انتخاب نقش');
      for(const [v,t] of suggestion.type==='audio'?[['audio','صوت']]:suggestion.type==='video'?[['video','ویدیو']]:suggestion.type==='pdf'?[['slide','اسلاید'],['notes-a','جزوه A'],['notes-b','جزوه B'],['exam','آزمون'],['exercise','تمرین'],['solution','پاسخنامه']]:[])option(role,v,t);
      role.value=suggestion.role;
      const lesson=labelInput('درس '+file.name,card);lesson.value='درس ۱';lesson.required=true;
      const order=number('ترتیب '+file.name,card,i+1);order.min='1';order.step='1';order.required=true;
      const row={id,file,card,role,lesson,order,type:suggestion.type,intervals:[]};rows.push(row);
      if(suggestion.type==='pdf'){row.details=add('div','',card);row.solution=add('select','',row.details);row.solution.setAttribute('aria-label','پاسخنامه مرتبط '+file.name);row.institution=labelInput('دانشگاه '+file.name,row.details);row.year=labelInput('سال '+file.name,row.details);row.term=labelInput('ترم '+file.name,row.details);}
      if(suggestion.type==='unsupported')add('p','نوع فایل پشتیبانی نمی‌شود.',card);
    }
    for(const row of rows.filter(r=>r.type==='audio')){
      const field=add('fieldset','',row.card);add('legend','نگاشت اختیاری صوت به صفحه',field);
      const pick=(label)=>{const el=add('select','',field);el.setAttribute('aria-label',label+' '+row.file.name);option(el,'','بدون نگاشت');for(const r of rows.filter(x=>x.type==='pdf'))option(el,r.id,r.file.name);return el;};
      row.primary=pick('سند اسلاید');row.noteA=pick('سند جزوه A');row.noteB=pick('سند جزوه B');
      const intervals=add('div','',field),plus=add('button','افزودن بازه',field);plus.type='button';
      plus.addEventListener('click',()=>{const item=add('div','',intervals);item.dataset.mappingInterval='';const start=number('شروع ثانیه',item,0),end=number('پایان ثانیه',item),page=number('صفحه اسلاید',item),pageA=number('صفحه جزوه A',item),pageB=number('صفحه جزوه B',item),remove=add('button','حذف بازه',item);remove.type='button';const record={start,end,page,pageA,pageB};row.intervals.push(record);remove.addEventListener('click',()=>{row.intervals=row.intervals.filter(x=>x!==record);item.remove();});});
    }
    const updateSources=()=>{
      for(const row of rows.filter(r=>r.type==='pdf')){const isAssessment=['exam','exercise'].includes(row.role.value),old=row.solution.value;row.details.hidden=!isAssessment;row.solution.replaceChildren();option(row.solution,'','پاسخنامه معرفی نشده');for(const r of rows.filter(r=>r.role.value==='solution'))option(row.solution,r.id,r.file.name);if([...row.solution.options].some(o=>o.value===old))row.solution.value=old;}
      questionEditor?.refresh();
    };
    questionHost.replaceChildren();
    questionEditor=renderPrivateQuestionEditor(questionHost,()=>rows.map(r=>({id:r.id,name:r.file.name,role:r.role.value,lesson:r.lesson.value,solutionId:r.solution?.value??''})),[],sid=>rows.find(r=>r.id===sid)?.file);
    for(const r of rows){r.role.addEventListener('change',updateSources);r.lesson.addEventListener('change',updateSources);r.solution?.addEventListener('change',()=>questionEditor.refresh());}
    updateSources();updateSubmit();
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();submit.disabled=true;status.textContent='در حال اعتبارسنجی فایل و نگاشت…';
    try{
      const items=[],fileMap=new Map(),num=el=>el.value===''?null:Number(el.value);
      for(const r of rows){
        if(!r.role.value||r.type==='unsupported')throw Error('نقش فایل نامشخص یا نامعتبر است.');
        const item={id:r.id,name:r.file.name,role:r.role.value,lesson:r.lesson.value.trim(),order:Number(r.order.value)};
        if(r.type==='pdf'){await assertPdf(r.file);item.pageCount=await inspectPdfPages(r.file);if(['exam','exercise'].includes(item.role)){item.solutionId=r.solution.value;item.institution=r.institution.value;item.year=r.year.value;item.term=r.term.value;}}
        else if(r.type==='video'){item.duration=await inspectVideo(r.file,env);}
        else{item.duration=await inspectAudioDuration(r.file,env);item.primary=r.primary.value;item.noteA=r.noteA.value;item.noteB=r.noteB.value;item.intervals=r.intervals.map(t=>({start:num(t.start),end:num(t.end),page:num(t.page),pageA:num(t.pageA),pageB:num(t.pageB)}));}
        items.push(item);fileMap.set(r.id,r.file);
      }
      let nextOrder=Math.max(0,...items.map(x=>x.order));for(const l of links)items.push({id:l.id,name:l.name.value.trim(),role:'link',lesson:l.lesson.value.trim(),order:++nextOrder,link:l.url.value.trim(),origin:l.origin.value.trim()});
      const cid='local-'+crypto.randomUUID(),record=buildLocalDraft(cid,title.value.trim(),items,questionEditor?.read()??[]);await saveLocalCourse(env.indexedDB,record,fileMap);status.textContent='دوره ثبت شد.';env.location.href=courseHref(cid);
    }catch(error){status.textContent='ثبت نشد؛ هیچ دوره ناقصی ساخته نشد. '+error.message;submit.disabled=false;}
  });
}
