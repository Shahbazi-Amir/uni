#!/usr/bin/env node
import {fileURLToPath} from 'node:url';
import {inspectCourse,stageCourse} from '../engine/import/course-import.mjs';
const args=process.argv.slice(2);
if(args.length<1||args.length>2||(args.length===2&&args[1]!=='--stage')){
  console.error('Usage: node scripts/import-course.mjs <course-directory> [--stage]');process.exitCode=2;
}else{
  try{
    const report=args[1]==='--stage'?await stageCourse(args[0],fileURLToPath(new URL('../',import.meta.url))):await inspectCourse(args[0]);
    console.log(JSON.stringify(report,null,2));
  }catch(error){console.error('Import rejected: '+error.message+(error.cause?' — '+error.cause.message:''));process.exitCode=1;}
}
