// Private resume state: selected registered source, exact library revision, requested page/time.
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const rev=v=>v===null||typeof v==='string';
const fields=['pdfId','pdfRevision','pdfPage','audioId','audioRevision','audioSeconds','audioRate','videoId','videoRevision','videoSeconds'];
const defaults=()=>({pdfId:null,pdfRevision:null,pdfPage:1,audioId:null,audioRevision:null,audioSeconds:0,audioRate:1,videoId:null,videoRevision:null,videoSeconds:0});
const valid=e=>object(e)&&id(e.lessonId)&&(e.pdfId===null||id(e.pdfId))&&(e.audioId===null||id(e.audioId))&&rev(e.pdfRevision)&&rev(e.audioRevision)&&Number.isSafeInteger(e.pdfPage)&&e.pdfPage>=1&&Number.isFinite(e.audioSeconds)&&e.audioSeconds>=0&&[0.75,1,1.25,1.5,2].includes(e.audioRate)&&(e.videoId===undefined||e.videoId===null||id(e.videoId))&&(e.videoRevision===undefined||rev(e.videoRevision))&&(e.videoSeconds===undefined||Number.isFinite(e.videoSeconds)&&e.videoSeconds>=0);
export const validMediaState=(d,cid)=>object(d)&&d.schemaVersion===1&&d.courseId===cid&&(d.lastLesson===null||id(d.lastLesson))&&Array.isArray(d.entries)&&d.entries.every(valid)&&new Set(d.entries.map(e=>e.lessonId)).size===d.entries.length;
export function createMediaState(storage,course){
  const cid=course.manifest.id,key='uni:media:v1:'+cid,lessons=new Map(course.manifest.lessons.map(l=>[l.id,l]));
  if(!id(cid))throw Error('Invalid media course');
  const read=()=>{const raw=storage.getItem(key);if(raw===null)return {schemaVersion:1,courseId:cid,lastLesson:null,entries:[]};let d;try{d=JSON.parse(raw);}catch{throw Error('Invalid media state; original retained');}if(!validMediaState(d,cid))throw Error('Invalid media state; original retained');return d;};
  const get=lessonId=>{if(!lessons.has(lessonId))throw Error('Unknown lesson');return {lessonId,...defaults(),...read().entries.find(e=>e.lessonId===lessonId)};};
  const lastLesson=()=>{const l=read().lastLesson;return lessons.has(l)?l:null;};
  const write=d=>storage.setItem(key,JSON.stringify(d));
  function visit(lessonId){if(!lessons.has(lessonId))throw Error('Unknown lesson');const d=read();if(d.lastLesson!==lessonId){d.lastLesson=lessonId;write(d);}}
  function update(lessonId,patch){
    if(!lessons.has(lessonId)||!object(patch)||Object.keys(patch).some(k=>!fields.includes(k)))throw Error('Invalid media update');
    const d=read(),prior=d.entries.find(e=>e.lessonId===lessonId)??{lessonId,...defaults()},e={...prior,...patch},sourceIds=lessons.get(lessonId).sourceIds??[];
    if(!valid(e)||['pdfId','audioId','videoId'].some(k=>Object.hasOwn(patch,k)&&e[k]!==null&&!sourceIds.includes(e[k]))||Object.hasOwn(patch,'videoId')&&e.videoId!==null&&!course.sources.some(s=>s.id===e.videoId&&s.kind==='video'&&s.reviewStatus!=='rejected'))throw Error('Invalid media state');
    if(JSON.stringify(prior)===JSON.stringify(e))return e;
    d.entries=[...d.entries.filter(x=>x.lessonId!==lessonId),e];write(d);return e;
  }
  return {key,get,update,visit,lastLesson};
}
