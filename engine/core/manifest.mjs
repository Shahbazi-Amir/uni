// C01: pure course manifest validation, independent of subject and filesystem.
export function validateManifest(value, expectedId) {
  const errors=[];
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const nonempty=v=>typeof v==="string"&&v.trim().length>0;
  const id=v=>typeof v==="string"&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);
  const localized=v=>record(v)&&nonempty(v.fa)&&nonempty(v.en);
  if(!record(value))return {ok:false,errors:["manifest must be an object"]};
  if(value.schemaVersion!==1)errors.push("schemaVersion must be 1");
  if(!id(value.id))errors.push("invalid course id");
  if(expectedId!==undefined&&value.id!==expectedId)errors.push("course id mismatch");
  if(!localized(value.title))errors.push("title.fa and title.en required");
  if(!["draft","verified"].includes(value.status))errors.push("invalid status");
  if(!Array.isArray(value.syllabus))errors.push("syllabus must be an array");
  if(!Array.isArray(value.languages)||value.languages.length!==2||new Set(value.languages).size!==2||!value.languages.includes("fa")||!value.languages.includes("en"))errors.push("languages must contain fa and en exactly once");
  if(typeof value.sourceRegistry!=="string"||!value.sourceRegistry.split("/").every(p=>/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(p))||!value.sourceRegistry.endsWith(".json"))errors.push("sourceRegistry must be a relative JSON path without traversal");
  if(!Array.isArray(value.lessons))errors.push("lessons must be an array");
  else {
    const seen=new Set();
    value.lessons.forEach((lesson,i)=>{
      if(!record(lesson)||!id(lesson.id)||!localized(lesson.title)){errors.push("invalid lesson at "+i);return;}
      if(seen.has(lesson.id))errors.push("duplicate lesson id: "+lesson.id);
      seen.add(lesson.id);
    });
  }
  if(value.practice!==undefined){
    const p=value.practice,lessons=new Set(Array.isArray(value.lessons)?value.lessons.map(l=>l?.id):[]);
    if(!record(p)||!['bank','shuffle'].includes(p.order)||!Array.isArray(p.groups))errors.push("invalid practice configuration");
    else{const seen=new Set();for(const g of p.groups){if(!record(g)||!id(g.id)||seen.has(g.id)||!localized(g.title)||!Array.isArray(g.lessonIds)||!g.lessonIds.length||new Set(g.lessonIds).size!==g.lessonIds.length||g.lessonIds.some(l=>!lessons.has(l)))errors.push("invalid practice group");else seen.add(g.id);}}
  }
  return {ok:errors.length===0,errors};
}
