import assert from 'node:assert/strict';
import {createStudyStore} from '../engine/core/study-store.mjs';
const map = new Map();
const storage = {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
const manifest = id => ({id,lessons:[{id:'same'},{id:'other'}]});
const a = createStudyStore(storage,manifest('fixture-a'));
const b = createStudyStore(storage,manifest('fixture-b'));
const cases = [
  () => assert.notEqual(a.key,b.key),
  () => assert.deepEqual(a.get('same'),{lessonId:'same',status:'not-started',note:''}),
  () => {a.save('same',{status:'complete',note:'<test> فارسی'});assert.equal(a.get('same').note,'<test> فارسی');},
  () => assert.equal(b.get('same').note,''),
  () => assert.equal(createStudyStore(storage,manifest('fixture-a')).get('same').status,'complete'),
  () => {a.save('other',{status:'in-progress',note:'second'});assert.equal(a.get('same').status,'complete');},
  () => assert.deepEqual(a.progress(),{total:2,complete:1,inProgress:1,notStarted:0}),
  () => assert.throws(()=>a.save('unknown',{status:'complete',note:''}),/Unknown lesson/),
  () => assert.throws(()=>a.save('same',{status:'unknown',note:''}),/Invalid study entry/),
  () => assert.throws(()=>a.save('same',{status:'complete',note:4}),/Invalid study entry/),
  () => {const old=map.get(a.key);map.set(a.key,'broken');assert.throws(()=>a.save('same',{status:'complete',note:''}),/original retained/);assert.equal(map.get(a.key),'broken');map.set(a.key,old);},
  () => {const old=map.get(a.key);map.set(a.key,JSON.stringify({schemaVersion:2,courseId:'fixture-a',entries:[]}));assert.throws(()=>a.progress(),/original retained/);map.set(a.key,old);},
  () => {const old=map.get(a.key);const data=JSON.parse(old);data.entries.push(data.entries[0]);map.set(a.key,JSON.stringify(data));assert.throws(()=>a.get('same'),/original retained/);map.set(a.key,old);},
  () => {const reduced=createStudyStore(storage,{id:'fixture-a',lessons:[{id:'same'}]});reduced.save('same',{status:'complete',note:'updated'});assert.equal(a.get('other').note,'second');assert.equal(reduced.progress().total,1);},
  () => {const fail=createStudyStore({getItem:()=>null,setItem:()=>{throw Error('quota');}},manifest('fixture-a'));assert.throws(()=>fail.save('same',{status:'complete',note:''}),/quota/);},
  () => assert.throws(()=>createStudyStore(storage,manifest('../bad')),/Invalid course/)
];
cases.forEach(fn=>fn());console.log(`${cases.length} study-store unit tests passed`);

const before=a.get('same');
const second=createStudyStore(storage,manifest('fixture-a'));
second.save('same',{status:'in-progress',note:'newer tab'},before);
assert.throws(()=>a.save('same',{status:'complete',note:'stale tab'},before),/Study state changed/);
assert.equal(a.get('same').note,'newer tab');
const updated=a.save('same',{status:'complete',note:'resolved'},a.get('same'));
second.save('other',{status:'complete',note:'different lesson'});
a.save('same',{status:'complete',note:'next edit'},updated);
assert.equal(a.get('other').note,'different lesson');
assert.equal(a.get('same').note,'next edit');
console.log('Study: stale form conflict, explicit retry, different lesson preservation passed');

const baseNote=a.get('same');a.save('same',{status:'complete',note:'primary',extraNotes:['another','<private>']},baseNote);assert.deepEqual(a.listNotes().filter(n=>n.lessonId==='same').map(n=>n.note),['primary','another','<private>']);assert.throws(()=>a.save('same',{status:'complete',note:'bad',extraNotes:[null]}));a.save('same',{status:'complete',note:'edited'});assert.deepEqual(a.get('same').extraNotes,['another','<private>']);assert.equal(b.listNotes().length,0);console.log('L02D: multiple notes, existing note compatibility and isolation passed');

const snapshot=a.get('same');a.editNote('same',null,{text:'center',place:'page 3'},snapshot,'2026-12-15');const center=a.listNotes().find(n=>n.note==='center');assert.equal(center.place,'page 3');assert.equal(center.updatedAt,'2026-12-15');assert.throws(()=>a.editNote('same',center.index,{text:'stale',place:''},snapshot),/Study state changed/);a.editNote('same',center.index,{text:'edited center',place:'page 4'},center.expected,'later');assert.equal(a.listNotes().find(n=>n.note==='edited center').place,'page 4');a.editNote('same',-1,{text:'primary updated',place:'lecture'},a.get('same'),'now');assert.equal(a.get('same').noteMeta.place,'lecture');assert.equal(b.listNotes().length,0);console.log('L02E: structured notes, center edits, metadata and stale conflict passed');
