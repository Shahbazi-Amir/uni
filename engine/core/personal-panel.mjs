// L02: personal questions are user-entered and never added to the official bank.
export function renderPersonalPanel(root,view,store){
  if(!view.lesson)return;
  const lesson=view.lesson.id,doc=root.ownerDocument,panel=doc.createElement('section');
  panel.className='card';panel.dataset.personalPanel='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const e=doc.createElement(tag);e.textContent=text;parent.append(e);return e;};
  add('h2','سؤال‌های شخصی');
  add('p','فقط در مرورگر شما ذخیره می‌شوند؛ هیچ‌کدام سؤال یا پاسخ رسمی نیستند.');
  const feedback=add('p','');feedback.setAttribute('role','status');
  if(!store){feedback.textContent='ذخیره‌سازی محلی در دسترس نیست.';return;}
  try{store.listPersonal(lesson);}catch{feedback.textContent='خواندن دادهٔ شخصی ممکن نیست؛ دادهٔ قبلی محفوظ است.';return;}
  const details=add('details','');add('summary','افزودن سؤال شخصی (اختیاری)',details);
  const form=add('form','',details);form.className='personal-form';
  const field=(label,tag='textarea',parent=form)=>{const wrap=add('label',label,parent),el=add(tag,'',wrap);el.setAttribute('aria-label',label);return el;};
  const type=field('نوع سؤال','select');
  for(const [value,title] of [['mcq','چهارگزینه‌ای'],['descriptive','تشریحی']]){const opt=add('option',title,type);opt.value=value;}
  const src=field('منبع شخصی (اختیاری)','input'),fa=field('صورت فارسی سؤال'),en=field('صورت انگلیسی (اختیاری)');en.dir='ltr';fa.required=true;
  const optionFields=add('div','',form),options=Array.from({length:4},(_,i)=>field('گزینه '+(i+1),'input',optionFields));
  const correct=field('کلید شخصی (اختیاری)','select',optionFields);
  for(const [value,title] of [['','ثبت نشده'],...options.map((_,i)=>[String(i),'گزینه '+(i+1)])]){const opt=add('option',title,correct);opt.value=value;}
  const af=field('پاسخ یا توضیح فارسی (اختیاری)'),ae=field('پاسخ یا توضیح انگلیسی (اختیاری)');ae.dir='ltr';
  const submit=add('button','افزودن به سؤال‌های شخصی',form);submit.type='submit';
  const toggleFields=()=>{optionFields.hidden=type.value!=='mcq';options.forEach(o=>o.required=!optionFields.hidden);};type.addEventListener('change',toggleFields);toggleFields();
  const list=add('div','');list.dataset.personalList='';
  function draw(){
    list.replaceChildren();let items;try{items=store.listPersonal(lesson);}catch{feedback.textContent='خواندن سؤال‌های شخصی ناموفق بود.';return;}
    if(!items.length)add('p','هنوز سؤال شخصی ثبت نشده است.',list);
    for(const q of items){
      const card=add('article','',list);card.className='assessment-question';card.dataset.personalQuestion=q.id;
      add('h3',q.archived?'سؤال شخصی — بایگانی‌شده':'سؤال شخصی — ثبت کاربر',card);
      if(q.source)add('p',q.source,card);
      const archive=add('button',q.archived?'بازیابی سؤال':'بایگانی سؤال',card);archive.type='button';
      archive.addEventListener('click',()=>{try{store.setArchived(lesson,q.id,!q.archived);draw();feedback.textContent=q.archived?'بازیابی شد.':'بایگانی شد؛ اطلاعات حذف نشده است.';}catch{feedback.textContent='تغییر ذخیره نشد.';}});
      if(q.archived)continue;
      const row=add('div','',card);row.className='assessment-pair';
      for(const lang of ['fa','en']){
        const box=add('section','',row);box.lang=lang;box.dir=lang==='fa'?'rtl':'ltr';box.className='personal-language assessment-language '+lang;
        const text=lang==='fa'?q.fa:q.en,answer=lang==='fa'?q.answerFa:q.answerEn;
        if(!text.trim()){add('p','English text not provided.',box);continue;}
        add('p',text,box).style.whiteSpace='pre-wrap';
        const response={selection:[...q.responses[lang].selection],text:q.responses[lang].text};
        const status=add('small','',box);status.setAttribute('role','status');
        const save=()=>{try{store.savePersonalAnswer(lesson,q.id,lang,response);status.textContent=lang==='fa'?'ذخیره شد.':'Saved.';}catch{status.textContent=lang==='fa'?'ذخیره نشد.':'Not saved.';}};
        const opts=[];
        if(lang==='fa'&&q.type==='mcq'){
          const group=add('div','',box);group.className='assessment-options';
          q.options.forEach((v,i)=>{const button=add('button',v,group);button.type='button';button.className='assessment-option';button.setAttribute('aria-pressed',String(response.selection.includes(i)));opts.push(button);button.addEventListener('click',()=>{response.selection=response.selection.includes(i)?[]:[i];opts.forEach((b,j)=>b.setAttribute('aria-pressed',String(response.selection.includes(j))));save();});});
        }else{
          const entry=add('textarea','',box);entry.className='assessment-entry';entry.setAttribute('aria-label',lang==='fa'?'پاسخ به سؤال شخصی':'Personal question response');entry.value=response.text;
          entry.addEventListener('input',()=>{response.text=entry.value;save();});
        }
        const reveal=add('button',lang==='fa'?'جواب شخصی':'Personal solution',box);reveal.type='button';reveal.setAttribute('aria-expanded','false');
        reveal.disabled=!answer.trim()&&!(lang==='fa'&&q.type==='mcq'&&q.correct!==null);
        const solution=add('div','',box);solution.className='assessment-answer';solution.hidden=true;
        add('strong',lang==='fa'?'پاسخ ثبت کاربر (غیررسمی)':'User-entered solution (unofficial)',solution);
        if(answer)add('p',answer,solution).style.whiteSpace='pre-wrap';
        if(lang==='fa'&&q.type==='mcq'&&q.correct!==null)add('p','کلید ثبت کاربر: '+q.options[q.correct],solution);
        reveal.addEventListener('click',()=>{solution.hidden=!solution.hidden;reveal.setAttribute('aria-expanded',String(!solution.hidden));});
      }
    }
  }
  form.addEventListener('submit',e=>{e.preventDefault();try{
    store.addPersonal(lesson,{type:type.value,fa:fa.value,en:en.value,source:src.value,answerFa:af.value,answerEn:ae.value,options:type.value==='mcq'?options.map(o=>o.value):[],correct:type.value==='mcq'&&correct.value!==''?Number(correct.value):null});
    form.reset();toggleFields();draw();feedback.textContent='سؤال شخصی ذخیره شد.';
  }catch{feedback.textContent='سؤال ذخیره نشد؛ فیلدها یا فضای ذخیره‌سازی را بررسی کنید.';}});
  draw();
}
