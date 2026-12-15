// L01: conservative migration of frozen legacy ML data to a local draft, not publication.
export function buildMlDraft(html, blobSha) {
  if(blobSha!=='e71c50bba887bfa636b2ccbccc53523ec4d571d2')throw Error('Legacy HTML is not the frozen baseline');
  const match=html.match(/\bconst APP_DATA = (.+);(?:\r?\n)/),filter=html.match(/const unconfirmedLessonQuestions = \{([\s\S]*?)\n\};/);
  if(!match||!filter)throw Error('Missing legacy data or exclusions');
  const data=JSON.parse(match[1]),exclusions=Object.fromEntries([...filter[1].matchAll(/(\d+): new Set\((\[[^\]]+\])\)/g)].map(m=>[m[1],JSON.parse(m[2])]));
  const assert=(ok,message)=>{if(!ok)throw Error(message);};
  const bank=data.questionBank,ids=Object.keys(bank),groups=[...data.officialExams.map(g=>({kind:'exam',g,ids:g.realExamQuestions})),...data.officialExercises.map(g=>({kind:'exercise',g,ids:g.realExQuestions}))];
  assert(data.lessons.length===13&&data.officialExams.length===6&&data.officialExercises.length===9&&ids.length===116,'Legacy counts changed');
  const lessonCounts=data.lessons.map(l=>l.questions.filter(id=>!(exclusions[l.id]??[]).includes(id)).length),exerciseCounts=data.lessons.map(l=>l.uniExerciseLinks.reduce((n,g)=>n+g.realExQuestions.length,0));
  assert(JSON.stringify(lessonCounts)===JSON.stringify([0,8,3,3,9,1,11,3,2,10,8,9,2])&&JSON.stringify(exerciseCounts)===JSON.stringify([0,2,3,2,1,0,0,0,0,0,0,0,2]),'Legacy lesson mapping changed');
  const refs=[...data.lessons.flatMap(l=>[...l.questions,...l.uniExerciseLinks.flatMap(g=>g.realExQuestions)]),...groups.flatMap(g=>g.ids)],hidden=Object.values(exclusions).flat(),examIds=new Set(data.officialExams.flatMap(g=>g.realExamQuestions));
  assert(refs.length===200&&refs.every(id=>Object.hasOwn(bank,id))&&hidden.length===5&&hidden.every(id=>examIds.has(id)),'Legacy references changed');
  const sources=[],sourceIds=new Set(),owners=new Map(),assessments=[];
  const addSource=(id,kind,title,url,legacy)=>{
    assert(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)&&!sourceIds.has(id),'Duplicate/invalid source id');sourceIds.add(id);
    sources.push({id,kind,title,institution:null,url:typeof url==='string'&&/^https?:\/\/[^/\s?#\\]+(?:[/?#][^\s\\]*)?$/i.test(url)?url:null,reviewStatus:'pending',publicationStatus:'pending',rightsEvidence:null,legacy});return id;
  };
  for(const {g,kind,ids:questionIds} of groups){
    const sourceId=addSource('assessment-'+g.id,kind,g.title,g.questionPdf??g.questionUrl??g.url,g);
    const solutionUrl=g.solutionPdf??g.solutionUrl,solutionId=solutionUrl?addSource('solution-'+g.id,'solution',g.title,solutionUrl,{legacyGroupId:g.id,legacySolutionNote:g.solutionNote??null}):null;
    for(const id of questionIds){assert(!owners.has(id),'Question has multiple original groups: '+id);owners.set(id,{sourceId,solutionId});}
    assessments.push({id:g.id,kind,sourceId,questionIds:[...questionIds],legacySolutionSourceId:solutionId,...(kind==='exercise'&&!questionIds.length?{navigation:'resource'}:{}),...(kind==='exam'?{navigationTitle:g.title.split(' — دانشگاه')[0]}:{})});
  }
  assert(owners.size===ids.length&&ids.every(id=>owners.has(id)),'Question group coverage incomplete');
  const candidateLessons=new Map(ids.map(id=>[id,[]]));
  const lessons=data.lessons.map(l=>{
    const id=l.code.toLowerCase(),linked=[];
    assert(/^l\d+$/.test(id),'Invalid legacy lesson code');
    for(const file of l.files)for(const [field,kind] of [['slide','slide'],['note','notes'],['note2','notes']])if(typeof file[field]==='string'&&file[field])linked.push(addSource(id+'-'+file.id.toLowerCase()+'-'+field,kind,file.label??file.id,null,{path:file[field],legacyFileId:file.id}));
    for(const [i,p] of l.podcasts.entries())linked.push(addSource(id+'-podcast-'+(i+1),'podcast',p.title??p.file,null,p));
    for(const [i,r] of l.slideRefs.entries())linked.push(addSource(id+'-reference-'+(i+1),'reference',r.title??r.type,r.url,r));
    const active=[...l.questions.filter(q=>!(exclusions[l.id]??[]).includes(q)),...l.uniExerciseLinks.flatMap(g=>g.realExQuestions)];
    for(const q of new Set(active))candidateLessons.get(q).push(id);
    return {id,title:{fa:l.title,en:l.code},sourceIds:linked,legacyId:l.id,legacySubtitle:l.subtitle,englishTitleStatus:'missing-use-original-code',legacyQuestionIds:active};
  });
  const questions=ids.map(id=>{
    const q=bank[id],owner=owners.get(id);
    assert(q.id===id&&typeof q.enQ==='string'&&q.enQ.trim()&&typeof q.q==='string'&&q.q.trim()&&typeof q.examNumLabel==='string'&&q.examNumLabel.trim(),'Invalid legacy question '+id);
    const digit=String(q.points).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))),m=digit.match(/^(\d+) نمره$/);
    return {id,sourceId:owner.sourceId,locator:{page:null,question:q.examNumLabel},lessonIds:[],lessonEvidence:[],legacyLessonIds:candidateLessons.get(id),type:q.type,points:m?Number(m[1]):null,original:{language:'en',text:q.enQ,options:q.enOptions??[],figures:q.figKeys??[]},translation:{language:'fa',text:q.q,options:q.options??[],reviewStatus:'pending'},officialSolution:{status:'not_verified',sourceId:owner.solutionId,locator:null},educationalExplanation:{text:null,origin:null,reviewStatus:'pending'},publicationStatus:'pending',legacy:q};
  });
  const manifest={schemaVersion:1,id:'machine-learning',title:{fa:'یادگیری ماشین',en:'Machine Learning'},status:'draft',syllabus:[],lessons,sourceRegistry:'sources/registry.json',languages:['fa','en'],assessments};
  // Preserve all original question properties and the entire parsed data separately; no guessed evidence.
  const same=questions.every(q=>JSON.stringify(q.legacy)===JSON.stringify(bank[q.id])&&q.original.text===bank[q.id].enQ&&q.translation.text===bank[q.id].q);
  assert(same&&new Set(questions.map(q=>q.id)).size===116,'Question preservation failed');
  return {manifest,sources,questions,legacyData:data,exclusions,report:{baselineBlob:blobSha,lessons:13,exams:6,exerciseGroups:9,questions:116,references:200,broken:0,excludedRetained:5,lessonCounts,exerciseCounts,legacyRecordsIdentical:same,verifiedLessonAssignments:0,approvedQuestions:0,verifiedOfficialAnswers:0,publicationApproved:false}};
}
