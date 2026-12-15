// L02F: independent private exam attempts, exact content revision, immutable submission.
import {responseFits} from './activity-store.mjs';
import {bilingualQuestions} from '../assessment/assessment-panel.mjs';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const token=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v);
const langs=['fa','en'],empty=()=>({selection:[],text:''});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const signature=(course,q)=>JSON.stringify([q.type,q.original,q.translation,q.sourceId,q.locator,q.officialSolution,q.points,course.sources.filter(s=>[q.sourceId,q.officialSolution.sourceId].includes(s.id))]);
const itemValid=item=>{
  if(!obj(item)||!token(item.id)||typeof item.signature!=='string'||!obj(item.responses))return false;
  try{const s=JSON.parse(item.signature);return Array.isArray(s)&&s.length===8&&['mcq','multi','tf','descriptive'].includes(s[0])&&obj(s[1])&&obj(s[2])&&Array.isArray(s[1].options)&&Array.isArray(s[2].options)&&langs.every(l=>responseFits(item.responses[l],s[0],s[l==='en'?1:2].options));}catch{return false;}
};
export const validAttemptState=(d,cid)=>obj(d)&&d.schemaVersion===1&&d.courseId===cid&&Array.isArray(d.attempts)&&new Set(d.attempts.map(a=>a?.id)).size===d.attempts.length&&d.attempts.every(a=>obj(a)&&token(a.id)&&typeof a.createdAt==='string'&&typeof a.hideSolutions==='boolean'&&(a.submittedAt===null||typeof a.submittedAt==='string')&&Array.isArray(a.items)&&a.items.length>0&&a.items.every(itemValid)&&new Set(a.items.map(i=>i.id)).size===a.items.length);
export function createAttemptStore(storage,course,bank,makeId=()=>crypto.randomUUID(),now=()=>new Date().toISOString()){
  const cid=course.manifest.id,key='uni:attempt:v1:'+cid;
  if(!token(cid)||bank.courseId!==cid)throw Error('Invalid attempt course');
  const read=()=>{const raw=storage.getItem(key);if(raw===null)return {schemaVersion:1,courseId:cid,attempts:[]};let d;try{d=JSON.parse(raw);}catch{throw Error('Invalid attempt data; original retained');}if(!validAttemptState(d,cid))throw Error('Invalid attempt data; original retained');return d;};
  const write=d=>{if(!validAttemptState(d,cid))throw Error('Invalid attempt state');storage.setItem(key,JSON.stringify(d));};
  const find=(d,id)=>{const a=d.attempts.find(a=>a.id===id);if(!a)throw Error('Unknown attempt');return a;};
  const records=a=>a.items.map(i=>{const q=bank.get(i.id);if(!q||!bilingualQuestions(course,[q]).length||signature(course,q)!==i.signature)throw Error('Question revision or permission changed; original attempt retained');return q;});
  function start(questions,hideSolutions){
    if(typeof hideSolutions!=='boolean'||!Array.isArray(questions)||!questions.length)throw Error('Empty or invalid attempt');
    const d=read(),id='a-'+makeId(),items=questions.map(q=>{const actual=bank.get(q.id);if(!actual||!bilingualQuestions(course,[actual]).length||signature(course,actual)!==signature(course,q))throw Error('Invalid question');return {id:q.id,signature:signature(course,q),responses:{fa:empty(),en:empty()}};});
    if(d.attempts.some(a=>a.id===id))throw Error('Duplicate attempt');
    d.attempts.push({id,createdAt:now(),submittedAt:null,hideSolutions,items});write(d);return id;
  }
  function open(id){const a=find(read(),id);return {attempt:a,records:records(a)};}
  function list(){return read().attempts.map(a=>({id:a.id,createdAt:a.createdAt,submittedAt:a.submittedAt,count:a.items.length}));}
  function getAnswer(id,qid,lang){const {attempt:a}=open(id),i=a.items.find(x=>x.id===qid);if(!i||!langs.includes(lang))throw Error('Unknown attempt response');return i.responses[lang];}
  function saveAnswer(id,qid,lang,response,expected){
    const d=read(),a=find(d,id);records(a);if(a.submittedAt!==null)throw Error('Attempt already submitted');
    const i=a.items.find(x=>x.id===qid),q=bank.get(qid);if(!i||!langs.includes(lang)||!responseFits(response,q.type,(lang==='fa'?q.translation:q.original).options))throw Error('Invalid attempt response');
    if(expected!==undefined&&!same(i.responses[lang],expected))throw Error('Attempt response changed; original retained');
    i.responses[lang]={selection:[...response.selection],text:response.text,...(response.selfGrade===undefined?{}:{selfGrade:response.selfGrade})};write(d);
  }
  function submit(id){const d=read(),a=find(d,id);records(a);if(a.submittedAt===null){a.submittedAt=now();write(d);}return a;}
  return {key,start,open,list,getAnswer,saveAnswer,submit};
}
