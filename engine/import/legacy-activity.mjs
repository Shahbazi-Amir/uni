// Frozen ML legacy state adapter. No source file or actual Mac state is accessed.
import {createStudyStore} from '../core/study-store.mjs';
import {createActivityStore} from '../core/activity-store.mjs';
import {captureBackup,validateBackup} from '../core/private-backup.mjs';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const str=v=>typeof v==='string';
const fields=['status','notes','lessonNotes','mcqSelected','multiSelected','descAnswers','descSelfGrade','customQuestions'];
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function inspectLegacyBackup(raw,manifest,bank,{confirmQuestionRevision=false}={}){
  if(typeof raw!=='string'||manifest.id!=='machine-learning'||bank.courseId!==manifest.id)throw Error('Legacy backup requires ML course');
  const state=JSON.parse(raw);
  if(!obj(state)||!fields.some(k=>Object.hasOwn(state,k))||fields.some(k=>Object.hasOwn(state,k)&&!obj(state[k])))throw Error('Invalid legacy backup');
  const maps=Object.fromEntries(fields.map(k=>[k,own(state,k)??{}]));
  const map=new Map(),storage={get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  const study=createStudyStore(storage,manifest);
  let serial=0;const activity=createActivityStore(storage,manifest,bank,()=> 'legacy-'+(++serial));
  const report={lessons:0,personalQuestions:0,officialResponses:0,personalResponses:0,unmapped:0,revisionConfirmed:confirmQuestionRevision===true,rawPreserved:true};
  const lessonMap=new Map(manifest.lessons.filter(l=>Number.isSafeInteger(l.legacyId)&&l.legacyId>0).map(l=>[String(l.legacyId),l.id]));
  if(lessonMap.size!==manifest.lessons.length||!lessonMap.size)throw Error('Missing unambiguous legacy lesson mapping');
  const ids=new Map();
  for(const items of Object.values(maps.customQuestions))if(Array.isArray(items))for(const q of items)if(obj(q)&&str(q.id))ids.set(q.id,(ids.get(q.id)??0)+1);
  const knownPersonal=new Set();
  for(const [oldId,lessonId] of lessonMap){
    const status=own(maps.status,oldId),oldNote=own(maps.notes,oldId),notes=own(maps.lessonNotes,oldId);
    const statusMap={none:'not-started',study:'in-progress',done:'complete'};
    let note='',noteMeta;const extraNotes=[];
    if(str(oldNote))note=oldNote;else if(oldNote!==undefined)report.unmapped++;
    if(Array.isArray(notes))for(const n of notes){
      if(!obj(n)||!str(n.text)){report.unmapped++;continue;}
      const meta={place:str(n.place)?n.place:'',updatedAt:str(n.updatedAt)?n.updatedAt:''};
      if(n.legacyMigrated===true&&str(oldNote)&&n.text.trim()===oldNote.trim()&&!noteMeta){noteMeta=meta;continue;}
      if(n.text.trim())extraNotes.push({text:n.text,...meta});else report.unmapped++;
    }else if(notes!==undefined)report.unmapped++;
    if(status!==undefined&&!Object.hasOwn(statusMap,status))report.unmapped++;
    if(status!==undefined||oldNote!==undefined||notes!==undefined){study.save(lessonId,{status:own(statusMap,status)??'not-started',note,...(noteMeta?{noteMeta}:{}),...(extraNotes.length?{extraNotes}:{})});report.lessons++;}
    const items=own(maps.customQuestions,oldId);
    if(items===undefined)continue;
    if(!Array.isArray(items)){report.unmapped++;continue;}
    for(const q of items){
      if(!obj(q)){report.unmapped++;continue;}
      const oldQuestionId=str(q.id)?q.id:null;
      if(oldQuestionId)knownPersonal.add(oldQuestionId);
      try{
        const optional=v=>v==null?'':str(v)?v:(()=>{throw Error('Invalid text')})();
        const id=activity.addPersonal(lessonId,{type:q.type,fa:q.q,en:optional(q.enQ),source:optional(q.sourceMeta),answerFa:optional(q.type==='mcq'?q.explain:q.modelAnswer),answerEn:optional(q.type==='mcq'?q.enExplain:q.enModelAnswer),options:q.type==='mcq'?q.options:[],correct:q.type==='mcq'?(q.answer??null):null});
        report.personalQuestions++;
        if(oldQuestionId&&ids.get(oldQuestionId)===1&&!bank.get(oldQuestionId)){
          const selection=own(maps.mcqSelected,oldQuestionId),desc=own(maps.descAnswers,oldQuestionId);
          if(q.type==='mcq'&&selection!==undefined){try{activity.savePersonalAnswer(lessonId,id,'fa',{selection:[selection],text:''});report.personalResponses++;}catch{report.unmapped++;}}
          if(q.type==='descriptive'&&desc!==undefined){try{activity.savePersonalAnswer(lessonId,id,'fa',{selection:[],text:desc});report.personalResponses++;}catch{report.unmapped++;}}
        }else if(oldQuestionId)report.unmapped++;
      }catch{report.unmapped++;}
    }
  }
  for(const field of ['status','notes','lessonNotes','customQuestions'])for(const id of Object.keys(maps[field]))if(!lessonMap.has(id))report.unmapped++;
  const responseIds=new Set([...Object.keys(maps.mcqSelected),...Object.keys(maps.multiSelected),...Object.keys(maps.descAnswers)]);
  for(const id of responseIds){
    if(knownPersonal.has(id)){if(bank.get(id))report.unmapped++;continue;}
    const q=bank.get(id),old=q?.legacy;
    // The old file has no question signature. Explicit owner confirmation is necessary,
    // and current text/type/options must still agree with its retained frozen record.
    if(confirmQuestionRevision!==true||!obj(old)||old.id!==id||old.type!==q.type||old.q!==q.translation.text||!same(old.options??[],q.translation.options)||(q.translation.formula!=null&&q.translation.formula!==old.formula)){report.unmapped++;continue;}
    let response=null;
    if(['mcq','tf'].includes(q.type)&&Object.hasOwn(maps.mcqSelected,id))response={selection:[maps.mcqSelected[id]],text:''};
    else if(q.type==='multi'&&Object.hasOwn(maps.multiSelected,id))response={selection:maps.multiSelected[id],text:''};
    else if(q.type==='descriptive'&&Object.hasOwn(maps.descAnswers,id))response={selection:[],text:maps.descAnswers[id]};
    if(response)try{activity.saveAnswer(id,'fa',response);report.officialResponses++;}catch{report.unmapped++;}
    else report.unmapped++;
  }
  // Old self-grades, settings, unknown fields, duplicates and unmapped values are
  // preserved verbatim in a private archive, never inferred as official answers.
  report.archivedSelfGrades=Object.keys(maps.descSelfGrade).length;
  map.set('uni:legacy:v1:machine-learning',JSON.stringify({format:'uni-legacy-ml',schemaVersion:1,raw,report}));
  return {backup:validateBackup(captureBackup(storage,manifest.id),manifest.id),report};
}
