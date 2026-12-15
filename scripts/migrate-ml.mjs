#!/usr/bin/env node
import {readFile,mkdir,writeFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {buildMlDraft} from '../engine/import/ml-migration.mjs';
import {createQuestionBank} from '../engine/assessment/question-bank.mjs';
import {inspectCourse} from '../engine/import/course-import.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
try{
  if(args.length>1||(args.length===1&&!['--write-draft','--review-json'].includes(args[0])))throw Error('Usage: node scripts/migrate-ml.mjs [--write-draft]');
  const bytes=await readFile(join(root,'courses/machine-learning/index.html'));
  const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const draft=buildMlDraft(bytes.toString('utf8'),sha),bank=createQuestionBank({manifest:draft.manifest,sources:draft.sources},draft.questions);
  if(bank.size!==116)throw Error('Bank validation failed');
  if(args[0]==='--review-json'){console.log(JSON.stringify({manifest:draft.manifest,sources:draft.sources,questions:draft.questions,report:draft.report,exclusions:draft.exclusions}));}
  else if(args.length){
    let dest=root;
    for(const part of ['local','ml-migration']){dest=join(dest,part);try{await mkdir(dest);}catch(e){if(e.code!=='EEXIST')throw e;}const stat=await lstat(dest);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe output directory');}
    dest=join(dest,'machine-learning');await mkdir(dest);
    for(const sub of ['sources','questions','archive'])await mkdir(join(dest,sub));
    const json=async(path,value)=>writeFile(join(dest,path),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
    await writeFile(join(dest,'archive','index.html'),bytes,{flag:'wx'});
    await json('archive/app-data.json',draft.legacyData);await json('archive/exclusions.json',draft.exclusions);
    await json('sources/registry.json',draft.sources);await json('questions/registry.json',draft.questions);await json('course.json',draft.manifest);
    const inspected=await inspectCourse(dest);await json('migration-report.json',{...draft.report,inspection:inspected});
    console.log(JSON.stringify({...draft.report,draftAt:dest,inspection:inspected},null,2));
  }else console.log(JSON.stringify(draft.report,null,2));
}catch(error){console.error('Migration rejected: '+error.message);process.exitCode=1;}
