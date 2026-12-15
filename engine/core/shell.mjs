// C03: course-independent shell; no educational content or persistence.
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function routeFor(courseId, lessonId = null) {
  const base = '#/course/' + encodeURIComponent(courseId);
  return lessonId === null ? base : base + '/lesson/' + encodeURIComponent(lessonId);
}
export function practiceRoute(courseId){return routeFor(courseId)+'/practice';}
export function assessmentRoute(courseId, id) {return routeFor(courseId)+'/assessment/'+encodeURIComponent(id);}
export function getView(course, hash = '') {
  const {manifest, sources} = course;
  const lesson = manifest.lessons.find(item => routeFor(manifest.id, item.id) === hash) || null;
  const assessments=manifest.assessments??[];
  const assessment=assessments.find(a=>assessmentRoute(manifest.id,a.id)===hash)||null;
  const practice=hash===practiceRoute(manifest.id);
  return {assessments,assessment,practice,courseId:manifest.id, title:manifest.title, status:manifest.status, lessons:manifest.lessons,
    sourceCount:sources.length, lesson, route:practice?practiceRoute(manifest.id):assessment?assessmentRoute(manifest.id,assessment.id):routeFor(manifest.id, lesson?.id ?? null)};
}
export function renderShell(course, hash = '', opened = {}) {
  const v = getView(course, hash);
  const title = t => `<span lang="fa" dir="rtl">${escape(t.fa)}</span><span class="en" lang="en" dir="ltr">${escape(t.en)}</span>`;
  const link = (href, label, active, css='chapter-entry', attrs='') => '<a class="'+css+'" href="'+escape(href)+'"'+(active?' aria-current="page"':'')+attrs+'>'+label+'</a>';
  const mainGroups=v.assessments.filter(a=>a.navigation!=='resource');
  const resources=v.assessments.filter(a=>a.navigation==='resource');
  const sourceTitle=a=>course.sources.find(s=>s.id===a.sourceId)?.title||a.id;
  const group=(kind,label,items,active,body)=>'<details data-nav-group="'+kind+'"'+(active||opened[kind]!==false?' open':'')+'><summary class="nav-entry"><span>'+label+'</span><span class="nav-count">'+items.length.toLocaleString('fa-IR')+'</span></summary><div class="nav-items">'+body+'</div></details>';
  const nav = v.lessons.map(l => link(routeFor(v.courseId,l.id), title(l.title), v.lesson?.id===l.id,'chapter-entry',' data-lesson-entry')).join('');
  const lessons=group('lesson','درس‌ها',v.lessons,!!v.lesson,'<input type="search" class="search-input" data-lesson-search placeholder="جست‌وجوی فصل…" aria-label="جست‌وجوی فصل">'+nav+'<p data-search-empty hidden>درسی مطابق جست‌وجو یافت نشد.</p>');
  const groups=['exam','exercise'].map(kind=>{
    const items=mainGroups.filter(a=>a.kind===kind);
    return items.length?group(kind,kind==='exam'?'آزمون‌ها':'تمرین‌ها',items,items.some(a=>a.id===v.assessment?.id),items.map(a=>link(assessmentRoute(v.courseId,a.id),escape(a.navigationTitle||sourceTitle(a)),v.assessment?.id===a.id)).join('')):'';
  }).join('');
  const resourceList=resources.length?'<section class="card" data-assessment-resources><h2>منابع تمرین</h2><p>منابع ثبت‌شدهٔ بدون بانک سؤال دوزبانه؛ وضعیت دسترسی در صفحهٔ منبع مشخص است.</p>'+resources.map(a=>link(assessmentRoute(v.courseId,a.id),escape(sourceTitle(a)),false)).join('')+'</section>':'';
  const content = v.assessment||v.practice ? '' : v.lesson ? `<section class="card"><h2>${title(v.lesson.title)}</h2><p>محتوای درس پس از ورود و اتصال منابع نمایش داده می‌شود.</p></section>` :
    `<section class="card"><h2>داشبورد</h2><p>تعداد درس‌ها: <strong data-count="lessons">${v.lessons.length}</strong> · منابع ثبت‌شده: <strong data-count="sources">${v.sourceCount}</strong></p>${v.lessons.length?'': '<p>هنوز درسی در فهرست ثبت نشده است.</p>'}${v.status==='draft'?'<p role="status">پیش‌نویس؛ محتوای تأییدشده برای انتشار نیست.</p>':''}</section>${resourceList}`;
  return `<div class="app"><aside class="sidebar"><header><h1>${title(v.title)}</h1></header><nav aria-label="ناوبری درس">${link(routeFor(v.courseId),'داشبورد',!v.lesson&&!v.assessment&&!v.practice,'nav-entry')}${link(practiceRoute(v.courseId),'آزمون جامع تمرینی',v.practice,'nav-entry')}${groups}${lessons}</nav></aside><main id="main-area" tabindex="-1">${content}</main></div>`;
}
export function mountShell(root, course, browser = window, onDraw = () => {}) {
  const opened={};let query='', renderedRoute=null;
  const draw = (event) => {
    const view = getView(course, browser.location.hash);
    // Queued or duplicate hash events must not destroy the currently mounted forms/media.
    if (browser.location.hash !== view.route) browser.history.replaceState(null, '', view.route);
    if (event?.type==='hashchange' && renderedRoute===view.route) return;
    for(const el of root.querySelectorAll('[data-nav-group]'))opened[el.dataset.navGroup]=el.open;
    const sidebarScroll=root.querySelector('.sidebar')?.scrollTop??0;
    root.innerHTML = renderShell(course, view.route, opened);
    const search=root.querySelector('[data-lesson-search]');
    const filter=()=>{
      const needle=query.trim().toLocaleLowerCase();let visible=0;
      for(const entry of root.querySelectorAll('[data-lesson-entry]')){
        entry.hidden=!(entry.textContent.toLocaleLowerCase().includes(needle)||entry.getAttribute('aria-current')==='page');
        if(!entry.hidden)visible++;
      }
      root.querySelector('[data-search-empty]').hidden=visible>0||!needle;
    };
    search.value=query;
    search.addEventListener('input',()=>{query=search.value;filter();});
    filter();
    onDraw(root, view);
    renderedRoute=view.route;
    root.querySelector('.sidebar').scrollTop=sidebarScroll;
    if(event?.type==='hashchange'&&typeof browser.scrollTo==='function')browser.scrollTo({top:0,behavior:'instant'});
  };
  browser.addEventListener('hashchange', draw);
  draw();
  return () => browser.removeEventListener('hashchange', draw);
}
