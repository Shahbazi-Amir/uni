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
      const list=add('div','');list.dataset.allNotes='';
      const refresh=()=>{list.replaceChildren();const term=search.value.trim().toLocaleLowerCase();for(const n of store.listNotes().filter(n=>(n.title+' '+n.note).toLocaleLowerCase().includes(term))){add('h3',n.title,list);add('p',n.note,list).style.whiteSpace='pre-wrap';}};
      search.addEventListener('input',refresh);refresh();
      const download=add('button','دریافت همه یادداشت‌ها');download.type='button';download.addEventListener('click',()=>{try{const text=store.listNotes().map(n=>n.title+'\n'+n.note).join('\n\n');const env=doc.defaultView,url=env.URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=add('a','');a.href=url;a.download=view.courseId+'-notes.txt';a.click();a.remove();env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);}catch{feedback.textContent='خروجی یادداشت‌ها ناموفق بود.';}});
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
    const extras=add('div','',form);extras.dataset.extraNotes='';let extraNotes=[...(entry.extraNotes??[])];
    const drawExtras=()=>{extras.replaceChildren();extraNotes.forEach((value,i)=>{const label=add('label','یادداشت افزوده '+(i+1),extras),area=add('textarea','',label);area.value=value;area.rows=3;area.style.width='100%';area.addEventListener('input',()=>{extraNotes[i]=area.value;});const remove=add('button','حذف این یادداشت',extras);remove.type='button';remove.addEventListener('click',()=>{if(doc.defaultView.confirm('این یادداشت از فرم حذف شود؟ برای ثبت، ذخیره را بزنید.')){extraNotes.splice(i,1);drawExtras();}});});};
    const append=add('button','افزودن یادداشت',form);append.type='button';append.addEventListener('click',()=>{extraNotes.push('');drawExtras();});drawExtras();
    const save = add('button','ذخیره',form); save.type = 'submit';
    form.addEventListener('submit', event => {
      event.preventDefault();
      try { entry = store.save(view.lesson.id,{status:select.value,note:note.value,...(entry.extraNotes!==undefined||extraNotes.length?{extraNotes:extraNotes.filter(n=>n.trim())}:{})},entry); extraNotes=[...(entry.extraNotes??[])];drawExtras();feedback.textContent = 'ذخیره شد.'; }
      catch (error) { feedback.textContent = error?.message === 'Study state changed; original retained' ? 'دادهٔ ذخیره‌شده تغییر کرده است؛ متن خود را کپی کنید و صفحه را تازه کنید. دادهٔ قبلی بازنویسی نشد.' : 'ذخیره انجام نشد؛ متن را نگه دارید.'; }
    });
  } catch { feedback.textContent = 'دسترسی به دادهٔ مطالعه ممکن نیست؛ دادهٔ قبلی بازنویسی نشده است.'; }
}
