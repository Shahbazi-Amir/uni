// I01: validate a supplied course and optionally stage a local draft; no Git/network operations.
import {lstat,realpath,readFile,mkdir,writeFile,copyFile,unlink,rmdir} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,join,relative,isAbsolute,sep} from 'node:path';
import {loadCourse} from '../core/course-loader.mjs';
import {loadQuestionBank,figureAssetPath} from '../assessment/question-bank.mjs';
import {timelineFor} from '../media/audio-panel.mjs';
const segment=/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
const asset=/^public-assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:pdf|mp3|m4a|wav|ogg|flac|webm)$/i;
const slides=['slide','slides'];
const pdfKinds=[...slides,'note','notes'];
const solutionKinds=['solution','solutions','answer-key','answer_key','official-solution'];
const approved=s=>s.reviewStatus==='verified'&&s.publicationStatus==='approved'&&typeof s.rightsEvidence==='string'&&s.rightsEvidence.trim();
const parts=path=>{if(typeof path!=='string'||!path.split('/').every(p=>segment.test(p)))throw Error('Unsafe relative path');return path.split('/');};
async function directory(path){const full=resolve(path),stat=await lstat(full);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Expected real directory');return realpath(full);}
async function containedFile(root,path){
  const names=parts(path);let current=root;
  for(const [i,name] of names.entries()){
    current=join(current,name);const stat=await lstat(current);
    if(stat.isSymbolicLink()||(i===names.length-1?!stat.isFile():!stat.isDirectory()))throw Error('Unsafe or nonregular path: '+path);
  }
  const actual=await realpath(current),rel=relative(root,actual);
  if(!rel||rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw Error('Path outside course');
  return actual;
}
async function inspect(input){
  const root=await directory(input),jsonFiles=new Map(),assets=new Map();
  const readJson=async path=>{
    if(path!=='course.json'&&path!=='questions/registry.json'&&!(typeof path==='string'&&path.startsWith('sources/')&&path.endsWith('.json')))throw Error('Unexpected metadata path');
    const bytes=await readFile(await containedFile(root,path));jsonFiles.set(path,bytes);return JSON.parse(bytes.toString('utf8'));
  };
  const course=await loadCourse(readJson);const {manifest,sources}=course;
  if(!manifest.sourceRegistry.startsWith('sources/'))throw Error('Source registry must be under sources/');
  const bank=await loadQuestionBank(course,readJson),map=new Map(sources.map(s=>[s.id,s]));
  for(const s of sources){
    if(s.assetPath!=null){
      if(typeof s.assetPath!=='string'||(s.kind==='figure'?!figureAssetPath(s.assetPath):!asset.test(s.assetPath)))throw Error('Unsafe or unsupported asset path: '+s.id);
      if(!approved(s))throw Error('Asset requires verified approved source and rights evidence: '+s.id);
      if(sources.some(x=>x.assetPath===s.assetPath&&!approved(x)))throw Error('Conflicting asset permissions: '+s.id);
      if([...pdfKinds,'exam','exercise',...solutionKinds].includes(s.kind)&&!/\.pdf$/i.test(s.assetPath))throw Error('Document asset must be PDF: '+s.id);
      if(['audio','podcast'].includes(s.kind)&&!/\.(?:mp3|m4a|wav|ogg|flac|webm)$/i.test(s.assetPath))throw Error('Audio asset extension required: '+s.id);
      if(s.kind==='figure'){
        const parent=map.get(s.parentSourceId);
        if(!parent||parent.id===s.id||!approved(parent)||!['exam','exercise',...solutionKinds].includes(parent.kind))throw Error('Figure needs an approved assessment/solution parent: '+s.id);
        if(sources.some(x=>x.assetPath===s.assetPath&&(x.kind!=='figure'||x.parentSourceId!==s.parentSourceId||!approved(x))))throw Error('Conflicting figure asset permissions: '+s.id);
      }
      assets.set(s.assetPath,await containedFile(root,s.assetPath));
    }
    if(s.timeline!==undefined){
      if(!['audio','podcast'].includes(s.kind))throw Error('Timeline must belong to audio: '+s.id);
      const lessons=manifest.lessons.filter(l=>l.sourceIds?.includes(s.id));if(!lessons.length)throw Error('Timeline without linked lesson: '+s.id);
      for(const lesson of lessons){const pdfIds=(lesson.sourceIds??[]).filter(id=>pdfKinds.includes(map.get(id)?.kind)&&map.get(id)?.reviewStatus!=='rejected');timelineFor(s,pdfIds);}
    }
  }
  for(const a of manifest.assessments??[]){
    if(a.solutionSourceId!=null){const solution=map.get(a.solutionSourceId);if(!solution||solution.reviewStatus!=='verified'||!solutionKinds.includes(solution.kind))throw Error('Invalid assessment solution source: '+a.id);}
  }
  const warnings=[];
  if(!manifest.syllabus.length)warnings.push('Syllabus is empty');
  if(!manifest.lessons.length)warnings.push('Lesson list is empty');
  if(!sources.length)warnings.push('Source registry is empty');
  if(!bank.size)warnings.push('Question registry is empty');
  for(const l of manifest.lessons)if(!(l.sourceIds??[]).some(id=>slides.includes(map.get(id)?.kind)&&map.get(id)?.reviewStatus==='verified'))warnings.push('Verified slide evidence missing: '+l.id);
  const pending=sources.filter(s=>s.reviewStatus!=='verified'||s.publicationStatus!=='approved').length;
  if(pending)warnings.push(pending+' source records require review or are not approved for full publication');
  return {root,jsonFiles,assets,report:{courseId:manifest.id,manifestStatus:manifest.status,structurallyValid:true,lessons:manifest.lessons.length,syllabusEntries:manifest.syllabus.length,sources:sources.length,questions:bank.size,assessments:(manifest.assessments??[]).length,files:jsonFiles.size+assets.size,warnings,publicationApproved:false}};
}
export async function inspectCourse(input){return (await inspect(input)).report;}
export async function stageCourse(input,workspace){
  const data=await inspect(input);
  if(data.report.manifestStatus!=='draft')throw Error('Staging requires an explicit draft manifest');
  let parent=await directory(workspace);
  for(const name of ['local','course-imports','courses']){const next=join(parent,name);try{await mkdir(next);}catch(e){if(e.code!=='EEXIST')throw e;}parent=await directory(next);}
  const destination=join(parent,data.report.courseId);await mkdir(destination); // exclusive, never replace an existing course
  const written=[],created=[destination];
  const target=async path=>{const names=parts(path),name=names.pop();let dir=destination;for(const part of names){const next=join(dir,part);try{await mkdir(next);created.push(next);}catch(e){if(e.code!=='EEXIST')throw e;}dir=await directory(next);}return join(dir,name);};
  try{
    // Manifest last: a partially staged directory cannot be opened as a course.
    for(const [path,bytes] of data.jsonFiles)if(path!=='course.json'){const out=await target(path);await writeFile(out,bytes,{flag:'wx'});written.push(out);}
    for(const [path,src] of data.assets){const out=await target(path);await copyFile(src,out,constants.COPYFILE_EXCL);written.push(out);}
    const manifest=await target('course.json');await writeFile(manifest,data.jsonFiles.get('course.json'),{flag:'wx'});written.push(manifest);
    const checked=await inspectCourse(destination);return {...checked,stagedAt:destination};
  }catch(e){for(const path of written.reverse())await unlink(path).catch(()=>{});for(const path of created.reverse())await rmdir(path).catch(()=>{});throw e;}
}
