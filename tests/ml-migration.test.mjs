// L01: migration is a conservative, lossless draft; no fixture may authorize publication.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildMlDraft} from '../engine/import/ml-migration.mjs';
import {localCandidates} from '../engine/media/media-library.mjs';
import {createQuestionBank} from '../engine/assessment/question-bank.mjs';
import {inspectLegacyBackup} from '../engine/import/legacy-activity.mjs';
import {restoreBackup,captureBackup} from '../engine/core/private-backup.mjs';
import {createActivityStore} from '../engine/core/activity-store.mjs';
import {createStudyStore} from '../engine/core/study-store.mjs';
function check(ok,label){if(!ok)throw Error(label);}
function reject(fn,label){let failed=false;try{fn();}catch{failed=true;}check(failed,label);}
function verifyMigration(html,sha){
  const d=buildMlDraft(html,sha),data=d.legacyData,bank=createQuestionBank({manifest:d.manifest,sources:d.sources},d.questions);
  check(bank.size===116&&d.questions.length===116,'Bank size');
  check(d.manifest.lessons.length===13&&d.manifest.assessments.length===15,'Lesson/group count');
  check(d.manifest.assessments.filter(a=>a.kind==='exam'&&a.navigation!=='resource').length===6,'Exam navigation count');
  check(d.manifest.assessments.filter(a=>a.kind==='exercise'&&a.navigation!=='resource').length===2,'Exercise navigation count');
  check(d.manifest.assessments.filter(a=>a.navigation==='resource'&&a.questionIds.length===0).length===7,'Resource-only groups preserved');
  check(d.report.references===200&&d.report.broken===0&&d.report.excludedRetained===5,'Reference counts');
  let legacyFormulas=0,legacyQuestionFigures=0,legacySolutionFigures=0;
  for(const [id,q] of Object.entries(data.questionBank)){
    const r=bank.get(id);check(r&&JSON.stringify(r.legacy)===JSON.stringify(q),'Raw question changed: '+id);
    check(r.original.text===q.enQ&&r.translation.text===q.q,'Question text changed: '+id);
    check(JSON.stringify(r.original.options)===JSON.stringify(q.enOptions??[])&&JSON.stringify(r.translation.options)===JSON.stringify(q.options??[])&&JSON.stringify(r.original.figures)===JSON.stringify(q.figKeys??[]),'Options/figures changed: '+id);
    if(q.formula){legacyFormulas++;check(r.legacy.formula===q.formula,'Legacy formula changed: '+id);}
    if(q.figKeys?.length){legacyQuestionFigures++;check(JSON.stringify(r.legacy.figKeys)===JSON.stringify(q.figKeys),'Legacy figures changed: '+id);}
    if(q.solFigKey){legacySolutionFigures++;check(r.legacy.solFigKey===q.solFigKey,'Legacy solution figure changed: '+id);}
    check(r.publicationStatus==='pending'&&r.translation.reviewStatus==='pending'&&r.officialSolution.status==='not_verified'&&r.officialSolution.text==null&&r.officialSolution.translation==null,'Unreviewed content promoted: '+id);
    check(r.lessonIds.length===0&&r.lessonEvidence.length===0,'Lesson evidence invented: '+id);
  }
  check(legacyFormulas===33,'Frozen formula count changed');
  console.log('L02C: frozen formula and figure records retained without promoting rights:',{legacyFormulas,legacyQuestionFigures,legacySolutionFigures});
  for(const g of [...data.officialExams,...data.officialExercises])check(JSON.stringify(bank.forAssessment(g.id).map(q=>q.id))===JSON.stringify(g.realExamQuestions??g.realExQuestions),'Group order changed: '+g.id);
  for(const l of data.lessons){
    const id=l.code.toLowerCase(),draft=d.manifest.lessons.find(x=>x.id===id);
    const expected=[...l.questions.filter(q=>!(d.exclusions[l.id]??[]).includes(q)),...l.uniExerciseLinks.flatMap(g=>g.realExQuestions)];
    check(JSON.stringify(draft.legacyQuestionIds)===JSON.stringify(expected),'Legacy lesson order changed: '+id);
    for(const q of expected)check(bank.get(q).legacyLessonIds.includes(id),'Candidate assignment lost: '+q);
    for(const q of d.exclusions[l.id]??[])check(!draft.legacyQuestionIds.includes(q)&&bank.get(q),'Excluded record lost/promoted: '+q);
  }
  const mediaCourse={manifest:d.manifest,sources:d.sources};let mappedPodcastNames=0;
  for(const s of d.sources.filter(s=>s.kind==='podcast')){const name=s.legacy.file.split('/').at(-1);check(localCandidates(mediaCourse,{name,type:''}).some(x=>x.id===s.id&&x.exact),'Frozen podcast filename not proposed: '+s.id);mappedPodcastNames++;}
  check(mappedPodcastNames===53,'Frozen podcast count changed');console.log('ML local filename proposals: 53 podcast names retained; no inferred time intervals.');
  check(d.sources.every(s=>s.reviewStatus==='pending'&&s.publicationStatus==='pending'&&s.assetPath==null),'Unreviewed source promoted');
  check(d.manifest.status==='draft'&&d.manifest.syllabus.length===0&&!d.report.publicationApproved,'Draft was promoted or syllabus invented');
  reject(()=>buildMlDraft(html,'wrong'),'Changed SHA accepted');
  reject(()=>buildMlDraft(html.replace('const unconfirmedLessonQuestions = ','const missing = '),sha),'Missing filter accepted');
  // Technical response fixtures only, using the real frozen identifiers and option ranges.
  const old={status:{},notes:{},mcqSelected:{},multiSelected:{},descAnswers:{},descSelfGrade:{},customQuestions:{}};
  for(const l of data.lessons){old.status[l.id]='study';old.notes[l.id]='technical fixture '+l.id;}
  let expectedResponses=0;
  for(const q of d.questions){
    if(['mcq','tf'].includes(q.type)&&q.translation.options.length){old.mcqSelected[q.id]=0;expectedResponses++;}
    else if(q.type==='multi'&&q.translation.options.length){old.multiSelected[q.id]=[0];expectedResponses++;}
    else if(q.type==='descriptive'){old.descAnswers[q.id]='technical fixture response';expectedResponses++;}
  }
  const raw=JSON.stringify(old,null,2);
  const review=inspectLegacyBackup(raw,d.manifest,bank);
  check(review.report.officialResponses===0,'Unconfirmed legacy answers assigned');
  const confirmed=inspectLegacyBackup(raw,d.manifest,bank,{confirmQuestionRevision:true});
  check(confirmed.report.officialResponses===expectedResponses&&confirmed.report.lessons===13,'Real ID migration count');
  check(confirmed.backup.entries.every(e=>!e.key.endsWith(':en')),'English responses invented');
  const map=new Map(),storage={get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  restoreBackup(storage,confirmed.backup,d.manifest.id);
  const activity=createActivityStore(storage,d.manifest,bank),study=createStudyStore(storage,d.manifest);
  for(const l of d.manifest.lessons)check(study.get(l.id).note===old.notes[l.legacyId]&&study.get(l.id).status==='in-progress','Legacy note/status lost');
  for(const [id,index] of Object.entries(old.mcqSelected))check(JSON.stringify(activity.getAnswer(id,'fa').selection)===JSON.stringify([index]),'Single selection lost');
  for(const [id,indices] of Object.entries(old.multiSelected))check(JSON.stringify(activity.getAnswer(id,'fa').selection)===JSON.stringify(indices),'Multi selection lost');
  for(const [id,value] of Object.entries(old.descAnswers))check(activity.getAnswer(id,'fa').text===value,'Descriptive response lost');
  // Simulate metadata-only review changes in the test bank; never write course data.
  const reviewedBank={courseId:d.manifest.id,get:id=>{const q=bank.get(id);return q?{...q,translation:{...q.translation,reviewStatus:'verified'}}:null;}};
  const reviewedActivity=createActivityStore(storage,d.manifest,reviewedBank);
  for(const id of [...Object.keys(old.mcqSelected),...Object.keys(old.multiSelected),...Object.keys(old.descAnswers)])check(JSON.stringify(reviewedActivity.getAnswer(id,'fa'))===JSON.stringify(activity.getAnswer(id,'fa')),'Metadata-only review lost response');
  check(JSON.parse(storage.getItem('uni:legacy:v1:machine-learning')).raw===raw,'Legacy archive altered');
  check(JSON.stringify(captureBackup(storage,d.manifest.id))===JSON.stringify(confirmed.backup),'Restored backup differs');
  check(restoreBackup(storage,confirmed.backup,d.manifest.id).added===0,'Duplicate restore created records');
  check(bank.all().every(q=>q.publicationStatus==='pending'&&q.officialSolution.status==='not_verified'),'Private migration promoted official record');
  return {questions:bank.size,sources:d.sources.length,groups:d.manifest.assessments.length,legacyRecordsIdentical:true,legacyResponseMappings:expectedResponses,legacyLessonMappings:13};
}
const args=process.argv.slice(2);
reject(()=>buildMlDraft('','wrong'),'Wrong SHA accepted');
reject(()=>buildMlDraft('','e71c50bba887bfa636b2ccbccc53523ec4d571d2'),'Missing HTML accepted');
if(args.length===1&&args[0]==='--negative-only')console.log('L01: 2 negative checks passed; real HTML trial not run');
else{
  check(args.length===0,'Usage: node tests/ml-migration.test.mjs [--negative-only]');
  const bytes=readFileSync(new URL('../courses/machine-learning/index.html',import.meta.url));
  const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  console.log(verifyMigration(bytes.toString('utf8'),sha));
}
