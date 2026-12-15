// Search only registered course metadata. Never fetch, embed, or infer a new source.
export function safeSourceUrl(value){
  if(typeof value!=='string'||!/^https?:\/\//i.test(value)||/[\s\\]/.test(value))return null;
  try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&u.hostname?u.href:null;}catch{return null;}
}
export function sourceLink(course,s){
  if(s?.reviewStatus==='rejected')return null;
  if(course.privateLocal===true&&course.manifest.id.startsWith('local-')&&s.kind==='link'&&s.publicationStatus==='prohibited'&&s.reviewStatus==='pending'&&s.localRole==='link'&&typeof s.localOrigin==='string'&&s.localOrigin.trim())return safeSourceUrl(s.localLink);
  if(s?.reviewStatus==='verified'&&['approved','link_only'].includes(s.publicationStatus)&&(s.publicationStatus!=='approved'||typeof s.rightsEvidence==='string'&&s.rightsEvidence.trim()))return safeSourceUrl(s.url);
  return null;
}
export function searchSources(course,query='',lessonId=null){
  const terms=query.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return course.sources.filter(s=>s.reviewStatus!=='rejected'&&(!lessonId||course.manifest.lessons.find(l=>l.id===lessonId)?.sourceIds?.includes(s.id))).filter(s=>{
    const names=course.manifest.lessons.filter(l=>l.sourceIds?.includes(s.id)).flatMap(l=>[l.title.fa,l.title.en]);
    const hay=[s.title,s.localFilename,s.kind,s.institution,s.year,s.term,s.localOrigin,s.localLink,s.url,...names].filter(x=>x!=null).join(' ').normalize('NFKC').toLocaleLowerCase();
    return terms.every(t=>hay.includes(t));
  });
}
export function renderResourceDirectory(root,view,course){
  if(view.assessment||view.practice||!course.sources.length)return;
  const doc=root.ownerDocument,panel=doc.createElement('section');panel.className='card';panel.dataset.resourceDirectory='';root.querySelector('main').append(panel);
  const add=(tag,text,parent=panel)=>{const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;};
  add('h2',view.lesson?'منابع همین درس':'جست‌وجوی منابع ثبت‌شده');add('p','جست‌وجو در فهرست محلی، نه اینترنت. پیوند فقط با انتخاب شما باز می‌شود.');
  const input=add('input','');input.type='search';input.placeholder='عنوان، نام فایل، دانشگاه یا درس';input.setAttribute('aria-label','جست‌وجوی منابع');const list=add('div',''),count=add('p','');count.setAttribute('role','status');
  const render=()=>{list.replaceChildren();const results=searchSources(course,input.value,view.lesson?.id??null);count.textContent=results.length+' منبع';
    for(const s of results){const row=add('article','',list);row.dataset.resourceId=s.id;add('h3',s.title||s.id,row);add('p',[s.kind,s.institution,s.year,s.term,s.localOrigin].filter(Boolean).join(' · '),row);
      add('small',s.localRole==='link'?'پیوند معرفی‌شده توسط کاربر؛ اصالت علمی مستقل تأیید نشده است.':s.publicationStatus==='prohibited'?'خصوصی؛ مجوز انتشار ندارد.':s.reviewStatus+' / '+s.publicationStatus,row);
      const url=sourceLink(course,s);if(url){const a=add('a','بازکردن پیوند منبع در بیرون UNI',row);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';a.style.display='block';}
      if(!view.lesson)for(const l of course.manifest.lessons.filter(l=>l.sourceIds?.includes(s.id))){const a=add('a',l.title.fa,row);a.href='#/course/'+encodeURIComponent(course.manifest.id)+'/lesson/'+encodeURIComponent(l.id);a.style.display='block';}
    }
  };input.addEventListener('input',render);render();
}
