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
    const save = add('button','ذخیره',form); save.type = 'submit';
    form.addEventListener('submit', event => {
      event.preventDefault();
      try { entry = store.save(view.lesson.id,{status:select.value,note:note.value},entry); feedback.textContent = 'ذخیره شد.'; }
      catch (error) { feedback.textContent = error?.message === 'Study state changed; original retained' ? 'دادهٔ ذخیره‌شده تغییر کرده است؛ متن خود را کپی کنید و صفحه را تازه کنید. دادهٔ قبلی بازنویسی نشد.' : 'ذخیره انجام نشد؛ متن را نگه دارید.'; }
    });
  } catch { feedback.textContent = 'دسترسی به دادهٔ مطالعه ممکن نیست؛ دادهٔ قبلی بازنویسی نشده است.'; }
}
