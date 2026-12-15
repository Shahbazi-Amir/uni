// Run: node tests/course-loader.test.mjs
import {readFileSync} from "node:fs";
import {loadCourse} from "../engine/core/course-loader.mjs";
async function runCourseTests() {
  const manifest={schemaVersion:1,id:"test-fixture",title:{fa:"fixture-fa",en:"fixture-en"},status:"draft",syllabus:[],lessons:[],sourceRegistry:"sources/registry.json",languages:["fa","en"]};
  const source={id:"source-1",kind:"fixture",title:"fixture",institution:"fixture",url:"https://example.invalid/",reviewStatus:"verified",publicationStatus:"link_only"};
  const lesson={id:"lesson-1",title:{fa:"fixture-fa",en:"fixture-en"},sourceIds:["source-1"]};
  const cases=[
    ["empty draft",manifest,[],true],["linked lesson",{...manifest,lessons:[lesson]},[source],true],
    ["approved with evidence",manifest,[{...source,publicationStatus:"approved",rightsEvidence:"fixture evidence"}],true],
    ["pending private metadata",manifest,[{id:"pending",reviewStatus:"pending",publicationStatus:"pending",url:null}],true],
    ["registry root",manifest,{},false],["invalid record",manifest,[null],false],
    ["duplicate id",manifest,[source,source],false],["bad id",manifest,[{...source,id:"../x"}],false],
    ["review status",manifest,[{...source,reviewStatus:"unknown"}],false],
    ["publication status",manifest,[{...source,publicationStatus:"unknown"}],false],
    ["missing institution",manifest,[{...source,institution:""}],false],
    ["bad URL",manifest,[{...source,url:"file:///private.pdf"}],false],
    ["missing link",manifest,[{...source,reviewStatus:"pending",url:null}],false],
    ["missing rights",manifest,[{...source,publicationStatus:"approved"}],false],
    ["blank rights",manifest,[{...source,publicationStatus:"approved",rightsEvidence:" "}],false],
    ["unknown link",{...manifest,lessons:[lesson]},[],false],
    ["duplicate link",{...manifest,lessons:[{...lesson,sourceIds:["source-1","source-1"]}]},[source],false],
    ["bad links",{...manifest,lessons:[{...lesson,sourceIds:"source-1"}]},[source],false],
    ["syllabus link",{...manifest,syllabus:[{sourceIds:["missing"]}]},[source],false]
  ];
  for(const [name,m,s,ok] of cases){
    const snapshot=JSON.stringify([m,s]);let actual=true;
    try{const result=await loadCourse(async path=>path==="course.json"?m:s,"test-fixture");if(result.manifest!==m||result.sources!==s)throw Error("wrong result");}catch(e){actual=false;}
    if(actual!==ok||JSON.stringify([m,s])!==snapshot)throw Error("failed: "+name);
  }
  let reads=[];let rejected=false;
  try{await loadCourse(async p=>{reads.push(p);return {...manifest,sourceRegistry:"../outside.json"};},"test-fixture");}catch(e){rejected=true;}
  if(!rejected||reads.join(",")!=="course.json")throw Error("unsafe reader invoked");
  rejected=false;
  try{await loadCourse(async p=>{if(p==="course.json")return manifest;throw Error("not found");},"test-fixture");}catch(e){rejected=e.message.includes("Cannot read sources/registry.json");}
  if(!rejected)throw Error("missing read not reported");
  return {passed:cases.length+2,failed:0,positive:cases.filter(c=>c[3]).length,negative:cases.filter(c=>!c[3]).length+2};
}
console.log(await runCourseTests());
const actual=await loadCourse(async path=>JSON.parse(readFileSync(new URL("../courses/machine-learning/"+path,import.meta.url),"utf8")),"machine-learning");
console.log("Existing draft loaded: "+actual.manifest.id+", "+actual.sources.length+" sources");
