// Private backup format: preserve raw strings, never access unrelated browser data.
import {validResponse,responseFits,personalValid} from './activity-store.mjs';
import {validStudyEntry} from './study-store.mjs';
import {validAttemptState} from './attempt-store.mjs';
import {validMediaState} from '../media/media-state.mjs';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const token=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v);
const uniq=(items,key)=>new Set(items.map(key)).size===items.length;
const lessonId=v=>typeof v==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);
export function backupKeyKind(key,courseId){
  if(!token(courseId)||typeof key!=='string')return null;
  if(key==='uni:appearance:v1:'+courseId)return 'appearance';
  if(key==='uni:media:v1:'+courseId)return 'media';
  if(key==='uni:ml-review:v1:'+courseId&&courseId==='machine-learning')return 'ml-review';
  if(key==='uni:study:v1:'+courseId)return 'study';
  if(key==='uni:attempt:v1:'+courseId)return 'attempt';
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
  if(kind==='appearance')return ['light','dark'].includes(raw);
  try{
    const d=JSON.parse(raw);
    if(!obj(d)||d.schemaVersion!==1)return false;
    if(kind==='media')return validMediaState(d,cid);
    if(kind==='ml-review')return cid==='machine-learning'&&d.courseId===cid&&Array.isArray(d.entries)&&uniq(d.entries,e=>e.id)&&d.entries.every(e=>obj(e)&&token(e.id)&&typeof e.note==='string'&&['pending','needs-evidence','needs-correction','checked-locally'].includes(e.status));
    if(kind==='study')return d.courseId===cid&&Array.isArray(d.entries)&&d.entries.every(validStudyEntry)&&uniq(d.entries,e=>e.lessonId);
    if(kind==='attempt')return validAttemptState(d,cid);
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

// Additive restore only: no existing values can be overwritten, even if the file is older.
export function inspectRestore(storage,input,courseId){
  const backup=validateBackup(input,courseId);
  let additions=0,identical=0,conflicts=0;
  for(const e of backup.entries){
    const value=storage.getItem(e.key);
    if(value===null)additions++;else if(value===e.value)identical++;else conflicts++;
  }
  return {additions,identical,conflicts};
}
export function restoreBackup(storage,input,courseId){
  const backup=validateBackup(input,courseId);
  const plan=inspectRestore(storage,backup,courseId);
  if(plan.conflicts)throw Error('Existing data conflicts; nothing written');
  const written=[];
  try{
    for(const entry of backup.entries){
      const prior=storage.getItem(entry.key);
      if(prior===entry.value)continue;
      if(prior!==null)throw Error('Storage changed during restore');
      storage.setItem(entry.key,entry.value);
      written.push(entry);
      if(storage.getItem(entry.key)!==entry.value)throw Error('Storage verification failed');
    }
    return {added:written.length,identical:backup.entries.length-written.length};
  }catch{
    let rollbackFailed=false;
    for(const entry of written.reverse())try{
      // Only remove values created by this invocation, and only if unchanged.
      const current=storage.getItem(entry.key);
      if(current===entry.value)storage.removeItem(entry.key);
      else if(current!==null)rollbackFailed=true;
      if(storage.getItem(entry.key)!==null)rollbackFailed=true;
    }catch{rollbackFailed=true;}
    if(rollbackFailed)throw Error('Restore incomplete; rollback could not be verified. Keep both backups and inspect before retrying');
    throw Error('Restore failed; new writes rolled back, existing data retained');
  }
}
