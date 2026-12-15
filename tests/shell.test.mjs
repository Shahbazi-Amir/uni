import assert from 'node:assert/strict';
import {getView, routeFor, renderShell} from '../engine/core/shell.mjs';
const make = (id, lessons) => ({manifest:{id,title:{fa:id,en:id},status:'draft',lessons},sources:[]});
const l = (id, fa=id) => ({id,title:{fa,en:id}});
const a = make('fixture-a',[l('same'),l('second','<script>')]);
const b = make('fixture-b',[l('same')]);
const empty = make('empty',[]);
const cases = [
  () => assert.equal(getView(a).route,routeFor('fixture-a')),
  () => assert.equal(getView(a,routeFor('fixture-a','second')).lesson.id,'second'),
  () => assert.equal(getView(b,routeFor('fixture-a','same')).lesson,null),
  () => assert.equal(getView(a,routeFor('fixture-a','missing')).lesson,null),
  () => assert.equal(getView(a,'#/%zz').lesson,null),
  () => assert.equal(getView(empty).lessons.length,0),
  () => assert.equal(getView({...a,sources:[{}]}).sourceCount,1),
  () => assert.match(renderShell(a),/data-count="lessons">2</),
  () => assert.match(renderShell(b),/data-count="lessons">1</),
  () => assert.match(renderShell(empty),/هنوز درسی/),
  () => assert.ok(renderShell(a).includes('&lt;script&gt;')&&!renderShell(a).includes('<script>')),
  () => assert.equal((renderShell(a,routeFor('fixture-a','same')).match(/aria-current="page"/g)||[]).length,1),
  () => {const old=JSON.stringify(a);renderShell(a);assert.equal(JSON.stringify(a),old);}
];
cases.forEach(fn=>fn());console.log(`${cases.length} shell unit tests passed`);
