import assert from 'node:assert/strict';
import {captureBackup,validateBackup,backupKeyKind,inspectRestore,restoreBackup} from '../engine/core/private-backup.mjs';
import {createActivityStore} from '../engine/core/activity-store.mjs';
const m=new Map(),storage={get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
const study='uni:study:v1:fixture-a',raw=JSON.stringify({schemaVersion:1,courseId:'fixture-a',entries:[{lessonId:'one',status:'complete',note:'<private>'}]},null,2);
m.set(study,raw);m.set('uni:study:v1:fixture-b','other');m.set('unrelated','secret');m.set('uni:activity:v1:fixture-a:bad','unknown');
const q={id:'q1',sourceId:'exam',locator:{question:1},type:'mcq',original:{text:'en',options:['a','b']},translation:{text:'fa',options:['ب','الف']}};
const a=createActivityStore(storage,{id:'fixture-a',lessons:[{id:'one'}]},{courseId:'fixture-a',get:id=>id===q.id?q:null},()=> '1');
a.saveAnswer('q1','en',{selection:[1],text:''});
a.addPersonal('one',{type:'descriptive',fa:'fixture',en:'',source:'',answerFa:'',answerEn:'',options:[],correct:null});
const backup=captureBackup(storage,'fixture-a'),snapshot=JSON.stringify([...m]);
assert.equal(backup.entries.length,3);assert.equal(backup.entries.find(e=>e.key===study).value,raw);
assert.ok(!JSON.stringify(backup).includes('secret'));assert.equal(JSON.stringify([...m]),snapshot);
assert.deepEqual(validateBackup(JSON.stringify(backup),'fixture-a'),backup);
assert.throws(()=>validateBackup(backup,'fixture-b'));
assert.throws(()=>validateBackup({...backup,schemaVersion:2},'fixture-a'));
assert.throws(()=>validateBackup({...backup,entries:[...backup.entries,backup.entries[0]]},'fixture-a'));
for(const [key,value] of [['unrelated','{}'],[study,'broken'],['uni:study:v1:fixture-b',raw],['uni:activity:v1:fixture-a:answer:q1:fr','{}'],['uni:legacy:v1:fixture-a','{}'],['uni:activity:v1:fixture-a:answer:q1:en','{"schemaVersion":1,"revisions":[{"signature":"bad","response":{"selection":[0],"text":""}}]}']])assert.throws(()=>validateBackup({...backup,entries:[{key,value}]},'fixture-a'));
assert.equal(backupKeyKind('uni:activity:v1:fixture-a:answer:q_1:fa','fixture-a'),'answer');
console.log('Backup: 15 raw preservation, namespace and validation checks passed');

const makeStorage=(initial=[])=>{
  const data=new Map(initial);return {data,get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
};
const dest=makeStorage([['unrelated','retain'],['uni:study:v1:fixture-b','retain other course']]);
assert.deepEqual(inspectRestore(dest,backup,'fixture-a'),{additions:3,identical:0,conflicts:0});
assert.deepEqual(restoreBackup(dest,backup,'fixture-a'),{added:3,identical:0});
assert.deepEqual(captureBackup(dest,'fixture-a'),backup);
assert.equal(dest.getItem('unrelated'),'retain');assert.equal(dest.getItem('uni:study:v1:fixture-b'),'retain other course');
assert.deepEqual(restoreBackup(dest,backup,'fixture-a'),{added:0,identical:3});
const clash=makeStorage([[study,'existing different']]);
assert.equal(inspectRestore(clash,backup,'fixture-a').conflicts,1);
assert.throws(()=>restoreBackup(clash,backup,'fixture-a'),/conflicts/);assert.equal(clash.data.size,1);assert.equal(clash.getItem(study),'existing different');
const quota=makeStorage([['unrelated','retain']]);let writes=0;const setter=quota.setItem;
quota.setItem=(k,v)=>{if(++writes===2)throw Error('quota');setter(k,v);};
assert.throws(()=>restoreBackup(quota,backup,'fixture-a'),/rolled back/);
assert.deepEqual([...quota.data],[['unrelated','retain']]);
const rollback=makeStorage();writes=0;const setRollback=rollback.setItem;
rollback.setItem=(k,v)=>{if(++writes===2)throw Error('quota');setRollback(k,v);};rollback.removeItem=()=>{throw Error('denied');};
assert.throws(()=>restoreBackup(rollback,backup,'fixture-a'),/rollback could not be verified/);
assert.equal(rollback.data.size,1);
const wrong=makeStorage();
assert.throws(()=>restoreBackup(wrong,backup,'fixture-b'));assert.equal(wrong.data.size,0);
console.log('Restore: 16 additive, idempotent, conflict and rollback checks passed');

// A restore must not accept a study record that the actual study store will reject.
const invalidStudy={...backup,entries:[{key:study,value:JSON.stringify({schemaVersion:1,courseId:'fixture-a',entries:[{lessonId:'bad_id',status:'complete',note:'not loadable'}]})}]};
const untouched=makeStorage();
assert.throws(()=>restoreBackup(untouched,invalidStudy,'fixture-a'),/Invalid backup record/);
assert.equal(untouched.data.size,0);
console.log('Backup: invalid study identity rejected before any write');

const newStudy={...backup,entries:[{key:study,value:JSON.stringify({schemaVersion:1,courseId:'fixture-a',entries:[{lessonId:'one',status:'complete',note:'primary',extraNotes:['extra']}]})}]};const newDest=makeStorage();restoreBackup(newDest,newStudy,'fixture-a');assert.deepEqual(captureBackup(newDest,'fixture-a'),newStudy);
const malformed=JSON.parse(newStudy.entries[0].value);malformed.entries[0].extraNotes=[null];assert.throws(()=>validateBackup({...newStudy,entries:[{key:study,value:JSON.stringify(malformed)}]},'fixture-a'));
console.log('L02D: extra notes backup round trip and invalid notes rejection passed');

const gradeKey='uni:activity:v1:fixture-a:answer:q2:fa',gradeValue=JSON.stringify({schemaVersion:1,revisions:[{signature:JSON.stringify(['exam',{question:2},'descriptive',{text:'fa',options:[]}]),response:{selection:[],text:'response',selfGrade:'partial'}}]});const gradeBackup={...backup,entries:[{key:gradeKey,value:gradeValue}]};const gradeDest=makeStorage();restoreBackup(gradeDest,gradeBackup,'fixture-a');assert.deepEqual(captureBackup(gradeDest,'fixture-a'),gradeBackup);console.log('L02B: self-assessment backup round trip passed');

const structured={...backup,entries:[{key:study,value:JSON.stringify({schemaVersion:1,courseId:'fixture-a',entries:[{lessonId:'one',status:'complete',note:'primary',noteMeta:{place:'p1',updatedAt:'old'},extraNotes:[{text:'detail',place:'p2',updatedAt:'now'}]}]})}]};const structuredDest=makeStorage();restoreBackup(structuredDest,structured,'fixture-a');assert.deepEqual(captureBackup(structuredDest,'fixture-a'),structured);const invalidMeta=JSON.parse(structured.entries[0].value);invalidMeta.entries[0].extraNotes[0].place=null;assert.throws(()=>validateBackup({...structured,entries:[{key:study,value:JSON.stringify(invalidMeta)}]},'fixture-a'));console.log('L02E: structured note backup and invalid metadata passed');

// Attempts are included in private backups; the store test checks a populated round-trip.
assert.equal(backupKeyKind('uni:attempt:v1:fixture-a','fixture-a'),'attempt');assert.equal(backupKeyKind('uni:attempt:v1:fixture-b','fixture-a'),null);

const mediaKey='uni:media:v1:fixture-a',appearanceKey='uni:appearance:v1:fixture-a';const mediaValue=JSON.stringify({schemaVersion:1,courseId:'fixture-a',lastLesson:'one',entries:[{lessonId:'one',pdfId:'doc',pdfRevision:'local:rev',pdfPage:2,audioId:null,audioRevision:null,audioSeconds:0,audioRate:1}]});const transport=makeStorage([[mediaKey,mediaValue],[appearanceKey,'dark']]);const exported=captureBackup(transport,'fixture-a');assert.equal(exported.entries.length,2);const receiver=makeStorage();restoreBackup(receiver,exported,'fixture-a');assert.equal(receiver.getItem(mediaKey),mediaValue);assert.equal(receiver.getItem(appearanceKey),'dark');assert.throws(()=>validateBackup({...exported,entries:[{key:mediaKey,value:mediaValue.replace('"pdfPage":2','"pdfPage":0')}]},'fixture-a'));console.log('Media and appearance state backup preserved; invalid page rejected');
