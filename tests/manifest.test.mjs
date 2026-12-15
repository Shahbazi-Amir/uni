// Run: node tests/manifest.test.mjs
import {readFileSync} from "node:fs";
import {validateManifest} from "../engine/core/manifest.mjs";
function runManifestTests(validateManifest) {
  const fixture={schemaVersion:1,id:"test-fixture",title:{fa:"fixture-fa",en:"fixture-en"},status:"draft",syllabus:[],lessons:[],sourceRegistry:"sources/registry.json",languages:["fa","en"]};
  const lesson={id:"lesson-1",title:{fa:"fixture-fa",en:"fixture-en"}};
  const cases=[
    ["empty draft",fixture,undefined,true],
    ["two lessons",{...fixture,lessons:[lesson,{...lesson,id:"lesson-2"}]},undefined,true],
    ["another course",{...fixture,id:"another-course"},"another-course",true],
    ["invalid root",null,undefined,false],
    ["schema",{...fixture,schemaVersion:2},undefined,false],
    ["unsafe id",{...fixture,id:"../x"},undefined,false],
    ["mismatch",fixture,"other",false],
    ["missing title",{...fixture,title:{fa:"x"}},undefined,false],
    ["blank title",{...fixture,title:{fa:" ",en:"x"}},undefined,false],
    ["status",{...fixture,status:"published"},undefined,false],
    ["syllabus",{...fixture,syllabus:{}},undefined,false],
    ["duplicate language",{...fixture,languages:["fa","fa"]},undefined,false],
    ["absolute",{...fixture,sourceRegistry:"/a.json"},undefined,false],
    ["traversal",{...fixture,sourceRegistry:"sources/../a.json"},undefined,false],
    ["encoded traversal",{...fixture,sourceRegistry:"sources/%2e%2e/a.json"},undefined,false],
    ["backslash",{...fixture,sourceRegistry:"sources\\a.json"},undefined,false],
    ["url",{...fixture,sourceRegistry:"https://example.com/a.json"},undefined,false],
    ["query",{...fixture,sourceRegistry:"sources/a.json?x=1"},undefined,false],
    ["bad lessons",{...fixture,lessons:{}},undefined,false],
    ["missing lesson title",{...fixture,lessons:[{id:"l1"}]},undefined,false],
    ["duplicate lesson",{...fixture,lessons:[lesson,lesson]},undefined,false]
  ];
  for(const [name,input,id,ok] of cases){
    const before=JSON.stringify(input);const result=validateManifest(input,id);
    if(result.ok!==ok||result.ok!==(result.errors.length===0)||JSON.stringify(input)!==before)throw new Error("failed: "+name);
  }
  return {passed:cases.length,failed:0,positive:cases.filter(c=>c[3]).length,negative:cases.filter(c=>!c[3]).length};
}
console.log(runManifestTests(validateManifest));
const actual=JSON.parse(readFileSync(new URL("../courses/machine-learning/course.json",import.meta.url),"utf8"));
const result=validateManifest(actual,"machine-learning");
if(!result.ok)throw new Error(JSON.stringify(result.errors));
console.log("Existing ML manifest passed.");

const cfg={...actual,lessons:[{id:'fixture-lesson',title:{fa:'fixture',en:'fixture'}}],practice:{order:'shuffle',groups:[{id:'one',title:{fa:'گروه',en:'group'},lessonIds:['fixture-lesson']}]}};if(!validateManifest(cfg).ok)throw Error('valid practice rejected');for(const practice of [{...cfg.practice,order:'unknown'},{...cfg.practice,groups:[{...cfg.practice.groups[0],lessonIds:['missing']}]},{...cfg.practice,groups:[cfg.practice.groups[0],cfg.practice.groups[0]]}])if(validateManifest({...cfg,practice}).ok)throw Error('invalid practice accepted');console.log('L02F: practice group and ordering validation passed');
