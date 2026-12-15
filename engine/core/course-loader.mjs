// C02: metadata and reference validation; no publication or private file access.
import {validateManifest} from "./manifest.mjs";
export function validateSourceRegistry(value) {
  const errors=[];
  const nonempty=v=>typeof v==="string"&&v.trim().length>0;
  const ids=new Set();
  if(!Array.isArray(value))return {ok:false,errors:["source registry must be an array"]};
  value.forEach((source,i)=>{
    const at="source["+i+"]";
    if(!source||typeof source!=="object"||Array.isArray(source)){errors.push(at+": invalid record");return;}
    if(typeof source.id!=="string"||!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(source.id)){errors.push(at+": invalid id");}
    else if(ids.has(source.id)){errors.push(at+": duplicate id "+source.id);}
    else ids.add(source.id);
    if(!["pending","verified","rejected"].includes(source.reviewStatus))errors.push(at+": invalid review status");
    if(!["pending","link_only","approved","prohibited"].includes(source.publicationStatus))errors.push(at+": invalid publication status");
    const webUrl=typeof source.url==="string"&&/^https?:\/\/[^/\s?#\\]+(?:[/?#][^\s\\]*)?$/i.test(source.url);
    if(source.url!==null&&source.url!==undefined&&source.url!==""&&!webUrl)errors.push(at+": invalid public URL");
    if(source.reviewStatus==="verified"&&(!nonempty(source.title)||!nonempty(source.institution)||!nonempty(source.kind)||!webUrl))errors.push(at+": verified metadata incomplete");
    if(source.publicationStatus==="approved"&&!nonempty(source.rightsEvidence))errors.push(at+": missing rights evidence");
    if(source.publicationStatus==="link_only"&&!webUrl)errors.push(at+": missing public URL");
  });
  return {ok:errors.length===0,errors};
}
export function validateSourceLinks(manifest, sources) {
  const errors=[];
  const ids=new Set(sources.map(s=>s.id));
  const check=(item,where)=>{
    if(!item||typeof item!=="object"||!Object.prototype.hasOwnProperty.call(item,"sourceIds"))return;
    if(!Array.isArray(item.sourceIds)){errors.push(where+": sourceIds must be an array");return;}
    const seen=new Set();
    for(const id of item.sourceIds){
      if(typeof id!=="string"||!ids.has(id))errors.push(where+": unknown source id");
      else if(seen.has(id))errors.push(where+": duplicate source reference "+id);
      seen.add(id);
    }
  };
  manifest.lessons.forEach((item,i)=>check(item,"lesson["+i+"]"));
  manifest.syllabus.forEach((item,i)=>check(item,"syllabus["+i+"]"));
  return {ok:errors.length===0,errors};
}
export async function loadCourse(readJson, expectedId) {
  if(typeof readJson!=="function")throw new TypeError("course reader required");
  const read=async path=>{
    try{return await readJson(path);}
    catch(e){throw new Error("Cannot read "+path,{cause:e});}
  };
  const manifest=await read("course.json");
  const m=validateManifest(manifest,expectedId);
  if(!m.ok)throw new Error("Invalid manifest: "+m.errors.join("; "));
  const sources=await read(manifest.sourceRegistry);
  const r=validateSourceRegistry(sources);
  if(!r.ok)throw new Error("Invalid source registry: "+r.errors.join("; "));
  const l=validateSourceLinks(manifest,sources);
  if(!l.ok)throw new Error("Invalid source links: "+l.errors.join("; "));
  return {manifest,sources};
}
