// T01: frozen ML baseline; run from any working directory with Node >=18.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
function parseBaseline(html) {
  const match=html.match(/\bconst APP_DATA = (.+);(?:\r?\n)/);
  if(!match) throw new Error("APP_DATA missing");
  const data=JSON.parse(match[1]);
  const filter=html.match(/const unconfirmedLessonQuestions = \{([\s\S]*?)\n\};/);
  if(!filter) throw new Error("chapter filter missing");
  const exclusions=Object.fromEntries([...filter[1].matchAll(/(\d+): new Set\((\[[^\]]+\])\)/g)].map(m=>[m[1],JSON.parse(m[2])]));
  return {data,exclusions};
}
function verifyBaseline(data, exclusions) {
  const same=(actual,expected,name)=>{if(JSON.stringify(actual)!==JSON.stringify(expected)) throw new Error(name+": "+JSON.stringify(actual));};
  const bank=data.questionBank;
  same(data.lessons.length,13,"lessons");
  same(data.officialExams.length,6,"exams");
  same(data.officialExercises.filter(g=>g.realExQuestions.length).length,2,"bilingual exercises");
  same(Object.keys(bank).length,116,"bank");
  const refs=[...data.lessons.flatMap(l=>[...l.questions,...l.uniExerciseLinks.flatMap(g=>g.realExQuestions)]),...data.officialExams.flatMap(e=>e.realExamQuestions),...data.officialExercises.flatMap(g=>g.realExQuestions)];
  same(refs.length,200,"references");
  same(refs.filter(id=>!Object.prototype.hasOwnProperty.call(bank,id)),[],"broken references");
  same(data.lessons.map(l=>l.questions.filter(id=>!(exclusions[l.id]||[]).includes(id)).length),[0,8,3,3,9,1,11,3,2,10,8,9,2],"chapter counts");
  same(data.lessons.map(l=>l.uniExerciseLinks.reduce((n,g)=>n+g.realExQuestions.length,0)),[0,2,3,2,1,0,0,0,0,0,0,0,2],"exercise counts");
  const examIds=new Set(data.officialExams.flatMap(e=>e.realExamQuestions));
  const hidden=Object.values(exclusions).flat();
  same(hidden.length,5,"hidden questions");
  same(hidden.filter(id=>!examIds.has(id)),[],"hidden questions retained");
  return {lessons:13,exams:6,bilingualExercises:2,bank:116,references:200,broken:0,hidden:5};
}
function runChecks(html, blobSha) {
  const expected="e71c50bba887bfa636b2ccbccc53523ec4d571d2";
  if(blobSha!==expected)throw new Error("stable HTML blob changed");
  const {data,exclusions}=parseBaseline(html);
  const result=verifyBaseline(data,exclusions);
  const reject=(fn,label)=>{let failed=false;try{fn();}catch(e){failed=true;}if(!failed)throw new Error("negative test accepted: "+label);};
  reject(()=>parseBaseline(""),"missing data");
  reject(()=>verifyBaseline({...data,questionBank:{}},exclusions),"missing bank");
  const bad={...data,lessons:data.lessons.map((l,i)=>i===0?{...l,questions:l.questions.map((id,j)=>j===0?"invalid-id":id)}:l)};
  reject(()=>verifyBaseline(bad,exclusions),"broken ref");
  reject(()=>verifyBaseline(data,{}),"missing exclusions");
  return {...result,negativeTests:4};
}
const bytes=readFileSync(new URL("../courses/machine-learning/index.html",import.meta.url));
const sha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
console.log(JSON.stringify(runChecks(bytes.toString("utf8"),sha),null,2));
