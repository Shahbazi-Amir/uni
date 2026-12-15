// A02: display only approved bilingual records; no HTML interpretation.
import {pdfAccess,assertPdf} from '../media/pdf-panel.mjs';
import {choiceTypes,optionText,validOptionKey,figureAssetPath,validFigureRef,localStudySource,localStudyQuestion,localStudySolution} from './question-bank.mjs';
const nonblank=v=>typeof v==='string'&&v.trim().length>0;
const panelApproved=s=>s?.reviewStatus==='verified'&&s.publicationStatus==='approved'&&nonblank(s.rightsEvidence);
const source=(course,id)=>course.sources.find(s=>s.id===id);
export function bilingualQuestions(course,records){return records.filter(q=>(q.publicationStatus==='approved'&&panelApproved(source(course,q.sourceId))||localStudyQuestion(course,q))&&q.translation.reviewStatus==='verified'&&nonblank(q.translation.text)&&nonblank(q.original.text));}
export function answerText(course,q,lang){
  const s=q.officialSolution;
  if(s.status!=='verified'||!(panelApproved(source(course,s.sourceId))||localStudySolution(course,q)))return null;
  const value=lang==='fa'?s.translation:s.text;
  return nonblank(value)?value:null;
}
export function officialOptionKey(course,q,lang){
  const sol=q.officialSolution,key=sol.optionIndices?.[lang];
  if(!bilingualQuestions(course,[q]).length||sol.status!=='verified'||!(panelApproved(source(course,sol.sourceId))||localStudySolution(course,q))||!validOptionKey(q,lang,key))return null;
  return [...key];
}
export function gradeSelection(key,selection){
  if(!Array.isArray(key)||!key.length||!Array.isArray(selection)||!selection.length)return null;
  const chosen=new Set(selection);return chosen.size===selection.length&&chosen.size===key.length&&key.every(i=>chosen.has(i));
}
export function practiceQuestions(course,bank,lessonIds,{type='all',limit=null,order=course.manifest?.practice?.order??'bank',random=Math.random}={}){
  const selected=new Set(lessonIds);
  if(!['all','mcq','multi','tf','descriptive'].includes(type)||limit!==null&&(!Number.isSafeInteger(limit)||limit<1))throw Error('Invalid practice filter');
  const result=bilingualQuestions(course,bank.all().filter(q=>q.lessonIds.some(id=>selected.has(id))&&(type==='all'||q.type===type)));
  if(!['bank','shuffle'].includes(order))throw Error('Invalid practice order');
  if(order==='shuffle')for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return limit===null?result:result.slice(0,limit);
}
export function scoreSummary(course,records,lang,read){
  const result={total:0,answered:0,keyed:0,correct:0,incorrect:0,unansweredKeyed:0,ungraded:0,unreadable:0,pointsEarned:0,pointsPossible:0,selfReviewed:0};
  for(const q of bilingualQuestions(course,records)){
    result.total++;let response;const key=officialOptionKey(course,q,lang),hasPoints=Number.isFinite(q.points)&&q.points>=0;
    if(key){result.keyed++;if(hasPoints)result.pointsPossible+=q.points;}else result.ungraded++;
    try{response=read(q.id,lang);if(!response)throw Error('Missing response');}catch{result.unreadable++;continue;}
    if(response.selection.length||response.text.trim())result.answered++;
    if(q.type==='descriptive'&&response.selfGrade)result.selfReviewed++;
    if(!key)continue;
    const grade=gradeSelection(key,response.selection);
    if(grade===null)result.unansweredKeyed++;else if(grade)result.correct++;else result.incorrect++;
    if(hasPoints&&grade===true)result.pointsEarned+=q.points;
  }
  return result;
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
  if(course.mlReview&&assessment.legacySolutionSourceId)candidates.add(assessment.legacySolutionSourceId);
  const solutions=[...candidates].map(id=>source(course,id)).filter(s=>(s?.reviewStatus==='verified'||localStudySource(course,s)||course.mlReview&&s?.reviewStatus==='pending')&&['solution','solutions','answer-key','answer_key','official-solution'].includes(s.kind));
  return {original:original?.reviewStatus==='rejected'?[]:original?[original]:[],solution:solutions};
}
export function renderAssessment(root,view,course,bank,base,env=window,activity=null,attemptStore=null,library=null,viewerFactory=null){
  const group=view.assessment,lesson=view.lesson,practice=view.practice===true;
  if(!group&&!lesson&&!practice)return {dispose(){}};
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.assessmentPanel='';panel.style.marginTop='12px';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const e=doc.createElement(tag);e.textContent=text;parent.append(e);return e;};
  let all=group?bank.forAssessment(group.id):lesson?bank.forLesson(lesson.id):[],cards=bilingualQuestions(course,all);
  const header=add('header','');add('h2',group?(source(course,group.sourceId)?.title||group.id):practice?'آزمون جامع تمرینی':'سؤال‌های مرتبط',header);
  const count=add('p','تعداد سؤال‌های ثبت‌شده: '+all.length+' · کارت دوزبانهٔ قابل نمایش: '+cards.length,header);count.dataset.questionCount='';
  const modes=add('div','',header);modes.className='assessment-modes';
  const body=add('div','');let token=0,controller=null,objectUrl=null,disposed=false,mode=null,viewer=null;
  const files=new Map(),buttons=new Map(),documents=group?assessmentDocuments(course,group,all):{};
  const responses=new Map();let lockSolutions=false,attemptId=null,submitted=false;const lockedToggles=[],lockedExplanations=[],failedWrites=new Set();
  const report=add('div','',header);report.dataset.scoreReport='';
  const summarize=()=>{report.replaceChildren();for(const lang of ['fa','en']){const r=scoreSummary(course,cards,lang,(id,l)=>responses.get(id+':'+l)?.());const p=add('p',(lang==='fa'?'فارسی':'English')+' · پاسخ / Answered: '+r.answered+'/'+r.total+' · درست / Correct: '+r.correct+'/'+r.keyed+' · امتیاز کلیددار / Keyed points: '+(r.unreadable?'— (incomplete)':r.pointsEarned+'/'+r.pointsPossible)+' · بی‌کلید / Ungraded: '+r.ungraded+' · خطای خواندن / Unreadable: '+r.unreadable+' · خودارزیابی / Self-reviewed: '+r.selfReviewed,report);p.dataset.scoreLang=lang;}};
  const scoreBtn=add('button','گزارش پاسخ‌ها و نمره',header);scoreBtn.type='button';scoreBtn.hidden=true;scoreBtn.addEventListener('click',()=>{if(practice&&attemptId&&!submitted){if(failedWrites.size){attemptStatus.textContent='ابتدا خطای ذخیره پاسخ را برطرف کنید.';return;}if(!doc.defaultView.confirm('آزمون ثبت نهایی شود؟ پاسخ‌ها پس از آن قابل تغییر نیستند.'))return;try{attemptStore.submit(attemptId);activate(attemptId);}catch{attemptStatus.textContent='ثبت نهایی ناموفق؛ داده قبلی محفوظ است.';}return;}lockSolutions=false;for(const toggle of lockedToggles)toggle.disabled=false;for(const e of lockedExplanations)e.hidden=false;summarize();});
  const clear=()=>{failedWrites.clear();lockedToggles.length=0;lockedExplanations.length=0;responses.clear();report.replaceChildren();scoreBtn.hidden=true;token++;controller?.abort();controller=null;viewer?.dispose();viewer=null;body.replaceChildren();if(objectUrl){env.URL.revokeObjectURL(objectUrl);objectUrl=null;}};
  const localDocument=s=>!!library&&(localStudySource(course,s)||course.mlReview&&s?.reviewStatus==='pending');
  const available=key=>key==='bilingual'?cards.length>0||course.mlReview&&all.length>0:files.has(key)||(documents[key]??[]).some(s=>localDocument(s)||['asset','link'].includes(pdfAccess(s,base).mode));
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
  let attemptStatus,history;
  const refreshHistory=()=>{if(!history||!attemptStore)return;history.replaceChildren();const blank=add('option','انتخاب نوبت ذخیره‌شده',history);blank.value='';for(const a of attemptStore.list()){const o=add('option',a.createdAt+' · '+a.count+' · '+(a.submittedAt?'ثبت نهایی':'در جریان'),history);o.value=a.id;}history.value=attemptId??'';};
  const activate=id=>{const opened=attemptStore.open(id);clear();attemptId=id;submitted=opened.attempt.submittedAt!==null;lockSolutions=opened.attempt.hideSolutions&&!submitted;all=cards=opened.records;count.textContent='سؤال‌های مجاز منتخب: '+cards.length;attemptStatus.textContent=submitted?'نوبت ثبت نهایی شده است.':'نوبت مستقل ذخیره می‌شود.';refreshHistory();renderCards();if(submitted)summarize();};
  const renderCards=()=>{
    scoreBtn.hidden=!cards.length;
    if(!cards.length)add('p','کارت دوزبانهٔ تأییدشده موجود نیست.',body);
    for(const q of cards){
      const card=add('article','',body);card.className='assessment-question';card.dataset.question=q.id;
      add('h3',provenance(q),card);if(localStudyQuestion(course,q))add('small','متن و ترجمه بازبینی‌شده توسط کاربر؛ خصوصی، نه تأیید مستقل دانشگاه یا مجوز انتشار.',card);
      const row=add('div','',card);row.className='assessment-pair';
      for(const [lang,content] of [['fa',q.translation],['en',q.original]]){
        const box=add('section','',row);box.lang=lang;box.dir=lang==='fa'?'rtl':'ltr';box.className='assessment-language '+lang;
        const text=add('p',content.text,box);text.style.whiteSpace='pre-wrap';
        addFormula(content.formula,box);
        addFigures(q,q.original.figures,lang,box);
        const labels=content.options.map(optionText),key=officialOptionKey(course,q,lang),selected=new Set(),opts=[];
        let savedText='',selfGrade,readOk=true,expectedResponse;
        const status=add('small','',box);status.setAttribute('role','status');status.dataset.answerStorage='';
        try{if(practice?attemptId:activity){const saved=practice?attemptStore.getAnswer(attemptId,q.id,lang):activity.getAnswer(q.id,lang);expectedResponse=saved;saved.selection.forEach(i=>selected.add(i));savedText=saved.text;selfGrade=saved.selfGrade;}else status.textContent=lang==='fa'?'پاسخ فقط در این نما می‌ماند.':'Response is temporary.';}catch{readOk=false;status.textContent=lang==='fa'?'خواندن پاسخ ذخیره‌شده ناموفق بود؛ دادهٔ قبلی محفوظ است.':'Saved response unreadable; original retained.';}
        const current=()=>({selection:[...selected],text:savedText,...(selfGrade===undefined?{}:{selfGrade})});
        responses.set(q.id+':'+lang,()=>{if(!readOk)throw Error('Unreadable');return current();});
        const persist=()=>{report.replaceChildren();const responseId=q.id+':'+lang;if(practice?!attemptId:!activity)return true;if(!readOk||submitted)return false;try{if(practice){attemptStore.saveAnswer(attemptId,q.id,lang,current(),expectedResponse);expectedResponse=current();}else activity.saveAnswer(q.id,lang,current());failedWrites.delete(responseId);status.textContent=lang==='fa'?'ذخیره شد.':'Saved.';return true;}catch{failedWrites.add(responseId);status.textContent=lang==='fa'?'ذخیره نشد؛ پاسخ را نگه دارید.':'Not saved; retain your response.';return false;}};
        if(labels.length){
          if(choiceTypes.includes(q.type)&&labels.every(v=>v!==null)){
            const list=add('div','',box);list.className='assessment-options';list.setAttribute('role','group');list.setAttribute('aria-label',lang==='fa'?'گزینه‌ها':'Options');
            labels.forEach((v,i)=>{const b=add('button',v,list);b.type='button';b.className='assessment-option';b.disabled=submitted;b.setAttribute('aria-pressed',String(selected.has(i)));opts.push(b);b.addEventListener('click',()=>{const had=selected.has(i);if(q.type!=='multi')selected.clear();if(had)selected.delete(i);else selected.add(i);persist();refresh();});});
          }else{const list=add('ul','',box);for(const v of labels)if(v!==null)add('li',v,list);}
        }else if(q.type==='descriptive'){
          const entry=add('textarea','',box);entry.className='assessment-entry';entry.setAttribute('aria-label',lang==='fa'?'پاسخ شخصی':'Your answer');entry.placeholder=lang==='fa'?'پاسخ خود را بنویسید (بدون نمره‌دهی خودکار)':'Write your answer (not automatically graded)';entry.value=savedText;entry.readOnly=submitted;
          const self=add('select','',box);self.setAttribute('aria-label',lang==='fa'?'خودارزیابی پاسخ':'Self-assessment');
          for(const [value,fa,en] of [['','ارزیابی نشده','Not reviewed'],['good','درست','Good'],['partial','ناقص','Partial'],['poor','نیازمند بازبینی','Needs review']]){const opt=add('option',lang==='fa'?fa:en,self);opt.value=value;}self.value=selfGrade??'';self.disabled=submitted||!savedText.trim()||!readOk;
          self.addEventListener('change',()=>{selfGrade=self.value||undefined;persist();});
          entry.addEventListener('input',()=>{savedText=entry.value;selfGrade=undefined;self.value='';self.disabled=submitted||!savedText.trim()||!readOk;persist();});
          if(practice&&!submitted){const reset=add('button',lang==='fa'?'پاک‌کردن این پاسخ':'Clear this response',box);reset.type='button';reset.addEventListener('click',()=>{if(!readOk||!doc.defaultView.confirm(lang==='fa'?'فقط این پاسخ پاک شود؟':'Clear only this response?'))return;const old=savedText,oldGrade=selfGrade;savedText='';selfGrade=undefined;if(persist()){entry.value='';self.value='';self.disabled=true;}else{savedText=old;selfGrade=oldGrade;}});}
        }
        if(practice&&!submitted&&opts.length){const reset=add('button',lang==='fa'?'پاک‌کردن این پاسخ':'Clear this response',box);reset.type='button';reset.addEventListener('click',()=>{if(!readOk||!doc.defaultView.confirm(lang==='fa'?'فقط این پاسخ پاک شود؟':'Clear only this response?'))return;const old=[...selected];selected.clear();if(!persist())old.forEach(i=>selected.add(i));refresh();});}
        const answer=answerText(course,q,lang),toggle=add('button',lang==='fa'?'جواب':'Solution',box);toggle.type='button';toggle.setAttribute('aria-expanded','false');const sol=q.officialSolution,solutionApproved=sol.status==='verified'&&(panelApproved(source(course,sol.sourceId))||localStudySolution(course,q));
        const formula=solutionApproved?sol.formulas?.[lang]:null,figures=solutionApproved?(sol.figures??[]):[];
        toggle.disabled=answer===null&&key===null&&!nonblank(formula)&&!figures.length;
        if(practice&&lockSolutions&&!toggle.disabled){lockedToggles.push(toggle);toggle.disabled=true;}
        const solution=add('div','',box);solution.hidden=true;solution.className='assessment-answer';let feedback=null;
        if(answer!==null||key!==null||nonblank(formula)||figures.length){add('strong',localStudySolution(course,q)?(lang==='fa'?'متن پاسخنامه، مقابله‌شده توسط کاربر':'Answer key, user-reviewed'):(lang==='fa'?'پاسخ رسمی ثبت‌شده':'Official solution'),solution);if(answer!==null)add('p',answer,solution).style.whiteSpace='pre-wrap';addFormula(formula,solution);if(key!==null){add('p',(lang==='fa'?'گزینه‌های درست: ':'Correct options: ')+key.map(i=>labels[i]).join(' · '),solution);feedback=add('p','',solution);feedback.dataset.grade='';feedback.setAttribute('role','status');}const ss=source(course,q.officialSolution.sourceId);add('small',[ss?.title,q.officialSolution.locator?.page].filter(x=>x!=null).join(' · '),solution);}
        if(opts.length&&key===null)add('small',lang==='fa'?'کلید گزینه‌ای تأییدشده موجود نیست؛ نمره‌دهی نمی‌شود.':'No verified option key; selections are not graded.',box);
        const refresh=()=>{
          const revealed=!solution.hidden&&key!==null;
          opts.forEach((b,i)=>{b.setAttribute('aria-pressed',String(selected.has(i)));b.classList.toggle('correct',revealed&&key.includes(i));b.classList.toggle('wrong',revealed&&selected.has(i)&&!key.includes(i));});
          if(feedback){const grade=revealed?gradeSelection(key,[...selected]):null;feedback.textContent=!revealed?'':grade===null?(lang==='fa'?'هنوز گزینه‌ای انتخاب نشده است.':'No option selected.'):grade?(lang==='fa'?'درست':'Correct'):(lang==='fa'?'نادرست':'Incorrect');}
        };
        const solutionFigures=add('div','',solution);
        toggle.addEventListener('click',()=>{solution.hidden=!solution.hidden;toggle.setAttribute('aria-expanded',String(!solution.hidden));solutionFigures.replaceChildren();if(!solution.hidden)addFigures(q,figures,lang,solutionFigures,true);refresh();});
      }
      const exp=q.educationalExplanation;if(exp.reviewStatus==='verified'&&nonblank(exp.text)){const details=add('details','',card);if(practice&&lockSolutions){details.hidden=true;lockedExplanations.push(details);}add('summary','توضیح آموزشی (غیررسمی)',details);add('p',exp.text,details).style.whiteSpace='pre-wrap';add('small',exp.origin,details);}
    }
  };
  const displayPdf=async(blob,generation)=>{await assertPdf(blob);if(disposed||generation!==token)return;objectUrl=env.URL.createObjectURL(blob.type==='application/pdf'?blob:new Blob([blob],{type:'application/pdf'}));const link=add('a','باز کردن PDF در پنجره جدا',body);link.href=objectUrl;link.target='_blank';link.rel='noopener noreferrer';if(viewerFactory){const host=add('div','',body),opened=await viewerFactory(blob,host,env);if(disposed||generation!==token){opened.dispose();return;}viewer=opened;const controls=add('div','',body),prev=add('button','صفحه قبل',controls),next=add('button','صفحه بعد',controls),label=add('span','',controls);let page=1;const draw=async()=>{prev.disabled=page<=1;next.disabled=page>=opened.numPages;label.textContent=page+' / '+opened.numPages;try{await opened.render(page,true);}catch{if(generation===token)label.textContent='نمایش صفحه ناموفق بود.';}};prev.type=next.type='button';prev.addEventListener('click',()=>{if(page>1){page--;draw();}});next.addEventListener('click',()=>{if(page<opened.numPages){page++;draw();}});await draw();}else{const frame=add('iframe','',body);frame.title='نمایش PDF';frame.src=objectUrl;frame.style.cssText='width:100%;height:70vh';}};
  const choose=async(key,selected)=>{
    clear();mode=key;updateButtons();const generation=token;
    if(key==='bilingual'){if(course.mlReview){add('p','متن و ترجمهٔ قدیمی در بخش بازبینی زیر قرار دارند؛ پاسخ رسمی یا انتساب تأییدشده نیست.',body);return;}renderCards();return;}
    if(files.has(key)){add('p','فایل محلی معرفی‌شده؛ اصالت آن مستقلاً تأیید نشده است.',body);try{await displayPdf(files.get(key),generation);}catch{if(generation===token)add('p','فایل PDF نامعتبر است.',body);}return;}
    const candidates=(documents[key]??[]).filter(s=>localDocument(s)||['asset','link'].includes(pdfAccess(s,base).mode));
    const s=candidates.find(s=>s.id===selected)||candidates[0];if(!s){add('p','سند در دسترس نیست؛ فایل محلی را انتخاب کنید.',body);return;}
    if(candidates.length>1){const select=add('select','',body);select.setAttribute('aria-label','انتخاب پاسخ‌نامه');for(const item of candidates){const o=add('option',item.title||item.id,select);o.value=item.id;}select.value=s.id;select.addEventListener('change',()=>choose(key,select.value));}
    if(localDocument(s)){try{const record=await library.get(s.id);if(disposed||generation!==token)return;if(!record)throw Error('Missing local file');add('p','سند خصوصی ثبت‌شده؛ اصالت و حقوق انتشار مستقلاً تأیید نشده است.',body);await displayPdf(record.file,generation);}catch{if(generation===token&&!disposed)add('p','سند خصوصی در دسترس نیست.',body);}return;}
    const access=pdfAccess(s,base);
    if(access.mode==='link'){const a=add('a','باز کردن منبع اصلی',body);a.href=access.url;a.target='_blank';a.rel='noopener noreferrer';return;}
    controller=new AbortController();try{const r=await env.fetch(access.url,{redirect:'error',signal:controller.signal});if(!r.ok)throw Error('HTTP');await displayPdf(await r.blob(),generation);}catch{if(generation===token&&!disposed)add('p','خواندن PDF ناموفق بود؛ فایل محلی را انتخاب کنید.',body);}
  };
  if(group){
    for(const [key,label] of [['original','اصل انگلیسی'],['solution','پاسخ‌نامهٔ اصلی'],['bilingual','نسخهٔ دوزبانه']]){const b=add('button',label,modes);b.type='button';b.dataset.mode=key;buttons.set(key,b);b.addEventListener('click',()=>choose(key));}
    if(!course.privateLocal&&!course.mlReview)for(const [key,label] of [['original','معرفی PDF صورت سؤال'],['solution','معرفی PDF پاسخ‌نامه']]){const wrap=add('label',label,header),input=add('input','',wrap);input.type='file';input.accept='.pdf,application/pdf';input.setAttribute('aria-label',label);const status=add('span','',wrap);let version=0;input.addEventListener('change',async()=>{const v=++version,f=input.files?.[0];files.delete(key);updateButtons();if(mode===key)clear();status.textContent='';if(!f)return;try{if(!/\.pdf$/i.test(f.name))throw Error('extension');await assertPdf(f);if(disposed||v!==version)return;files.set(key,f);status.textContent='فایل محلی آماده است.';updateButtons();choose(key);}catch{if(!disposed&&v===version){status.textContent='فایل PDF معتبر نیست.';updateButtons();}}});}
    updateButtons();const initial=['bilingual','original','solution'].find(available);if(initial)choose(initial);else add('p','محتوای قابل نمایش ثبت نشده است.',body);
  }else if(practice){
    scoreBtn.hidden=true;const picker=add('fieldset','',header);add('legend','انتخاب درس‌ها',picker);const checks=[];
    for(const l of course.manifest.lessons){const label=add('label','',picker);label.style.display='block';const input=add('input','',label);input.type='checkbox';input.value=l.id;input.checked=true;add('span',l.title.fa+' / '+l.title.en,label);checks.push(input);}
    const groups=course.manifest.practice?.groups??[];if(groups.length){const preset=add('select','',picker);preset.setAttribute('aria-label','گروه درس آزمون');const o=add('option','انتخاب دستی',preset);o.value='';for(const g of groups){const opt=add('option',g.title.fa,preset);opt.value=g.id;}preset.addEventListener('change',()=>{const g=groups.find(g=>g.id===preset.value);if(g)for(const check of checks)check.checked=g.lessonIds.includes(check.value);});for(const check of checks)check.addEventListener('change',()=>{preset.value='';});}
    attemptStatus=add('p','',picker);attemptStatus.dataset.attemptStatus='';
    if(attemptStore){history=add('select','',picker);history.setAttribute('aria-label','نوبت‌های آزمون');const resume=add('button','بازگشایی نوبت',picker);resume.type='button';resume.addEventListener('click',()=>{if(failedWrites.size&&!doc.defaultView.confirm('پاسخ ذخیره‌نشده از این نما خارج شود؟'))return;try{activate(history.value);}catch{attemptStatus.textContent='بازگشایی ممکن نیست؛ نوبت اصلی محفوظ است.';}});try{refreshHistory();}catch{attemptStatus.textContent='خواندن نوبت‌ها ناموفق؛ داده قبلی محفوظ است.';}}else attemptStatus.textContent='این تمرین موقت است و پاسخ مشترک را تغییر نمی‌دهد.';
    const typeLabel=add('label','نوع سؤال ',picker),type=add('select','',typeLabel);type.setAttribute('aria-label','نوع سؤال آزمون');for(const [v,t] of [['all','همه'],['mcq','تک‌گزینه‌ای'],['multi','چندگزینه‌ای'],['tf','درست/غلط'],['descriptive','تشریحی']]){const opt=add('option',t,type);opt.value=v;}
    const limitLabel=add('label',' تعداد سؤال ',picker),limit=add('select','',limitLabel);limit.setAttribute('aria-label','تعداد سؤال آزمون');for(const v of ['all','10','20','30','50']){const opt=add('option',v==='all'?'همه':v,limit);opt.value=v;}
    const lockLabel=add('label',' پنهان‌بودن پاسخ تا گزارش نمره',picker),lock=add('input','',lockLabel);lock.type='checkbox';lock.setAttribute('aria-label','پنهان‌بودن پاسخ تا گزارش نمره');
    const start=add('button','شروع آزمون تمرینی',picker);start.type='button';start.addEventListener('click',()=>{if(failedWrites.size&&!doc.defaultView.confirm('پاسخ ذخیره‌نشده از این نما خارج شود؟'))return;const selected=practiceQuestions(course,bank,checks.filter(x=>x.checked).map(x=>x.value),{type:type.value,limit:limit.value==='all'?null:Number(limit.value)});if(attemptStore&&selected.length){try{activate(attemptStore.start(selected,lock.checked));}catch{attemptStatus.textContent='شروع نوبت ناموفق؛ داده قبلی محفوظ است.';}return;}clear();attemptId=null;submitted=false;lockSolutions=lock.checked;all=cards=selected;count.textContent='سؤال‌های مجاز منتخب: '+cards.length;renderCards();});
  }else renderCards();
  return {dispose(){disposed=true;clear();files.clear();panel.remove();}};
}
