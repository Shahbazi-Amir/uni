// Frozen ML review: preserve the entire draft, separate annotations from scientific approval.
export function renderMlReview(root,view,course,bank,storage,activity){
  if(view.practice)return;
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.mlReview='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;};
  const key='uni:ml-review:v1:'+course.manifest.id,ids=new Set(bank.all().map(q=>q.id));
  const read=()=>{const raw=storage?.getItem(key);if(!raw)return {schemaVersion:1,courseId:course.manifest.id,entries:[]};const d=JSON.parse(raw);if(d.schemaVersion!==1||d.courseId!==course.manifest.id||!Array.isArray(d.entries)||new Set(d.entries.map(e=>e.id)).size!==d.entries.length||d.entries.some(e=>!ids.has(e.id)||typeof e.note!=='string'||!['pending','needs-evidence','needs-correction','checked-locally'].includes(e.status)))throw Error('Invalid review; original retained');return d;};
  add('h2','بازبینی بانک مهاجرت‌یافته ML — تأیید نشده');add('p','۱۱۶ رکورد اصلی حفظ شده‌اند. متن، ترجمه، پاسخ قدیمی و انتساب پیشنهادی فقط برای بازبینی خصوصی‌اند؛ پاسخ رسمی، کلید معتبر یا حقوق انتشار محسوب نمی‌شوند. یادداشت بازبینی وضعیت منبع را تغییر نمی‌دهد.');
  const records=view.assessment?bank.forAssessment(view.assessment.id):view.lesson?view.lesson.legacyQuestionIds.map(id=>bank.get(id)).filter(Boolean):bank.all();
  const unique=[...new Map(records.map(q=>[q.id,q])).values()];const count=add('p','');count.dataset.mlReviewCount=String(unique.length);count.textContent=unique.length+' رکورد در این نما · '+bank.size+' در کل بانک';
  if(!view.lesson&&!view.assessment){const r=course.migrationReport;add('p',r.lessons+' درس · '+r.exams+' آزمون · '+r.exerciseGroups+' گروه تمرین · '+r.references+' ارجاع · '+r.excludedRetained+' استثنای محفوظ');}
  const search=add('input','');search.type='search';search.setAttribute('aria-label','جست‌وجوی بانک قدیمی');const list=add('div','');
  function draw(){
    list.replaceChildren();let saved;try{saved=read();}catch{add('p','خواندن بازبینی ممکن نیست؛ داده قبلی محفوظ است.',list);return;}
    const needle=search.value.toLocaleLowerCase().trim();
    for(const q of unique.filter(q=>[q.id,q.original.text,q.translation.text,q.locator.question].join(' ').toLocaleLowerCase().includes(needle))){
      const card=add('article','',list);card.className='assessment-question';card.dataset.mlQuestion=q.id;add('h3',q.id+' · '+q.locator.question+' · '+(course.sources.find(s=>s.id===q.sourceId)?.title??q.sourceId),card);
      add('p','ترجمه: '+q.translation.reviewStatus+' · منبع: '+q.publicationStatus+' · پاسخ رسمی: '+q.officialSolution.status+' · درس پیشنهادی (بدون شاهد): '+q.legacyLessonIds.join(', '),card);
      const pair=add('div','',card);pair.className='assessment-pair';for(const [lang,content] of [['fa',q.translation],['en',q.original]]){const box=add('section','',pair);box.className='assessment-language '+lang;box.lang=lang;box.dir=lang==='fa'?'rtl':'ltr';add('p',content.text,box).style.whiteSpace='pre-wrap';for(const opt of content.options)add('p',typeof opt==='string'?opt:JSON.stringify(opt),box);if(activity)try{const a=activity.getAnswer(q.id,lang);if(a.selection.length||a.text)add('p',(lang==='fa'?'پاسخ شخصی ذخیره‌شده: ':'Saved personal response: ')+[a.selection.length?a.selection.map(i=>i+1).join(', '):'',a.text].filter(Boolean).join(' · '),box);}catch{}}
      const original=add('details','',card);add('summary','رکورد اصلی کامل (شامل فرمول، کلید شکل و پاسخ قدیمی؛ تأیید نشده)',original);const raw=add('pre',JSON.stringify(q.legacy,null,2),original);raw.style.whiteSpace='pre-wrap';
      const previous=saved.entries.find(e=>e.id===q.id),status=add('select','',card);status.setAttribute('aria-label','وضعیت بازبینی '+q.id);for(const [v,t] of [['pending','در انتظار بررسی'],['needs-evidence','نیازمند شاهد'],['needs-correction','نیازمند اصلاح'],['checked-locally','مشاهده و مقابله شخصی؛ نه تأیید رسمی']]){const o=add('option',t,status);o.value=v;}status.value=previous?.status??'pending';const note=add('textarea','',card);note.setAttribute('aria-label','یادداشت بازبینی '+q.id);note.value=previous?.note??'';const button=add('button','ثبت بازبینی خصوصی',card),feedback=add('small','',card);button.type='button';
      let expected=previous??null;button.addEventListener('click',()=>{try{if(!storage)throw Error('No storage');const d=read(),now=d.entries.find(e=>e.id===q.id)??null;if(JSON.stringify(now)!==JSON.stringify(expected))throw Error('Stale review');const next={id:q.id,status:status.value,note:note.value};d.entries=d.entries.filter(e=>e.id!==q.id);d.entries.push(next);storage.setItem(key,JSON.stringify(d));expected=next;feedback.textContent='بازبینی ثبت شد؛ تأیید رسمی تغییر نکرد.';}catch{feedback.textContent='ثبت نشد؛ داده قبلی محفوظ است.';}});
    }
  }
  search.addEventListener('input',draw);draw();
}
