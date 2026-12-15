// L02: private browser-only activity, independent of the immutable official bank.
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const token=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v);
const string=v=>typeof v==='string';
const langOk=v=>v==='fa'||v==='en';
const choiceTypes=['mcq','multi','tf'];
const nonempty=v=>string(v)&&v.trim().length>0;
const emptyResponse=()=>({selection:[],text:''});
export const validResponse=r=>object(r)&&Array.isArray(r.selection)&&new Set(r.selection).size===r.selection.length&&r.selection.every(i=>Number.isSafeInteger(i)&&i>=0)&&string(r.text)&&(r.selfGrade===undefined||['good','partial','poor'].includes(r.selfGrade));
export function responseFits(r,type,options){
  return validResponse(r)&&(r.selfGrade===undefined||(type==='descriptive'&&r.text.trim().length>0))&&r.selection.every(i=>i<options.length)&&
    (choiceTypes.includes(type)?r.text===''&&(type==='multi'||r.selection.length<=1):r.selection.length===0&&(type==='descriptive'||r.text===''));
}
export const personalValid=q=>object(q)&&token(q.id)&&['mcq','descriptive'].includes(q.type)&&nonempty(q.fa)&&string(q.en)&&string(q.source)&&string(q.answerFa)&&string(q.answerEn)&&Array.isArray(q.options)&&
  (q.type==='mcq'?q.options.length===4&&q.options.every(nonempty)&&(q.correct===null||(Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4)):q.options.length===0&&q.correct===null)&&
  typeof q.archived==='boolean'&&object(q.responses)&&responseFits(q.responses.fa,q.type,q.options)&&responseFits(q.responses.en,'descriptive',[]);
export function createActivityStore(storage,manifest,bank,makeId=()=>crypto.randomUUID()){
  if(!token(manifest.id)||!Array.isArray(manifest.lessons)||bank.courseId!==manifest.id)throw Error('Invalid activity course');
  const ids=new Set(manifest.lessons.map(l=>l.id)),prefix='uni:activity:v1:'+manifest.id+':';
  function read(key,empty,valid){
    const raw=storage.getItem(key);if(raw===null)return empty();
    let data;try{data=JSON.parse(raw);}catch{throw Error('Invalid activity data; original retained');}
    if(!valid(data))throw Error('Invalid activity data; original retained');
    return data;
  }
  const write=(key,data)=>storage.setItem(key,JSON.stringify(data));
  function answerContext(qid,lang){
    const q=bank.get(qid);
    if(!q||!langOk(lang)||!token(qid))throw Error('Unknown question or language');
    const content=lang==='fa'?q.translation:q.original;
    // Exact JSON signature, not a lossy hash; changes never reuse an old response.
    const signature=JSON.stringify([q.sourceId,q.locator,q.type,content]);
    const key=prefix+'answer:'+qid+':'+lang;
    const valid=d=>object(d)&&d.schemaVersion===1&&Array.isArray(d.revisions)&&d.revisions.every(r=>object(r)&&string(r.signature)&&validResponse(r.response))&&new Set(d.revisions.map(r=>r.signature)).size===d.revisions.length;
    return {key,signature,q,content,state:read(key,()=>({schemaVersion:1,revisions:[]}),valid)};
  }
  function contentIdentity(signature){
    try{
      const data=JSON.parse(signature);
      if(!Array.isArray(data)||data.length!==4||!object(data[3]))return null;
      // Scientific review state can change without altering question content.
      if(Object.hasOwn(data[3],'reviewStatus')){
        if(!['pending','verified','rejected'].includes(data[3].reviewStatus))return null;
        delete data[3].reviewStatus;
      }
      return JSON.stringify(data);
    }catch{return null;}
  }
  function storedResponse(c){
    const exact=c.state.revisions.find(r=>r.signature===c.signature);
    if(exact)return exact.response;
    const identity=contentIdentity(c.signature);
    if(identity===null)return null;
    const matches=c.state.revisions.filter(r=>contentIdentity(r.signature)===identity);
    if(!matches.length)return null;
    const response=matches[0].response;
    if(matches.some(r=>JSON.stringify(r.response)!==JSON.stringify(response)))throw Error('Ambiguous historical responses; original retained');
    return response;
  }
  function getAnswer(qid,lang){
    const c=answerContext(qid,lang),r=storedResponse(c);
    if(r&&!responseFits(r,c.q.type,c.content.options))throw Error('Invalid stored answer; original retained');
    return r??emptyResponse();
  }
  function saveAnswer(qid,lang,response){
    const c=answerContext(qid,lang);
    if(!responseFits(response,c.q.type,c.content.options))throw Error('Invalid answer');
    const prior=storedResponse(c);
    if(prior&&!responseFits(prior,c.q.type,c.content.options))throw Error('Invalid stored answer; original retained');
    c.state.revisions=[...c.state.revisions.filter(r=>r.signature!==c.signature),{signature:c.signature,response:{selection:[...response.selection],text:response.text,...(response.selfGrade===undefined?{}:{selfGrade:response.selfGrade})}}];
    write(c.key,c.state);
  }
  function personalContext(lessonId){
    if(!ids.has(lessonId))throw Error('Unknown lesson');
    const key=prefix+'personal:'+lessonId;
    const state=read(key,()=>({schemaVersion:1,items:[]}),d=>object(d)&&d.schemaVersion===1&&Array.isArray(d.items)&&d.items.every(personalValid)&&new Set(d.items.map(q=>q.id)).size===d.items.length);
    return {key,state};
  }
  function listPersonal(lessonId){return personalContext(lessonId).state.items;}
  function addPersonal(lessonId,data){
    const c=personalContext(lessonId);
    const q={id:'p-'+makeId(),type:data.type,fa:data.fa,en:data.en,source:data.source,answerFa:data.answerFa,answerEn:data.answerEn,options:Array.isArray(data.options)?[...data.options]:null,correct:data.correct,archived:false,responses:{fa:emptyResponse(),en:emptyResponse()}};
    if(!personalValid(q)||c.state.items.some(x=>x.id===q.id))throw Error('Invalid personal question');
    c.state.items.push(q);write(c.key,c.state);return q.id;
  }
  function updatePersonal(lessonId,id,fn){
    const c=personalContext(lessonId),q=c.state.items.find(q=>q.id===id);if(!q)throw Error('Unknown personal question');
    fn(q);if(!personalValid(q))throw Error('Invalid personal update');write(c.key,c.state);
  }
  function savePersonalAnswer(lessonId,id,lang,response){
    updatePersonal(lessonId,id,q=>{
      if(q.archived||!langOk(lang)||lang==='en'&&!nonempty(q.en)||!responseFits(response,lang==='fa'?q.type:'descriptive',lang==='fa'?q.options:[]))throw Error('Invalid personal answer');
      q.responses[lang]={selection:[...response.selection],text:response.text};
    });
  }
  function setArchived(lessonId,id,archived){
    if(typeof archived!=='boolean')throw Error('Invalid archive flag');
    updatePersonal(lessonId,id,q=>{q.archived=archived;});
  }
  return {getAnswer,saveAnswer,listPersonal,addPersonal,savePersonalAnswer,setArchived};
}
