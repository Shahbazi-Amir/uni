// A02: display only approved bilingual records; no HTML interpretation.
import {pdfAccess,assertPdf} from '../media/pdf-panel.mjs';
import {choiceTypes,optionText,validOptionKey,figureAssetPath,validFigureRef} from './question-bank.mjs';
const nonblank=v=>typeof v==='string'&&v.trim().length>0;
const panelApproved=s=>s?.reviewStatus==='verified'&&s.publicationStatus==='approved'&&nonblank(s.rightsEvidence);
const source=(course,id)=>course.sources.find(s=>s.id===id);
export function bilingualQuestions(course,records){return records.filter(q=>q.publicationStatus==='approved'&&panelApproved(source(course,q.sourceId))&&q.translation.reviewStatus==='verified'&&nonblank(q.translation.text)&&nonblank(q.original.text));}
export function answerText(course,q,lang){
  const s=q.officialSolution;
  if(s.status!=='verified'||!panelApproved(source(course,s.sourceId)))return null;
  const value=lang==='fa'?s.translation:s.text;
  return nonblank(value)?value:null;
}
export function officialOptionKey(course,q,lang){
  const sol=q.officialSolution,key=sol.optionIndices?.[lang];
  if(!bilingualQuestions(course,[q]).length||sol.status!=='verified'||!panelApproved(source(course,sol.sourceId))||!validOptionKey(q,lang,key))return null;
  return [...key];
}
export function gradeSelection(key,selection){
  if(!Array.isArray(key)||!key.length||!Array.isArray(selection)||!selection.length)return null;
  const chosen=new Set(selection);return chosen.size===selection.length&&chosen.size===key.length&&key.every(i=>chosen.has(i));
}
export function figureAccess(course,q,ref,base,solution=false){
  if(!bilingualQuestions(course,[q]).length)return null;
  const parentId=solution?q.officialSolution.sourceId:q.sourceId;
  if(solution&&q.officialSolution.status!=='verified')return null;
  if(!panelApproved(source(course,parentId))||!validFigureRef(ref,course.sources,parentId))return null;
  const s=source(course,ref.sourceId);
  if(!panelApproved(s)||!figureAssetPath(s.assetPath))return null;
  // Conflicting registry claims cannot grant access to the same asset.
  if(course.sources.some(x=>x.assetPath===s.assetPath&&(!panelApproved(x)||x.kind!=='figure'||x.parentSourceId!==parentId)))return null;
  try{
    const root=new URL(base),url=new URL(s.assetPath,root);
    if(!['http:','https:'].includes(root.protocol)||root.username||root.password||root.search||root.hash||!root.pathname.endsWith('/')||url.origin!==root.origin||!url.href.startsWith(root.href))return null;
    return url.href;
  }catch{return null;}
}
export function assessmentDocuments(course,assessment,records){
  const original=source(course,assessment.sourceId);
  const candidates=new Set(records.filter(q=>q.officialSolution.status==='verified').map(q=>q.officialSolution.sourceId));
  if(assessment.solutionSourceId)candidates.add(assessment.solutionSourceId);
  const solutions=[...candidates].map(id=>source(course,id)).filter(s=>s?.reviewStatus==='verified'&&['solution','solutions','answer-key','answer_key','official-solution'].includes(s.kind));
  return {original:original?.reviewStatus==='rejected'?[]:original?[original]:[],solution:solutions};
}
export function renderAssessment(root,view,course,bank,base,env=window,activity=null){
  const group=view.assessment,lesson=view.lesson;
  if(!group&&!lesson)return {dispose(){}};
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.assessmentPanel='';panel.style.marginTop='12px';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const e=doc.createElement(tag);e.textContent=text;parent.append(e);return e;};
  const all=group?bank.forAssessment(group.id):bank.forLesson(lesson.id),cards=bilingualQuestions(course,all);
  const header=add('header','');add('h2',group?(source(course,group.sourceId)?.title||group.id):'سؤال‌های مرتبط',header);
  const count=add('p','تعداد سؤال‌های ثبت‌شده: '+all.length+' · کارت دوزبانهٔ قابل نمایش: '+cards.length,header);count.dataset.questionCount='';
  const modes=add('div','',header);modes.className='assessment-modes';
  const body=add('div','');let token=0,controller=null,objectUrl=null,disposed=false,mode=null;
  const files=new Map(),buttons=new Map(),documents=group?assessmentDocuments(course,group,all):{};
  const clear=()=>{token++;controller?.abort();controller=null;body.replaceChildren();if(objectUrl){env.URL.revokeObjectURL(objectUrl);objectUrl=null;}};
  const available=key=>key==='bilingual'?cards.length>0:files.has(key)||(documents[key]??[]).some(s=>['asset','link'].includes(pdfAccess(s,base).mode));
  const updateButtons=()=>{for(const [key,b] of buttons){b.disabled=!available(key);b.setAttribute('aria-pressed',String(mode===key));}};
  const provenance=q=>{const s=source(course,q.sourceId);return [s?.title,s?.institution,s?.year,s?.term,q.locator.question!=null?'Q '+q.locator.question:null,q.locator.page!=null?'p '+q.locator.page:null,q.points!=null?q.points+' pts':null].filter(v=>v!=null&&v!=='').join(' · ');};
  const addFormula=(value,parent)=>{if(nonblank(value)){const formula=add('div',value,parent);formula.className='assessment-formula';formula.dir='ltr';formula.setAttribute('aria-label','Formula');}};
  const addFigures=(q,refs,lang,parent,isSolution=false)=>{
    for(const ref of refs){
      const url=figureAccess(course,q,ref,base,isSolution);
      const unavailable=lang==='fa'?'شکل در نسخهٔ تأییدشده موجود نیست؛ سند مرجع را ببینید.':'Figure unavailable; see the original document.';
      if(!url){add('p',unavailable,parent);continue;}
      const frame=add('figure','',parent);frame.className='assessment-figure';
      const img=add('img','',frame);const caption=ref.caption?.[lang];
      img.alt=caption||(lang==='fa'?'شکل مرجع':'Source figure');img.referrerPolicy='no-referrer';
      img.addEventListener('error',()=>{img.remove();add('p',unavailable,frame);},{once:true});
      if(nonblank(caption))add('figcaption',caption,frame);
      const s=source(course,ref.sourceId);add('small',[s.title,ref.locator.page!=null?'p '+ref.locator.page:null,ref.locator.question!=null?'Q '+ref.locator.question:null].filter(Boolean).join(' · '),frame);
      img.src=url;
    }
  };
  const renderCards=()=>{
    if(!cards.length)add('p','کارت دوزبانهٔ تأییدشده موجود نیست.',body);
    for(const q of cards){
      const card=add('article','',body);card.className='assessment-question';card.dataset.question=q.id;
      add('h3',provenance(q),card);
      const row=add('div','',card);row.className='assessment-pair';
      for(const [lang,content] of [['fa',q.translation],['en',q.original]]){
        const box=add('section','',row);box.lang=lang;box.dir=lang==='fa'?'rtl':'ltr';box.className='assessment-language '+lang;
        const text=add('p',content.text,box);text.style.whiteSpace='pre-wrap';
        addFormula(content.formula,box);
        addFigures(q,q.original.figures,lang,box);
        const labels=content.options.map(optionText),key=officialOptionKey(course,q,lang),selected=new Set(),opts=[];
        let savedText='',readOk=true;
        const status=add('small','',box);status.setAttribute('role','status');status.dataset.answerStorage='';
        try{if(activity){const saved=activity.getAnswer(q.id,lang);saved.selection.forEach(i=>selected.add(i));savedText=saved.text;}else status.textContent=lang==='fa'?'پاسخ فقط در این نما می‌ماند.':'Response is temporary.';}catch{readOk=false;status.textContent=lang==='fa'?'خواندن پاسخ ذخیره‌شده ناموفق بود؛ دادهٔ قبلی محفوظ است.':'Saved response unreadable; original retained.';}
        const persist=()=>{if(!activity||!readOk)return;try{activity.saveAnswer(q.id,lang,{selection:[...selected],text:savedText});status.textContent=lang==='fa'?'ذخیره شد.':'Saved.';}catch{status.textContent=lang==='fa'?'ذخیره نشد؛ پاسخ را نگه دارید.':'Not saved; retain your response.';}};
        if(labels.length){
          if(choiceTypes.includes(q.type)&&labels.every(v=>v!==null)){
            const list=add('div','',box);list.className='assessment-options';list.setAttribute('role','group');list.setAttribute('aria-label',lang==='fa'?'گزینه‌ها':'Options');
            labels.forEach((v,i)=>{const b=add('button',v,list);b.type='button';b.className='assessment-option';b.setAttribute('aria-pressed',String(selected.has(i)));opts.push(b);b.addEventListener('click',()=>{const had=selected.has(i);if(q.type!=='multi')selected.clear();if(had)selected.delete(i);else selected.add(i);persist();refresh();});});
          }else{const list=add('ul','',box);for(const v of labels)if(v!==null)add('li',v,list);}
        }else if(q.type==='descriptive'){
          const entry=add('textarea','',box);entry.className='assessment-entry';entry.setAttribute('aria-label',lang==='fa'?'پاسخ شخصی':'Your answer');entry.placeholder=lang==='fa'?'پاسخ خود را بنویسید (بدون نمره‌دهی خودکار)':'Write your answer (not automatically graded)';entry.value=savedText;entry.addEventListener('input',()=>{savedText=entry.value;persist();});
        }
        const answer=answerText(course,q,lang),toggle=add('button',lang==='fa'?'جواب':'Solution',box);toggle.type='button';toggle.setAttribute('aria-expanded','false');const sol=q.officialSolution,solutionApproved=sol.status==='verified'&&panelApproved(source(course,sol.sourceId));
        const formula=solutionApproved?sol.formulas?.[lang]:null,figures=solutionApproved?(sol.figures??[]):[];
        toggle.disabled=answer===null&&key===null&&!nonblank(formula)&&!figures.length;
        const solution=add('div','',box);solution.hidden=true;solution.className='assessment-answer';let feedback=null;
        if(answer!==null||key!==null||nonblank(formula)||figures.length){add('strong',lang==='fa'?'پاسخ رسمی ثبت‌شده':'Official solution',solution);if(answer!==null)add('p',answer,solution).style.whiteSpace='pre-wrap';addFormula(formula,solution);if(key!==null){add('p',(lang==='fa'?'گزینه‌های درست: ':'Correct options: ')+key.map(i=>labels[i]).join(' · '),solution);feedback=add('p','',solution);feedback.dataset.grade='';feedback.setAttribute('role','status');}const ss=source(course,q.officialSolution.sourceId);add('small',[ss?.title,q.officialSolution.locator?.page].filter(x=>x!=null).join(' · '),solution);}
        if(opts.length&&key===null)add('small',lang==='fa'?'کلید گزینه‌ای تأییدشده موجود نیست؛ نمره‌دهی نمی‌شود.':'No verified option key; selections are not graded.',box);
        const refresh=()=>{
          const revealed=!solution.hidden&&key!==null;
          opts.forEach((b,i)=>{b.setAttribute('aria-pressed',String(selected.has(i)));b.classList.toggle('correct',revealed&&key.includes(i));b.classList.toggle('wrong',revealed&&selected.has(i)&&!key.includes(i));});
          if(feedback){const grade=revealed?gradeSelection(key,[...selected]):null;feedback.textContent=!revealed?'':grade===null?(lang==='fa'?'هنوز گزینه‌ای انتخاب نشده است.':'No option selected.'):grade?(lang==='fa'?'درست':'Correct'):(lang==='fa'?'نادرست':'Incorrect');}
        };
        const solutionFigures=add('div','',solution);
        toggle.addEventListener('click',()=>{solution.hidden=!solution.hidden;toggle.setAttribute('aria-expanded',String(!solution.hidden));solutionFigures.replaceChildren();if(!solution.hidden)addFigures(q,figures,lang,solutionFigures,true);refresh();});
      }
      const exp=q.educationalExplanation;if(exp.reviewStatus==='verified'&&nonblank(exp.text)){const details=add('details','',card);add('summary','توضیح آموزشی (غیررسمی)',details);add('p',exp.text,details).style.whiteSpace='pre-wrap';add('small',exp.origin,details);}
    }
  };
  const displayPdf=async(blob,generation)=>{await assertPdf(blob);if(disposed||generation!==token)return;objectUrl=env.URL.createObjectURL(blob.type==='application/pdf'?blob:new Blob([blob],{type:'application/pdf'}));const link=add('a','باز کردن PDF در پنجره جدا',body);link.href=objectUrl;link.target='_blank';link.rel='noopener noreferrer';const frame=add('iframe','',body);frame.title='نمایش PDF';frame.src=objectUrl;frame.style.cssText='width:100%;height:70vh';};
  const choose=async(key,selected)=>{
    clear();mode=key;updateButtons();const generation=token;
    if(key==='bilingual'){renderCards();return;}
    if(files.has(key)){add('p','فایل محلی معرفی‌شده؛ اصالت آن مستقلاً تأیید نشده است.',body);try{await displayPdf(files.get(key),generation);}catch{if(generation===token)add('p','فایل PDF نامعتبر است.',body);}return;}
    const candidates=(documents[key]??[]).filter(s=>['asset','link'].includes(pdfAccess(s,base).mode));
    const s=candidates.find(s=>s.id===selected)||candidates[0];if(!s){add('p','سند در دسترس نیست؛ فایل محلی را انتخاب کنید.',body);return;}
    if(candidates.length>1){const select=add('select','',body);select.setAttribute('aria-label','انتخاب پاسخ‌نامه');for(const item of candidates){const o=add('option',item.title||item.id,select);o.value=item.id;}select.value=s.id;select.addEventListener('change',()=>choose(key,select.value));}
    const access=pdfAccess(s,base);
    if(access.mode==='link'){const a=add('a','باز کردن منبع اصلی',body);a.href=access.url;a.target='_blank';a.rel='noopener noreferrer';return;}
    controller=new AbortController();try{const r=await env.fetch(access.url,{redirect:'error',signal:controller.signal});if(!r.ok)throw Error('HTTP');await displayPdf(await r.blob(),generation);}catch{if(generation===token&&!disposed)add('p','خواندن PDF ناموفق بود؛ فایل محلی را انتخاب کنید.',body);}
  };
  if(group){
    for(const [key,label] of [['original','اصل انگلیسی'],['solution','پاسخ‌نامهٔ اصلی'],['bilingual','نسخهٔ دوزبانه']]){const b=add('button',label,modes);b.type='button';b.dataset.mode=key;buttons.set(key,b);b.addEventListener('click',()=>choose(key));}
    for(const [key,label] of [['original','معرفی PDF صورت سؤال'],['solution','معرفی PDF پاسخ‌نامه']]){const wrap=add('label',label,header),input=add('input','',wrap);input.type='file';input.accept='.pdf,application/pdf';input.setAttribute('aria-label',label);const status=add('span','',wrap);let version=0;input.addEventListener('change',async()=>{const v=++version,f=input.files?.[0];files.delete(key);updateButtons();if(mode===key)clear();status.textContent='';if(!f)return;try{if(!/\.pdf$/i.test(f.name))throw Error('extension');await assertPdf(f);if(disposed||v!==version)return;files.set(key,f);status.textContent='فایل محلی آماده است.';updateButtons();choose(key);}catch{if(!disposed&&v===version){status.textContent='فایل PDF معتبر نیست.';updateButtons();}}});}
    updateButtons();const initial=['bilingual','original','solution'].find(available);if(initial)choose(initial);else add('p','محتوای قابل نمایش ثبت نشده است.',body);
  }else renderCards();
  return {dispose(){disposed=true;clear();files.clear();panel.remove();}};
}
