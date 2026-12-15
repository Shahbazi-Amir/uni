// Private backup format: preserve raw strings, never access unrelated browser data.
import {validResponse,responseFits,personalValid} from './activity-store.mjs';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const token=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v);
const uniq=(items,key)=>new Set(items.map(key)).size===items.length;
export function backupKeyKind(key,courseId){
  if(!token(courseId)||typeof key!=='string')return null;
  if(key==='uni:study:v1:'+courseId)return 'study';
  if(courseId==='machine-learning'&&key==='uni:legacy:v1:'+courseId)return 'legacy';
  const prefix='uni:activity:v1:'+courseId+':';
  if(!key.startsWith(prefix))return null;
  const suffix=key.slice(prefix.length);
  if(/^personal:[A-Za-z0-9][A-Za-z0-9_-]*$/.test(suffix))return 'personal';
  if(/^answer:[A-Za-z0-9][A-Za-z0-9_-]*:(fa|en)$/.test(suffix))return 'answer';
  return null;
}
export function captureBackup(storage,courseId){
  if(!token(courseId))throw Error('Invalid course');
  const keys=[];
  for(let i=0;i<storage.length;i++){const key=storage.key(i);if(backupKeyKind(key,courseId))keys.push(key);}
  const entries=[...new Set(keys)].sort().map(key=>({key,value:storage.getItem(key)}));
  if(entries.some(e=>typeof e.value!=='string'))throw Error('Storage changed during backup; retry with other tabs closed');
  return {format:'uni-private-backup',schemaVersion:1,courseId,entries};
}
function validValue(kind,raw,cid){
  if(typeof raw!=='string')return false;
  try{
    const d=JSON.parse(raw);
    if(!obj(d)||d.schemaVersion!==1)return false;
    if(kind==='study')return d.courseId===cid&&Array.isArray(d.entries)&&d.entries.every(e=>obj(e)&&token(e.lessonId)&&['not-started','in-progress','complete'].includes(e.status)&&typeof e.note==='string')&&uniq(d.entries,e=>e.lessonId);
    if(kind==='personal')return Array.isArray(d.items)&&d.items.every(personalValid)&&uniq(d.items,q=>q.id);
    if(kind==='answer')return Array.isArray(d.revisions)&&uniq(d.revisions,r=>r.signature)&&d.revisions.every(r=>{
      if(!obj(r)||typeof r.signature!=='string'||!validResponse(r.response))return false;
      const sig=JSON.parse(r.signature);
      return Array.isArray(sig)&&sig.length===4&&token(sig[0])&&obj(sig[1])&&typeof sig[2]==='string'&&obj(sig[3])&&Array.isArray(sig[3].options)&&responseFits(r.response,sig[2],sig[3].options);
    });
    if(kind==='legacy')return d.format==='uni-legacy-ml'&&typeof d.raw==='string'&&obj(JSON.parse(d.raw))&&obj(d.report);
  }catch{return false;}
  return false;
}
export function validateBackup(input,courseId){
  const b=typeof input==='string'?JSON.parse(input):input;
  if(!obj(b)||b.format!=='uni-private-backup'||b.schemaVersion!==1||b.courseId!==courseId||!token(courseId)||!Array.isArray(b.entries))throw Error('Invalid backup or different course');
  if(!b.entries.every(e=>obj(e)&&backupKeyKind(e.key,courseId)&&validValue(backupKeyKind(e.key,courseId),e.value,courseId))||!uniq(b.entries,e=>e.key))throw Error('Invalid backup record; nothing written');
  return {format:b.format,schemaVersion:1,courseId,entries:b.entries.map(e=>({key:e.key,value:e.value}))};
}
