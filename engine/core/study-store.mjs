// C04: versioned, course-scoped study state; never modifies course data.
const statuses = ['not-started','in-progress','complete'];
const validId = id => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
const string=v=>typeof v==='string';
const metaValid=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&string(v.place)&&string(v.updatedAt);
export const noteRecord=v=>string(v)?{text:v,place:'',updatedAt:''}:v;
export const validStudyEntry=e=>e&&validId(e.lessonId)&&statuses.includes(e.status)&&string(e.note)&&(e.noteMeta===undefined||metaValid(e.noteMeta))&&(e.extraNotes===undefined||Array.isArray(e.extraNotes)&&e.extraNotes.every(n=>string(n)?n.trim():metaValid(n)&&string(n.text)&&n.text.trim()));
export function createStudyStore(storage, manifest) {
  if (!validId(manifest.id) || !Array.isArray(manifest.lessons)) throw Error('Invalid course');
  const ids = new Set(manifest.lessons.map(l => l.id));
  const key = 'uni:study:v1:' + manifest.id;
  const empty = () => ({schemaVersion:1,courseId:manifest.id,entries:[]});
  const validEntry = validStudyEntry;
  function read() {
    const raw = storage.getItem(key);
    if (raw === null) return empty();
    let state;
    try { state = JSON.parse(raw); } catch { throw Error('Invalid stored study state; original retained'); }
    if (!state || state.schemaVersion !== 1 || state.courseId !== manifest.id || !Array.isArray(state.entries) ||
        !state.entries.every(validEntry) || new Set(state.entries.map(e => e.lessonId)).size !== state.entries.length)
      throw Error('Invalid stored study state; original retained');
    return state;
  }
  function get(lessonId) {
    if (!ids.has(lessonId)) throw Error('Unknown lesson');
    return read().entries.find(e => e.lessonId === lessonId) || {lessonId,status:'not-started',note:''};
  }
  function save(lessonId, {status,note,extraNotes,noteMeta}, expected) {
    if (!ids.has(lessonId)) throw Error('Unknown lesson');
    const entry = {lessonId,status,note,...(extraNotes===undefined?{}:{extraNotes}),...(noteMeta===undefined?{}:{noteMeta})};
    if (!validEntry(entry)) throw Error('Invalid study entry');
    const state = read();
    const prior = state.entries.find(e => e.lessonId === lessonId) || {lessonId,status:'not-started',note:''};
    if (expected !== undefined && (!validEntry(expected) || expected.lessonId !== lessonId || expected.status !== prior.status || expected.note !== prior.note || JSON.stringify(expected.extraNotes??[])!==JSON.stringify(prior.extraNotes??[]) || JSON.stringify(expected.noteMeta??null)!==JSON.stringify(prior.noteMeta??null)))
      throw Error('Study state changed; original retained');
    if(extraNotes===undefined&&prior.extraNotes!==undefined)entry.extraNotes=[...prior.extraNotes];
    if(noteMeta===undefined&&prior.noteMeta!==undefined)entry.noteMeta={...prior.noteMeta};
    state.entries = [...state.entries.filter(e => e.lessonId !== lessonId),entry];
    storage.setItem(key,JSON.stringify(state));
    return entry;
  }
  function progress() {
    const entries = read().entries.filter(e => ids.has(e.lessonId));
    const complete = entries.filter(e => e.status === 'complete').length;
    const inProgress = entries.filter(e => e.status === 'in-progress').length;
    return {total:ids.size,complete,inProgress,notStarted:ids.size-complete-inProgress};
  }
  function listNotes(){return manifest.lessons.flatMap(l=>{const e=get(l.id);return [{text:e.note,place:e.noteMeta?.place??'',updatedAt:e.noteMeta?.updatedAt??''},...(e.extraNotes??[]).map(noteRecord)].map((n,i)=>({lessonId:l.id,title:l.title?.fa??l.id,index:i-1,note:n.text,place:n.place,updatedAt:n.updatedAt,expected:e})).filter(n=>n.note.trim());});}
  function editNote(lessonId,index,{text,place},expected,updatedAt=new Date().toISOString()){
    if(!string(text)||!text.trim()||!string(place)||!string(updatedAt)||!expected||expected.lessonId!==lessonId)throw Error('Invalid note edit');
    const entry=get(lessonId),extras=[...(entry.extraNotes??[])],record={text,place,updatedAt};
    if(index===-1)return save(lessonId,{...entry,note:text,noteMeta:{place,updatedAt}},expected);
    if(index===null)extras.push(record);else if(Number.isSafeInteger(index)&&index>=0&&index<extras.length)extras[index]=record;else throw Error('Invalid note index');
    return save(lessonId,{...entry,extraNotes:extras},expected);
  }
  return {key,get,save,progress,listNotes,editNote};
}
