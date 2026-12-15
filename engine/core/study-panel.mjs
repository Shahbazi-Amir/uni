// C04: DOM-only adapter; all user data is text, never HTML.
export function renderStudyPanel(root, view, store) {
  const doc = root.ownerDocument;
  const panel = doc.createElement('section');
  panel.className = 'card';
  panel.dataset.studyPanel = '';
  panel.style.marginTop = '12px';
  root.querySelector('main').append(panel);
  const add = (tag, text, parent = panel) => {
    const el = doc.createElement(tag); el.textContent = text; parent.append(el); return el;
  };
  add('h2','یادداشت و پیشرفت');
  const feedback = add('p','');
  feedback.setAttribute('role','status');
  try {
    if (!store) throw Error('Storage unavailable');
    if (!view.lesson) {
      const p = store.progress();
      feedback.textContent = `تکمیل‌شده: ${p.complete} از ${p.total} · در حال مطالعه: ${p.inProgress}`;
      const search=add('input','');search.type='search';search.setAttribute('aria-label','جست‌وجوی یادداشت‌ها');
      const filter=add('select','');filter.setAttribute('aria-label','فیلتر درس یادداشت‌ها');
      const option=(parent,value,label)=>{const o=add('option',label,parent);o.value=value;};
      option(filter,'','همه درس‌ها');for(const l of view.lessons)option(filter,l.id,l.title.fa);
      const editor=add('form','');editor.dataset.noteEditor='';
      const lesson=add('select','',editor);lesson.setAttribute('aria-label','درس یادداشت');for(const l of view.lessons)option(lesson,l.id,l.title.fa);
      const place=add('input','',editor);place.setAttribute('aria-label','محل یادداشت');
      const text=add('textarea','',editor);text.setAttribute('aria-label','متن یادداشت');text.required=true;
      const submit=add('button','ثبت یادداشت مرکز',editor);submit.type='submit';submit.disabled=!view.lessons.length;
      const cancel=add('button','انصراف از ویرایش',editor);cancel.type='button';cancel.hidden=true;
      let editing=null,expected=view.lessons.length?store.get(lesson.value):null;
      const reset=()=>{editing=null;lesson.disabled=false;place.value=text.value='';cancel.hidden=true;expected=lesson.value?store.get(lesson.value):null;};
      lesson.addEventListener('change',()=>{expected=store.get(lesson.value);});
      cancel.addEventListener('click',reset);
      const list=add('div','');list.dataset.allNotes='';
      const refresh=()=>{list.replaceChildren();const term=search.value.trim().toLocaleLowerCase();for(const n of store.listNotes().filter(n=>(!filter.value||filter.value===n.lessonId)&&(n.title+' '+n.place+' '+n.note).toLocaleLowerCase().includes(term))){
        const card=add('article','',list);add('h3',n.title,card);if(n.place||n.updatedAt)add('small',[n.place,n.updatedAt].filter(Boolean).join(' — '),card);add('p',n.note,card).style.whiteSpace='pre-wrap';
        const edit=add('button','ویرایش یادداشت',card);edit.type='button';edit.addEventListener('click',()=>{if(text.value.trim()&&!doc.defaultView.confirm('پیش‌نویس فعلی جایگزین شود؟'))return;editing=n.index;lesson.value=n.lessonId;lesson.disabled=true;place.value=n.place;text.value=n.note;expected=n.expected;cancel.hidden=false;text.focus();});
      }};
      editor.addEventListener('submit',e=>{e.preventDefault();try{store.editNote(lesson.value,editing,{text:text.value,place:place.value},expected);reset();refresh();feedback.textContent='یادداشت ثبت شد.';}catch{feedback.textContent='ثبت نشد؛ دادهٔ قبلی محفوظ است. متن را نگه دارید و صفحه را تازه کنید.';}});
      search.addEventListener('input',refresh);filter.addEventListener('change',refresh);refresh();
      const download=add('button','دریافت همه یادداشت‌ها');download.type='button';download.addEventListener('click',()=>{try{const text=store.listNotes().map(n=>[n.title,n.place,n.updatedAt,n.note].filter(Boolean).join('\n')).join('\n\n');const env=doc.defaultView,url=env.URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=add('a','');a.href=url;a.download=view.courseId+'-notes.txt';a.click();a.remove();env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);}catch{feedback.textContent='خروجی یادداشت‌ها ناموفق بود.';}});
      return;
    }
    let entry = store.get(view.lesson.id);
    const form = add('form','');
    const label = add('label','وضعیت مطالعه',form); label.htmlFor = 'study-status';
    const select = add('select','',form); select.id = 'study-status'; select.style.display = 'block';
    for (const [value,text] of [['not-started','شروع نشده'],['in-progress','در حال مطالعه'],['complete','تکمیل‌شده']]) {
      const option = add('option',text,select); option.value = value;
    }
    select.value = entry.status;
    const noteLabel = add('label','یادداشت شخصی',form); noteLabel.htmlFor = 'study-note';
    const note = add('textarea','',form); note.id = 'study-note'; note.value = entry.note; note.rows = 5; note.style.display = 'block'; note.style.width = '100%';
    const primaryPlace=add('input','',form);primaryPlace.setAttribute('aria-label','محل یادداشت شخصی');primaryPlace.value=entry.noteMeta?.place??'';if(entry.noteMeta?.updatedAt)add('small',entry.noteMeta.updatedAt,form);
    const extras=add('div','',form);extras.dataset.extraNotes='';let extraNotes=(entry.extraNotes??[]).map(n=>typeof n==='string'?{text:n,place:'',updatedAt:''}:{...n});
    const drawExtras=()=>{extras.replaceChildren();extraNotes.forEach((value,i)=>{const label=add('label','یادداشت افزوده '+(i+1),extras),area=add('textarea','',label);area.value=value.text;area.rows=3;area.style.width='100%';area.addEventListener('input',()=>{extraNotes[i]={...extraNotes[i],text:area.value,updatedAt:new Date().toISOString()};});const place=add('input','',extras);place.setAttribute('aria-label','محل یادداشت افزوده '+(i+1));place.value=value.place;place.addEventListener('input',()=>{extraNotes[i]={...extraNotes[i],place:place.value,updatedAt:new Date().toISOString()};});if(value.updatedAt)add('small',value.updatedAt,extras);const remove=add('button','حذف این یادداشت',extras);remove.type='button';remove.addEventListener('click',()=>{if(doc.defaultView.confirm('این یادداشت از فرم حذف شود؟ برای ثبت، ذخیره را بزنید.')){extraNotes.splice(i,1);drawExtras();}});});};
    const append=add('button','افزودن یادداشت',form);append.type='button';append.addEventListener('click',()=>{extraNotes.push({text:'',place:'',updatedAt:''});drawExtras();});drawExtras();
    const save = add('button','ذخیره',form); save.type = 'submit';
    form.addEventListener('submit', event => {
      event.preventDefault();
      try { entry = store.save(view.lesson.id,{status:select.value,note:note.value,...(note.value!==entry.note||primaryPlace.value!==(entry.noteMeta?.place??'')?{noteMeta:{place:primaryPlace.value,updatedAt:new Date().toISOString()}}:{}),...(entry.extraNotes!==undefined||extraNotes.length?{extraNotes:extraNotes.filter(n=>n.text.trim())}:{})},entry); extraNotes=(entry.extraNotes??[]).map(n=>typeof n==='string'?{text:n,place:'',updatedAt:''}:{...n});drawExtras();feedback.textContent = 'ذخیره شد.'; }
      catch (error) { feedback.textContent = error?.message === 'Study state changed; original retained' ? 'دادهٔ ذخیره‌شده تغییر کرده است؛ متن خود را کپی کنید و صفحه را تازه کنید. دادهٔ قبلی بازنویسی نشد.' : 'ذخیره انجام نشد؛ متن را نگه دارید.'; }
    });
  } catch { feedback.textContent = 'دسترسی به دادهٔ مطالعه ممکن نیست؛ دادهٔ قبلی بازنویسی نشده است.'; }
}
