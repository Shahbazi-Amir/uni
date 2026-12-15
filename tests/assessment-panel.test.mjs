import assert from 'node:assert/strict';
import {bilingualQuestions,answerText,assessmentDocuments,officialOptionKey,gradeSelection,figureAccess,scoreSummary,practiceQuestions} from '../engine/assessment/assessment-panel.mjs';
import {getView,assessmentRoute,renderShell} from '../engine/core/shell.mjs';
const source=(id,kind,publicationStatus='approved')=>({id,kind,title:id,reviewStatus:'verified',publicationStatus,rightsEvidence:'fixture'});
const course={manifest:{id:'fixture',title:{fa:'fixture',en:'fixture'},status:'draft',lessons:[],assessments:[{id:'exam-1',kind:'exam',sourceId:'exam',solutionSourceId:'solution',questionIds:['q']}]},sources:[source('exam','exam'),source('solution','solution'),source('other','slide'),source('link','exam','link_only')]};
const q={id:'q',sourceId:'exam',publicationStatus:'approved',original:{text:'  fixture  '},translation:{text:'fixture',reviewStatus:'verified'},officialSolution:{status:'verified',sourceId:'solution',text:'English fixture',translation:'Persian fixture'}};
assert.equal(bilingualQuestions(course,[q]).length,1);
for(const variant of [{...q,publicationStatus:'pending'},{...q,sourceId:'link'},{...q,sourceId:'unknown'},{...q,translation:{...q.translation,reviewStatus:'pending'}},{...q,translation:{...q.translation,text:null}}])assert.equal(bilingualQuestions(course,[variant]).length,0);
assert.equal(answerText(course,q,'en'),'English fixture');assert.equal(answerText(course,q,'fa'),'Persian fixture');
assert.equal(answerText(course,{...q,officialSolution:{...q.officialSolution,status:'not_found'}},'en'),null);
assert.equal(answerText(course,{...q,officialSolution:{...q.officialSolution,translation:null}},'fa'),null);
assert.equal(answerText({...course,sources:course.sources.map(s=>s.id==='solution'?{...s,publicationStatus:'link_only'}:s)},q,'en'),null);
assert.deepEqual(assessmentDocuments(course,course.manifest.assessments[0],[q]).solution.map(s=>s.id),['solution']);
assert.equal(assessmentDocuments(course,{sourceId:'exam',solutionSourceId:'other'},[]).solution.length,0);
assert.equal(getView(course,assessmentRoute('fixture','exam-1')).assessment.id,'exam-1');
assert.equal(getView(course,assessmentRoute('another','exam-1')).assessment,null);
assert.match(renderShell(course,assessmentRoute('fixture','exam-1')),/آزمون‌ها/);
assert.equal((renderShell(course,assessmentRoute('fixture','exam-1')).match(/aria-current="page"/g)||[]).length,1);
console.log('A02: 17 policy, answer, document and navigation assertions passed');

const choice={...q,type:'mcq',original:{...q.original,options:['A','B']},translation:{...q.translation,options:['ب','الف']},officialSolution:{...q.officialSolution,optionIndices:{en:[1],fa:[0]}}};
assert.deepEqual(officialOptionKey(course,choice,'en'),[1]);
assert.deepEqual(officialOptionKey(course,choice,'fa'),[0]);
assert.equal(gradeSelection([1],[1]),true);assert.equal(gradeSelection([1],[0]),false);assert.equal(gradeSelection([1],[]),null);
assert.equal(gradeSelection([0,2],[2,0]),true);assert.equal(gradeSelection([0,2],[0]),false);assert.equal(gradeSelection([0,2],[0,2,1]),false);
assert.equal(gradeSelection([0,2],[0,0]),false);assert.equal(gradeSelection(null,[0]),null);
for(const optionIndices of [{en:[0,1]},{en:[2]},{en:[-1]},{en:[0,0]},{en:['1']},{en:[]},{fa:[2]},{en:null}])assert.equal(officialOptionKey(course,{...choice,officialSolution:{...choice.officialSolution,optionIndices}},'en'),null);
assert.equal(officialOptionKey(course,{...choice,publicationStatus:'pending'},'en'),null);
assert.equal(officialOptionKey(course,{...choice,translation:{...choice.translation,reviewStatus:'pending'}},'en'),null);
assert.equal(officialOptionKey(course,{...choice,officialSolution:{...choice.officialSolution,status:'not_verified'}},'en'),null);
assert.equal(officialOptionKey({...course,sources:course.sources.map(s=>s.id==='solution'?{...s,publicationStatus:'link_only'}:s)},choice,'en'),null);
assert.equal(officialOptionKey(course,{...choice,officialSolution:{...choice.officialSolution,optionIndices:{fa:[0]}}},'en'),null);
assert.deepEqual(officialOptionKey(course,{...choice,type:'multi',officialSolution:{...choice.officialSolution,optionIndices:{en:[0,1]}}},'en'),[0,1]);
console.log('L02: explicit per-language keys, single/multi exact match, missing/unapproved/malformed key checks passed');

const fc={...course,sources:[...course.sources,{...source('figure','figure'),parentSourceId:'exam',assetPath:'public-assets/figures/one.png'}]};
const ref={sourceId:'figure',locator:{page:1},caption:{fa:'fixture',en:'fixture'}},base='http://127.0.0.1:8765/courses/fixture/';
assert.equal(figureAccess(fc,q,ref,base),base+'public-assets/figures/one.png');
for(const variant of [{...ref,sourceId:'missing'},{...ref,locator:{}},{...ref,caption:{en:'',fa:'fixture'}},'public-assets/figure.png'])assert.equal(figureAccess(fc,q,variant,base),null);
for(const variant of [{publicationStatus:'pending'},{reviewStatus:'pending'},{rightsEvidence:''},{parentSourceId:'solution'},{assetPath:'public-assets/../one.png'},{assetPath:'https://example.invalid/one.png'},{assetPath:'public-assets/one.svg'},{kind:'slide'}])assert.equal(figureAccess({...fc,sources:fc.sources.map(s=>s.id==='figure'?{...s,...variant}:s)},q,ref,base),null);
assert.equal(figureAccess(fc,{...q,publicationStatus:'pending'},ref,base),null);
assert.equal(figureAccess(fc,q,ref,'file:///tmp/fixture/'),null);
assert.equal(figureAccess(fc,q,ref,base,true),null);
assert.equal(figureAccess({...fc,sources:[...fc.sources,{...fc.sources.at(-1),id:'conflict',publicationStatus:'prohibited'}]},q,ref,base),null);
console.log('L02: raster figure access, provenance, unsafe paths and rights checks passed');

const scored={...choice,id:'one',points:3,lessonIds:['l1','l2']},unkeyed={...choice,id:'two',points:5,lessonIds:['l2'],officialSolution:{...choice.officialSolution,optionIndices:{}}};
const b={all:()=>[scored,unkeyed]};assert.deepEqual(practiceQuestions(course,b,['l1','l2']).map(q=>q.id),['one','two']);assert.equal(practiceQuestions(course,b,[]).length,0);
const summary=scoreSummary(course,[scored,unkeyed],'en',id=>({selection:[1],text:''}));assert.deepEqual(summary,{total:2,answered:2,keyed:1,correct:1,incorrect:0,unansweredKeyed:0,ungraded:1,unreadable:0,pointsEarned:3,pointsPossible:3,selfReviewed:0});assert.equal(scoreSummary(course,[scored],'en',()=>{throw Error('corrupt')}).unreadable,1);console.log('L02B: deduplicated lesson practice, keyed score denominator and unreadable responses passed');

const unreadableScore=scoreSummary(course,[scored],'en',()=>{throw Error('corrupt')});assert.equal(unreadableScore.keyed,1);assert.equal(unreadableScore.pointsPossible,3);assert.equal(unreadableScore.unreadable,1);console.log('L02B: unreadable response retains score denominator');

assert.deepEqual(practiceQuestions(course,b,['l2'],{limit:1}).map(q=>q.id),['one']);assert.equal(practiceQuestions(course,b,['l2'],{type:'descriptive'}).length,0);assert.throws(()=>practiceQuestions(course,b,['l2'],{limit:0}));console.log('L02B: practice filters and limit validated');
