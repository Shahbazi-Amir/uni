import assert from 'node:assert/strict';
import {audioEntries,audioType,audioAccess,timelineFor,pageAt} from '../engine/media/audio-panel.mjs';
const base='https://example.invalid/courses/a/';
const s={id:'a',kind:'podcast',reviewStatus:'verified',publicationStatus:'approved',rightsEvidence:'fixture',assetPath:'public-assets/a.wav',url:'https://example.invalid/a.wav',pdfSourceId:'pdf',timeline:[{start:0,end:1,page:1},{start:1,end:3,page:2},{start:4,end:5,page:3}]};
const cases=[[s,'asset'],[{...s,publicationStatus:'link_only'},'link'],[{...s,rightsEvidence:''},'link'],[{...s,assetPath:'public-assets/../a.wav'},'link'],[{...s,publicationStatus:'prohibited'},'local'],[{...s,reviewStatus:'pending'},'local'],[{...s,publicationStatus:'link_only',url:'javascript:alert(1)'},'local'],[undefined,'local']];
for(const [v,w] of cases)assert.equal(audioAccess(v,base).mode,w);
assert.equal(audioAccess(s,base).url,base+'public-assets/a.wav');
assert.deepEqual(audioEntries({sources:[s,{...s,id:'pdf',kind:'slide'},{...s,id:'r',reviewStatus:'rejected'}]},{sourceIds:['a','pdf','r']}).map(x=>x.id),['a']);
for(const [name,type,w] of [['a.wav','audio/wav','audio/wav'],['a.M4A','video/mp4','audio/mp4'],['a.mp3','','audio/mpeg'],['a.html','audio/wav',null],['a.wav','text/html',null]])assert.equal(audioType(name,type),w);
const tl=timelineFor(s,['pdf']);assert.deepEqual(tl,s.timeline);assert.notEqual(tl,s.timeline);
for(const [t,p] of [[-1,null],[0,1],[0.999,1],[1,2],[2.99,2],[3,null],[4,3],[5,null],[NaN,null]])assert.equal(pageAt(tl,t),p);
assert.equal(timelineFor({},[]),null);
for(const bad of [{...s,pdfSourceId:'wrong'},{...s,timeline:[]},{...s,timeline:[{start:-1,end:1,page:1}]},{...s,timeline:[{start:0,end:0,page:1}]},{...s,timeline:[{start:0,end:1,page:0}]},{...s,timeline:[{start:0,end:2,page:1},{start:1,end:3,page:2}]},{...s,timeline:[{start:0,end:Infinity,page:1}]}])assert.throws(()=>timelineFor(bad,['pdf']));
console.log('M02: 34 audio access, type, timeline and boundary assertions passed');


const mapped=timelineFor({...s,timeline:[{start:0,end:1,page:1,pages:[{sourceId:'note',page:2}]}]},['pdf','note']);assert.deepEqual(mapped[0].pages,[{sourceId:'note',page:2}]);assert.throws(()=>timelineFor({...s,timeline:[{start:0,end:1,page:1,pages:[{sourceId:'unknown',page:2}]}]},['pdf']));console.log('Additional document page mapping validated');
