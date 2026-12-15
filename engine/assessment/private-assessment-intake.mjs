// Manual transcription and review, private only. No extraction service or generated answer.
import {readPdfPageText} from '../media/pdf-renderer.mjs';
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const pageOk=(s,p)=>Number.isSafeInteger(p)&&p>=1&&p<=s?.localPageCount;
const copy=v=>structuredClone(v);
const clean=v=>typeof v==='string'?v.trim():'';
function keys(value){
  if(!clean(value))return null;
  if(!/^\s*[1-9]\d*(?:\s*,\s*[1-9]\d*)*\s*$/.test(value))throw Error('Option keys must be explicit one-based indices separated by commas');
  return value.split(',').map(x=>Number(x.trim())-1);
}
export function buildPrivateQuestions(manifest,sources,drafts){
  const lookup=new Map(sources.map(s=>[s.id,s])),seen=new Set(),records=[];
  if(!Array.isArray(drafts))throw Error('Invalid question drafts');
  for(const a of manifest.assessments)a.questionIds=[];
  for(const d of drafts){
    const a=manifest.assessments.find(a=>a.sourceId===d.sourceId),s=lookup.get(d.sourceId);
    if(!a||!pageOk(s,d.page)||!nonempty(d.number)||!nonempty(d.en)||!['mcq','multi','tf','descriptive'].includes(d.type)||!nonempty(d.id)||seen.has(d.id))throw Error('Question needs an original assessment, valid page, number and text');
    seen.add(d.id);
    const opts=v=>clean(v)?v.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):[];
    const en=opts(d.enOptions),fa=opts(d.faOptions),original=d.originalReviewed===true,translated=d.translationReviewed===true;
    if(translated&&(!original||!nonempty(d.fa)||en.length!==fa.length))throw Error('Review original and complete translation including options first');
    if(d.type==='descriptive'?(en.length||fa.length):en.length<2||d.type==='tf'&&en.length!==2)throw Error('Options do not match question type');
    const lessonIds=[],lessonEvidence=[];
    for(const e of d.evidence??[]){
      const slide=lookup.get(e.sourceId),lesson=manifest.lessons.find(l=>l.sourceIds.includes(e.sourceId));
      if(!original||!lesson||slide?.kind!=='slide'||!pageOk(slide,e.page)||!nonempty(e.excerpt)||e.reviewed!==true||lessonIds.includes(lesson.id))throw Error('Lesson assignment requires a checked slide, valid page and quoted evidence');
      lessonIds.push(lesson.id);lessonEvidence.push({lessonId:lesson.id,sourceId:slide.id,locator:{page:e.page},excerpt:e.excerpt,reviewed:true});
    }
    let officialSolution={status:'not_verified',sourceId:a.solutionSourceId??null,locator:null};
    const so=d.solution??{},checked=so.reviewed===true;
    if(checked){
      const ss=lookup.get(a.solutionSourceId);
      if(!original||!ss||ss.kind!=='solution'||!pageOk(ss,so.page)||!nonempty(so.number)||!nonempty(so.en))throw Error('Official answer requires the linked answer PDF, page, number and quoted text');
      const enKey=keys(so.enKey),faKey=keys(so.faKey);
      if(faKey&&!translated)throw Error('Review Persian options before entering a Persian key');
      if(so.translationReviewed&&!nonempty(so.fa))throw Error('Reviewed answer translation is empty');
      if(d.type==='descriptive'&&(enKey||faKey))throw Error('Descriptive questions cannot have option keys');
      officialSolution={status:'verified',sourceId:ss.id,locator:{page:so.page,question:so.number},text:so.en,translation:so.translationReviewed?so.fa:null,...(enKey||faKey?{optionIndices:{...(enKey?{en:enKey}:{}),...(faKey?{fa:faKey}:{})}}:{})};
    }
    const q={id:d.id,sourceId:s.id,locator:{page:d.page,question:d.number},type:d.type,points:d.points??null,lessonIds,lessonEvidence,original:{language:'en',text:d.en,options:en,figures:[]},translation:{language:'fa',text:clean(d.fa)?d.fa:null,options:fa,reviewStatus:translated?'verified':'pending'},officialSolution,educationalExplanation:{text:null,origin:null,reviewStatus:'pending'},publicationStatus:'prohibited',localReview:{original,solution:checked,draft:copy(d)}};
    records.push(q);a.questionIds.push(q.id);
  }
  return records;
}
export function draftsFromRecord(record){return record.questions.map(q=>copy(q.localReview.draft));}
export function renderPrivateQuestionEditor(host,getSources,initial=[],getFile=null){
  const doc=host.ownerDocument,add=(tag,text,parent=host)=>{const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;};
  const heading=add('h3','ثبت و بازبینی دستی سؤال / زیرسؤال'),hint=add('p','متن و گزینه‌ها را از صفحه واقعی وارد کنید؛ شماره زیرسؤال را عیناً بنویسید (مثلاً 2(b)). فقط موارد مقابله‌شده را علامت بزنید. ترجمه جداست؛ کلید نامعلوم خالی بماند. این تأیید شخصی است و مجوز انتشار نیست.');
  const rows=add('div',''),plus=add('button','افزودن سؤال',host);plus.type='button';
  let editors=[],next=0;
  const field=(parent,label,tag='input',type='text',value='')=>{const wrap=add('label',label,parent),el=add(tag,'',wrap);if(tag==='input')el.type=type;el.setAttribute('aria-label',label);if(type==='checkbox')el.checked=value===true;else el.value=value??'';if(tag==='textarea')el.rows=3;return el;};
  const opt=(el,v,label)=>{const o=add('option',label,el);o.value=v;};
  const select=(el,items,value,blank)=>{el.replaceChildren();opt(el,'',blank);for(const s of items)opt(el,s.id,s.name);if([...el.options].some(o=>o.value===value))el.value=value;};
  const num=el=>el.value===''?null:Number(el.value);
  const number=(parent,label,value)=>{const el=field(parent,label,'input','number',value);el.step='any';return el;};
  const check=(parent,label,value)=>field(parent,label,'input','checkbox',value);
  const area=(parent,label,value)=>field(parent,label,'textarea','text',value);
  function readPage(parent,label,getSource,getPage){if(!getFile)return;const button=add('button',label,parent);button.type='button';const result=add('pre','',parent);result.style.whiteSpace='pre-wrap';result.dataset.sourcePageText='';button.addEventListener('click',async()=>{button.disabled=true;result.textContent='در حال خواندن صفحه…';const sid=getSource(),p=getPage();try{const file=await getFile(sid);if(!file)throw Error('Missing local source');const content=await readPdfPageText(file,p);result.textContent=content||'صفحه لایهٔ متن خواندنی ندارد؛ اصل PDF را دستی بررسی کنید.';}catch{result.textContent='خواندن صفحه ممکن نیست؛ شماره صفحه و فایل را بررسی کنید.';}finally{button.disabled=false;}});}

  function append(d={}){
    const id=d.id??'q-'+crypto.randomUUID(),card=add('fieldset','',rows);card.dataset.privateQuestion=id;add('legend','سؤال '+(++next),card);
    const source=field(card,'سند صورت سؤال','select'),page=number(card,'صفحه صورت سؤال',d.page),numberField=field(card,'شماره سؤال یا زیرسؤال','input','text',d.number),type=field(card,'نوع سؤال واردشده','select'),points=number(card,'بارم (اختیاری)',d.points);
    for(const [v,t] of [['descriptive','تشریحی'],['mcq','تک‌گزینه‌ای'],['multi','چندگزینه‌ای'],['tf','درست/غلط']])opt(type,v,t);type.value=d.type??'descriptive';
    readPage(card,'خواندن متن صفحه صورت سؤال',()=>source.value,()=>num(page));
    const en=area(card,'متن اصلی انگلیسی',d.en),enOptions=area(card,'گزینه‌های اصلی، هر گزینه یک خط',d.enOptions),original=check(card,'صورت و گزینه‌ها با PDF مقابله شدند',d.originalReviewed);
    const fa=area(card,'ترجمه فارسی',d.fa),faOptions=area(card,'گزینه‌های فارسی، هر گزینه یک خط',d.faOptions),translated=check(card,'ترجمه و گزینه‌های فارسی بازبینی شدند',d.translationReviewed);
    const eHost=add('div','',card),ePlus=add('button','افزودن شاهد درس',card);ePlus.type='button';let evidences=[];
    function evidence(e={}){
      const box=add('fieldset','',eHost);add('legend','شاهد اسلاید درس',box);const slide=field(box,'اسلاید شاهد','select'),p=number(box,'صفحه اسلاید شاهد',e.page),excerpt=area(box,'عبارت شاهد از اسلاید',e.excerpt),reviewed=check(box,'ارتباط سؤال با اسلاید مقابله شد',e.reviewed),remove=add('button','حذف این شاهد از پیش‌نویس',box);remove.type='button';
      readPage(box,'خواندن متن صفحه شاهد',()=>slide.value,()=>num(p));for(const el of [slide,p,excerpt]){el.addEventListener('input',()=>{reviewed.checked=false;});el.addEventListener('change',()=>{reviewed.checked=false;});}
      select(slide,getSources().filter(s=>s.role==='slide'),e.sourceId,'انتخاب اسلاید');const r={slide,p,excerpt,reviewed};evidences.push(r);remove.addEventListener('click',()=>{evidences=evidences.filter(x=>x!==r);box.remove();});
    }
    for(const e of d.evidence??[])evidence(e);ePlus.addEventListener('click',()=>evidence());
    const solutionBox=add('fieldset','',card);add('legend','پاسخنامه مرتبط (اختیاری)',solutionBox);const link=add('p','',solutionBox),so=d.solution??{};
    const sp=number(solutionBox,'صفحه پاسخنامه',so.page),sn=field(solutionBox,'شماره سؤال در پاسخنامه','input','text',so.number),se=area(solutionBox,'متن یا عبارت اصلی پاسخنامه',so.en),sf=area(solutionBox,'ترجمه پاسخنامه',so.fa),ek=field(solutionBox,'شماره گزینه درست انگلیسی (۱ به بالا)','input','text',so.enKey),fk=field(solutionBox,'شماره گزینه درست فارسی (۱ به بالا)','input','text',so.faKey),sr=check(solutionBox,'پاسخ و کلید واردشده با پاسخنامه مقابله شدند',so.reviewed),st=check(solutionBox,'ترجمه پاسخنامه بازبینی شد',so.translationReviewed);
    const updateLink=()=>{const x=getSources().find(s=>s.id===source.value),answer=getSources().find(s=>s.id===x?.solutionId);if(lastAnswerId!==undefined&&lastAnswerId!==(answer?.id??'')){sr.checked=st.checked=false;}lastAnswerId=answer?.id??'';link.textContent=answer?'پاسخنامه پیوندخورده: '+answer.name:'پاسخنامه پیوندخورده موجود نیست؛ پاسخ تأیید نشود.';};
    readPage(solutionBox,'خواندن متن صفحه پاسخنامه',()=>getSources().find(s=>s.id===source.value)?.solutionId,()=>num(sp));
    let lastAnswerId;source.addEventListener('change',()=>{original.checked=translated.checked=sr.checked=st.checked=false;for(const e of evidences)e.reviewed.checked=false;updateLink();});
    for(const el of [page,numberField,type,en,enOptions])el.addEventListener('input',()=>{original.checked=translated.checked=sr.checked=false;for(const e of evidences)e.reviewed.checked=false;});
    for(const el of [fa,faOptions])el.addEventListener('input',()=>{translated.checked=false;sr.checked=false;});
    for(const el of [sp,sn,se,ek,fk])el.addEventListener('input',()=>{sr.checked=false;});
    sf.addEventListener('input',()=>{st.checked=false;});
    const editor={refresh(first=false){const sources=getSources();select(source,sources.filter(s=>['exam','exercise'].includes(s.role)),first?d.sourceId:source.value,'انتخاب سند');for(const r of evidences)select(r.slide,sources.filter(s=>s.role==='slide'),r.slide.value,'انتخاب اسلاید');updateLink();},read(){return {id,sourceId:source.value,page:num(page),number:numberField.value,type:type.value,points:num(points),en:en.value,enOptions:enOptions.value,fa:fa.value,faOptions:faOptions.value,originalReviewed:original.checked,translationReviewed:translated.checked,evidence:evidences.map(r=>({sourceId:r.slide.value,page:num(r.p),excerpt:r.excerpt.value,reviewed:r.reviewed.checked})),solution:{page:num(sp),number:sn.value,en:se.value,fa:sf.value,enKey:ek.value,faKey:fk.value,reviewed:sr.checked,translationReviewed:st.checked}};}};
    editors.push(editor);editor.refresh(true);
    // Existing questions are not deleted by the review form.
    if(!d.id){const remove=add('button','حذف سؤال از پیش‌نویس',card);remove.type='button';remove.addEventListener('click',()=>{editors=editors.filter(x=>x!==editor);card.remove();});}
  }
  for(const d of initial)append(d);plus.addEventListener('click',()=>append());
  const refresh=()=>{const available=getSources().some(s=>['exam','exercise'].includes(s.role));heading.hidden=hint.hidden=plus.hidden=!available;for(const e of editors)e.refresh();};
  refresh();return {read:()=>editors.map(e=>e.read()),refresh};
}
