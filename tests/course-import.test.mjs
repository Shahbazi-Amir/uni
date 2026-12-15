import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,stat,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {inspectCourse,stageCourse} from '../engine/import/course-import.mjs';
const temp=await mkdtemp(join(tmpdir(),'uni-import-'));
const input=join(temp,'input'),workspace=join(temp,'workspace');await mkdir(input);await mkdir(workspace);
for(const p of ['sources','questions','public-assets'])await mkdir(join(input,p));
const manifest={schemaVersion:1,id:'fixture-a',title:{fa:'fixture',en:'fixture'},status:'draft',syllabus:[{sourceIds:['slide']}],lessons:[{id:'one',title:{fa:'fixture',en:'fixture'},sourceIds:['slide']}],sourceRegistry:'sources/registry.json',languages:['fa','en']};
const source={id:'slide',kind:'slide',title:'fixture',institution:'fixture',url:'https://example.invalid/slide',reviewStatus:'verified',publicationStatus:'approved',rightsEvidence:'fixture',assetPath:'public-assets/fixture.pdf'};
const set=async(path,value)=>writeFile(join(input,path),JSON.stringify(value,null,2)+'\n');
try{
  await set('course.json',manifest);await set('sources/registry.json',[source]);await set('questions/registry.json',[]);await writeFile(join(input,source.assetPath),'%PDF-fixture');await writeFile(join(input,'private.txt'),'local only');
  const before=await readFile(join(input,'course.json')),report=await inspectCourse(input);assert.equal(report.courseId,'fixture-a');assert.equal(report.files,4);assert.equal(report.lessons,1);assert.equal(report.publicationApproved,false);assert.ok(report.warnings.includes('Question registry is empty'));assert.deepEqual(await readdir(workspace),[]);
  const staged=await stageCourse(input,workspace);assert.equal(staged.courseId,'fixture-a');assert.deepEqual(await readFile(join(staged.stagedAt,'course.json')),before);assert.equal(await readFile(join(staged.stagedAt,source.assetPath),'utf8'),'%PDF-fixture');await assert.rejects(stat(join(staged.stagedAt,'private.txt')));assert.deepEqual(await readFile(join(input,'course.json')),before);await assert.rejects(stageCourse(input,workspace));
  await set('course.json',{...manifest,id:'fixture-b'});assert.equal((await stageCourse(input,workspace)).courseId,'fixture-b');
  await set('course.json',{...manifest,sourceRegistry:'../registry.json'});await assert.rejects(inspectCourse(input));
  await set('course.json',{...manifest,sourceRegistry:'questions/registry.json'});await assert.rejects(inspectCourse(input));
  await set('course.json',{...manifest,lessons:[{...manifest.lessons[0],sourceIds:['missing']}]});await assert.rejects(inspectCourse(input));
  await set('course.json',manifest);await set('sources/registry.json',[{...source,assetPath:'public-assets/../private.txt'}]);await assert.rejects(inspectCourse(input));
  await set('sources/registry.json',[{...source,assetPath:'public-assets/missing.pdf'}]);await assert.rejects(inspectCourse(input));
  await set('sources/registry.json',[{...source,publicationStatus:'link_only'}]);await assert.rejects(inspectCourse(input));
  await set('sources/registry.json',[{...source,rightsEvidence:''}]);await assert.rejects(inspectCourse(input));
  await symlink(join(input,'private.txt'),join(input,'public-assets/link.pdf'));await set('sources/registry.json',[{...source,assetPath:'public-assets/link.pdf'}]);await assert.rejects(inspectCourse(input));
  await set('sources/registry.json',[source]);await rm(join(input,'questions/registry.json'));await assert.rejects(inspectCourse(input));
  await symlink(join(input,'sources/registry.json'),join(input,'questions/registry.json'));await assert.rejects(inspectCourse(input));await rm(join(input,'questions/registry.json'));await set('questions/registry.json',[]);
  await set('course.json',{...manifest,id:'fixture-c',status:'verified'});await assert.rejects(stageCourse(input,workspace));
  const unsafe=join(temp,'unsafe');await mkdir(unsafe);await symlink(join(workspace,'local'),join(unsafe,'local'));await set('course.json',{...manifest,id:'fixture-c'});await assert.rejects(stageCourse(input,unsafe));
  const audio={id:'audio',kind:'podcast',title:'fixture',institution:'fixture',url:'https://example.invalid/audio',reviewStatus:'verified',publicationStatus:'link_only',pdfSourceId:'slide',timeline:[{start:0,end:1,page:1}]};
  await set('course.json',{...manifest,lessons:[{...manifest.lessons[0],sourceIds:['slide','audio']}]});await set('sources/registry.json',[source,audio]);assert.equal((await inspectCourse(input)).sources,2);
  await set('sources/registry.json',[source,{...audio,timeline:[{start:0,end:2,page:1},{start:1,end:3,page:2}]}]);await assert.rejects(inspectCourse(input));
  await set('sources/registry.json',[source,{...audio,pdfSourceId:'missing'}]);await assert.rejects(inspectCourse(input));
  await set('sources/registry.json',[source]);await set('course.json',{...manifest,assessments:[{id:'assessment',kind:'exam',sourceId:'slide',solutionSourceId:'missing',questionIds:[]}]});await assert.rejects(inspectCourse(input));
  await set('course.json',manifest);
  const exam={...source,id:'exam',kind:'exam',assetPath:null};
  const figure={...source,id:'figure',kind:'figure',parentSourceId:'exam',assetPath:'public-assets/figure.png'};
  await writeFile(join(input,figure.assetPath),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64'));
  await set('sources/registry.json',[source,exam,figure]);assert.equal((await inspectCourse(input)).files,5);
  for(const bad of [{parentSourceId:'missing'},{parentSourceId:'slide'},{assetPath:'public-assets/figure.svg'},{publicationStatus:'prohibited'},{kind:'slide'}]){
    await set('sources/registry.json',[source,exam,{...figure,...bad}]);await assert.rejects(inspectCourse(input));
  }
  await set('sources/registry.json',[source,exam,figure,{...figure,id:'conflict',publicationStatus:'prohibited'}]);await assert.rejects(inspectCourse(input));
  await set('sources/registry.json',[source,{...source,id:'denied-copy',publicationStatus:'prohibited'}]);await assert.rejects(inspectCourse(input),/Conflicting asset permissions/);
  await writeFile(join(input,'public-assets/fixture.wav'),'technical fixture');
  await set('sources/registry.json',[{...source,assetPath:'public-assets/fixture.wav'}]);await assert.rejects(inspectCourse(input),/Document asset must be PDF/);
  await set('sources/registry.json',[source,{...source,id:'audio',kind:'podcast'}]);await assert.rejects(inspectCourse(input),/Audio asset extension required/);
  await set('sources/registry.json',[source]);
  console.log('L02: figure staging, conflicting rights and media-type policy checks passed');
  // The staged data is served with the same engine, not copied into the tracked courses directory.
  await mkdir(join(workspace,'engine','core'),{recursive:true});await writeFile(join(workspace,'engine','core','preview.html'),'fixture engine');
  const server=spawn('python3',[fileURLToPath(new URL('../scripts/serve-uni.py',import.meta.url)),'fixture-a','--root',workspace,'--staged','--port','0'],{stdio:['ignore','pipe','pipe']});
  const exited=once(server,'exit');const lines=createInterface({input:server.stdout});let origin;
  try{
    const [url]=await Promise.race([once(lines,'line'),exited.then(()=>{throw Error('Server exited before startup');}),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('Server startup timeout')),5000);t.unref();})]);origin=new URL(url).origin;
    const get=path=>fetch(origin+path,{signal:AbortSignal.timeout(3000)});
    assert.equal((await (await get('/courses/fixture-a/course.json')).json()).id,'fixture-a');assert.deepEqual(await (await get('/courses/fixture-a/questions/registry.json')).json(),[]);assert.equal(await (await get('/courses/fixture-a/public-assets/fixture.pdf')).text(),'%PDF-fixture');assert.equal(await (await get('/engine/core/preview.html')).text(),'fixture engine');assert.equal((await get('/courses/fixture-b/course.json')).status,404);assert.equal((await get('/local/course-imports/courses/fixture-a/course.json')).status,404);
    const {token}=await (await get('/__uni/session')).json();assert.equal((await fetch(origin+'/__uni/exit',{method:'POST',headers:{Origin:origin,'X-UNI-Session':token},signal:AbortSignal.timeout(3000)})).status,200);assert.equal((await exited)[0],0);
  }finally{if(server.exitCode===null){server.kill();await exited;}lines.close();}
  const real=await inspectCourse(fileURLToPath(new URL('../courses/machine-learning/',import.meta.url)));assert.equal(real.courseId,'machine-learning');assert.equal(real.questions,0);assert.ok(real.warnings.includes('Lesson list is empty'));
  console.log('I01: 40 structural, staging, preservation, unsafe path, rights, timeline and real HTTP assertions passed');
}finally{await rm(temp,{recursive:true,force:true});}
