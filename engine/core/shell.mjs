// C03: course-independent shell; no educational content or persistence.
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function routeFor(courseId, lessonId = null) {
  const base = '#/course/' + encodeURIComponent(courseId);
  return lessonId === null ? base : base + '/lesson/' + encodeURIComponent(lessonId);
}
export function assessmentRoute(courseId, id) {return routeFor(courseId)+'/assessment/'+encodeURIComponent(id);}
export function getView(course, hash = '') {
  const {manifest, sources} = course;
  const lesson = manifest.lessons.find(item => routeFor(manifest.id, item.id) === hash) || null;
  const assessments=manifest.assessments??[];
  const assessment=assessments.find(a=>assessmentRoute(manifest.id,a.id)===hash)||null;
  return {assessments,assessment,courseId:manifest.id, title:manifest.title, status:manifest.status, lessons:manifest.lessons,
    sourceCount:sources.length, lesson, route:assessment?assessmentRoute(manifest.id,assessment.id):routeFor(manifest.id, lesson?.id ?? null)};
}
export function renderShell(course, hash = '') {
  const v = getView(course, hash);
  const title = t => `<span lang="fa" dir="rtl">${escape(t.fa)}</span><span class="en" lang="en" dir="ltr">${escape(t.en)}</span>`;
  const link = (href, label, active) => `<a href="${escape(href)}"${active?' aria-current="page"':''}>${label}</a>`;
  const nav = v.lessons.map(l => link(routeFor(v.courseId,l.id), title(l.title), v.lesson?.id===l.id)).join('');
  const groups=['exam','exercise'].map(kind=>{const items=v.assessments.filter(a=>a.kind===kind);return items.length?`<details open><summary>${kind==='exam'?'آزمون‌ها':'تمرین‌ها'}</summary>${items.map(a=>link(assessmentRoute(v.courseId,a.id),escape(course.sources.find(s=>s.id===a.sourceId)?.title||a.id),v.assessment?.id===a.id)).join('')}</details>`:'';}).join('');
  const content = v.assessment ? '' : v.lesson ? `<section class="card"><h2>${title(v.lesson.title)}</h2><p>محتوای درس پس از ورود و اتصال منابع نمایش داده می‌شود.</p></section>` :
    `<section class="card"><h2>داشبورد</h2><p>تعداد درس‌ها: <strong data-count="lessons">${v.lessons.length}</strong> · منابع ثبت‌شده: <strong data-count="sources">${v.sourceCount}</strong></p>${v.lessons.length?'': '<p>هنوز درسی در فهرست ثبت نشده است.</p>'}${v.status==='draft'?'<p role="status">پیش‌نویس؛ محتوای تأییدشده برای انتشار نیست.</p>':''}</section>`;
  return `<div class="app"><aside class="sidebar"><header><h1>${title(v.title)}</h1></header><nav aria-label="ناوبری درس">${link(routeFor(v.courseId),'داشبورد',!v.lesson&&!v.assessment)}<details open><summary>درس‌ها</summary>${nav}</details>${groups}</nav></aside><main id="main-area" tabindex="-1">${content}</main></div>`;
}
export function mountShell(root, course, browser = window, onDraw = () => {}) {
  const draw = () => {
    const view = getView(course, browser.location.hash);
    if (browser.location.hash !== view.route) browser.history.replaceState(null, '', view.route);
    root.innerHTML = renderShell(course, view.route);
    onDraw(root, view);
  };
  browser.addEventListener('hashchange', draw);
  draw();
  return () => browser.removeEventListener('hashchange', draw);
}
