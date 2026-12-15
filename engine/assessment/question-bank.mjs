// A01: one immutable course-scoped question bank. No content generation.
import {validateManifest} from '../core/manifest.mjs';
import {validateSourceRegistry,validateSourceLinks} from '../core/course-loader.mjs';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v);
const review=v=>['pending','verified','rejected'].includes(v);
const publication=v=>['pending','approved','link_only','prohibited'].includes(v);
const locator=v=>object(v)&&((Number.isSafeInteger(v.page)&&v.page>0)||text(v.page)||(Number.isSafeInteger(v.question)&&v.question>0)||text(v.question));
const approved=s=>s?.reviewStatus==='verified'&&s.publicationStatus==='approved'&&text(s.rightsEvidence);
export const localStudySource=(course,s)=>course.privateLocal===true&&course.manifest.id.startsWith('local-')&&s?.publicationStatus==='prohibited'&&s.reviewStatus==='pending'&&text(s.localFilename)&&s.assetPath==null&&s.url==null;
const localPage=(s,p)=>Number.isSafeInteger(p)&&p>=1&&Number.isSafeInteger(s?.localPageCount)&&p<=s.localPageCount;
export const localStudyQuestion=(course,q)=>q.publicationStatus==='prohibited'&&q.localReview?.original===true&&localStudySource(course,course.sources.find(s=>s.id===q.sourceId));
export const localStudySolution=(course,q)=>localStudyQuestion(course,q)&&q.localReview?.solution===true&&localStudySource(course,course.sources.find(s=>s.id===q.officialSolution.sourceId));
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
// Option keys are explicit zero-based indices for each language; never infer translation order.
export const choiceTypes=Object.freeze(['mcq','multi','tf']);
export function optionText(opt){return typeof opt==='string'&&text(opt)?opt:object(opt)&&text(opt.text)?[opt.label,opt.text].filter(x=>typeof x==='string'&&x.length).join(' '):null;}
export function validOptionKey(q,lang,key){
  const options=lang==='en'?q.original?.options:lang==='fa'?q.translation?.options:null;
  return choiceTypes.includes(q.type)&&Array.isArray(options)&&options.length>0&&options.every(o=>optionText(o)!==null)&&Array.isArray(key)&&key.length>0&&(q.type==='multi'||key.length===1)&&new Set(key).size===key.length&&key.every(i=>Number.isSafeInteger(i)&&i>=0&&i<options.length);
}
export const figureAssetPath=p=>typeof p==='string'&&/^public-assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:png|jpe?g)$/i.test(p);
export function validFigureRef(ref,sources,parentId){
  if(!object(ref)||!id(ref.sourceId)||!locator(ref.locator))return false;
  const figure=sources.find(s=>s.id===ref.sourceId);
  return figure?.kind==='figure'&&figure.parentSourceId===parentId&&figure.id!==parentId&&
    (ref.caption===undefined||(object(ref.caption)&&Object.keys(ref.caption).every(k=>['en','fa'].includes(k)&&text(ref.caption[k]))));
}
export function createQuestionBank(course,records) {
  const {manifest,sources}=course;
  for(const result of [validateManifest(manifest),validateSourceRegistry(sources)])if(!result.ok)throw Error(result.errors.join('; '));
  const links=validateSourceLinks(manifest,sources);if(!links.ok)throw Error(links.errors.join('; '));
  if(!Array.isArray(records))throw Error('Question registry must be an array');
  const sourceMap=new Map(sources.map(s=>[s.id,s])),lessonMap=new Map(manifest.lessons.map(l=>[l.id,l])),bank=new Map(),origins=new Set();
  const require=(ok,label)=>{if(!ok)throw Error(label);};
  const refs=(values,lookup,label)=>{require(Array.isArray(values),label+' must be an array');require(new Set(values).size===values.length,label+' duplicate reference');for(const v of values)require(lookup.has(v),label+' unknown reference: '+v);};
  for(const q of records){
    require(object(q)&&id(q.id)&&!bank.has(q.id),'Invalid or duplicate question id');
    const at=q.id+': ',source=sourceMap.get(q.sourceId);
    require(source&&source.reviewStatus!=='rejected',at+'invalid source');
    require(locator(q.locator),at+'original locator required');
    const local=localStudySource(course,source);
    if(local){
      require(['exam','exercise'].includes(source.kind)&&localPage(source,q.locator.page)&&text(q.locator.question)&&q.publicationStatus==='prohibited'&&object(q.localReview)&&typeof q.localReview.original==='boolean'&&typeof q.localReview.solution==='boolean',at+'private source, locator or review invalid');
      require(q.translation?.reviewStatus!=='verified'||q.localReview.original,at+'review original first');
      require(object(q.localReview.draft)&&q.localReview.draft.id===q.id&&q.localReview.draft.sourceId===q.sourceId,at+'private draft identity mismatch');
      require(['mcq','multi','tf','descriptive'].includes(q.type),at+'private question type invalid');
    }else require(q.localReview===undefined,at+'private review outside private context');
    const key=JSON.stringify([q.sourceId,q.locator.page??null,q.locator.question??null]);require(!origins.has(key),at+'duplicate original locator');origins.add(key);
    require(text(q.type)&&(q.points===null||(Number.isFinite(q.points)&&q.points>=0)),at+'type/points invalid');
    require(object(q.original)&&q.original.language==='en'&&(text(q.original.text)||q.original.text===null)&&Array.isArray(q.original.options)&&Array.isArray(q.original.figures),at+'original invalid');
    require(object(q.translation)&&q.translation.language==='fa'&&(text(q.translation.text)||q.translation.text===null)&&Array.isArray(q.translation.options)&&review(q.translation.reviewStatus),at+'translation invalid');
    require(q.translation.reviewStatus!=='verified'||(text(q.translation.text)&&text(q.original.text)),at+'verified translation incomplete');
    if(local){
      require(text(q.original.text)&&q.original.options.every(text)&&q.translation.options.every(text),at+'private original text/options required');
      require(choiceTypes.includes(q.type)?q.original.options.length>=2&&(q.type!=='tf'||q.original.options.length===2):q.original.options.length===0&&q.translation.options.length===0,at+'private options/type mismatch');
      require(q.translation.reviewStatus!=='verified'||q.translation.options.length===q.original.options.length,at+'translation option count mismatch');
    }
    for(const content of [q.original,q.translation])require(content.formula==null||text(content.formula),at+'invalid formula text');
    // String keys from the legacy archive are retained, never treated as image paths.
    const figureRefs=(figures,parent,label)=>{
      require(Array.isArray(figures),at+label+' must be an array');
      for(const ref of figures)if(object(ref)&&Object.hasOwn(ref,'sourceId'))require(validFigureRef(ref,sources,parent),at+'invalid '+label+' reference');
    };
    figureRefs(q.original.figures,q.sourceId,'question figure');
    require(publication(q.publicationStatus),at+'publication invalid');
    require(q.publicationStatus!=='approved'||approved(source),at+'original publication rights missing');
    const sol=q.officialSolution;
    require(object(sol)&&['not_verified','not_found','verified'].includes(sol.status),at+'official status invalid');
    if(sol.status==='verified'){
      const ss=sourceMap.get(sol.sourceId);require((ss?.reviewStatus==='verified'||localStudySolution(course,q))&&['solution','solutions','answer-key','answer_key','official-solution'].includes(ss.kind)&&locator(sol.locator),at+'official source/locator invalid');
      if(local)require(localStudySolution(course,q)&&ss.kind==='solution'&&localPage(ss,sol.locator.page)&&text(sol.locator.question)&&text(sol.text)&&course.manifest.assessments?.some(a=>a.sourceId===q.sourceId&&a.solutionSourceId===ss.id),at+'private official witness or link missing');
      require(sol.text==null||text(sol.text),at+'official text invalid');
      require(sol.translation==null||text(sol.translation),at+'official translation invalid');
      if(sol.formulas!==undefined)require(object(sol.formulas)&&Object.keys(sol.formulas).length>0&&Object.entries(sol.formulas).every(([lang,value])=>['en','fa'].includes(lang)&&text(value)),at+'invalid official formulas');
      if(sol.figures!==undefined)figureRefs(sol.figures,sol.sourceId,'solution figure');
      if(sol.optionIndices!==undefined){
        require(object(sol.optionIndices)&&Object.keys(sol.optionIndices).length>0&&Object.entries(sol.optionIndices).every(([lang,key])=>validOptionKey(q,lang,key)),at+'invalid official option indices');
      }
      require(q.publicationStatus!=='approved'||(sol.text==null&&sol.translation==null&&sol.optionIndices===undefined&&sol.formulas===undefined&&sol.figures===undefined)||approved(ss),at+'official publication rights missing');
    }else{require((sol.sourceId==null||sourceMap.has(sol.sourceId))&&sol.text==null&&sol.translation==null&&sol.optionIndices===undefined&&sol.formulas===undefined&&sol.figures===undefined,at+'unverified official answer must not contain answer text');}
    if(local)require(q.localReview.solution===(sol.status==='verified'),at+'solution review mismatch');
    const exp=q.educationalExplanation;
    require(object(exp)&&(exp.text===null||text(exp.text))&&review(exp.reviewStatus),at+'explanation invalid');
    require(exp.text===null||text(exp.origin),at+'explanation origin required');
    refs(q.lessonIds,lessonMap,at+'lessons');
    const evidence=q.lessonEvidence??[];require(Array.isArray(evidence),at+'lesson evidence invalid');
    const witnessed=new Set();
    for(const e of evidence){
      require(object(e)&&q.lessonIds.includes(e.lessonId),at+'evidence lesson mismatch');
      const s=sourceMap.get(e.sourceId),l=lessonMap.get(e.lessonId);
      require((s?.reviewStatus==='verified'||local&&q.localReview.original&&localStudySource(course,s)&&localPage(s,e.locator?.page)&&text(e.excerpt)&&e.reviewed===true)&&['slide','slides'].includes(s.kind)&&l.sourceIds?.includes(s.id)&&locator(e.locator),at+'slide evidence invalid');witnessed.add(e.lessonId);
    }
    require(q.lessonIds.every(l=>witnessed.has(l)),at+'lesson assignment lacks slide evidence');
    bank.set(q.id,freeze(structuredClone(q)));
  }
  const groups=new Map();const assessments=manifest.assessments??[];require(Array.isArray(assessments),'Invalid assessments');
  for(const a of assessments){
    require(object(a)&&id(a.id)&&!groups.has(a.id)&&['exam','exercise'].includes(a.kind),'Invalid or duplicate assessment');
    require(sourceMap.has(a.sourceId),'Unknown assessment source');
    if(course.privateLocal===true){require(localStudySource(course,sourceMap.get(a.sourceId))&&sourceMap.get(a.sourceId).kind===a.kind,'Invalid private assessment source');if(a.solutionSourceId!=null)require(localStudySource(course,sourceMap.get(a.solutionSourceId))&&sourceMap.get(a.solutionSourceId).kind==='solution','Invalid private solution link');}refs(a.questionIds,bank,'Assessment '+a.id);
    require(a.navigation===undefined||(a.navigation==='resource'&&a.kind==='exercise'&&a.questionIds.length===0),'Invalid resource-only assessment navigation');
    require(a.navigationTitle===undefined||text(a.navigationTitle),'Invalid assessment navigation title');
    require(a.questionIds.every(q=>bank.get(q).sourceId===a.sourceId),'Assessment source mismatch');groups.set(a.id,freeze(structuredClone(a.questionIds)));
  }
  const all=Object.freeze([...bank.values()]);
  return Object.freeze({courseId:manifest.id,size:all.length,all:()=>all,get:q=>bank.get(q),forLesson:l=>Object.freeze(all.filter(q=>q.lessonIds.includes(l))),forAssessment:a=>Object.freeze((groups.get(a)??[]).map(q=>bank.get(q)))});
}
export async function loadQuestionBank(course,readJson){return createQuestionBank(course,await readJson('questions/registry.json'));}
