import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'outcome-check');
const {createCore,restoreCore}=await import('./core.mjs');

const tools={inc:x=>x+1,double:x=>2*x};
const fresh=id=>createCore({id,skills:Object.keys(tools),maxDepth:2});
const c=fresh('a'), other=fresh('b');
const act=(agent,id,extra={})=>agent.act({id,context:'A',input:5,path:['inc'],...extra},tools);
const point=(id,extra)=>({kind:'outcome',id,context:'A',input:5,path:['inc'],desired:null,steps:[5,6],output:6,ok:null,prior:'unknown',expected:null,different:null,met:null,...extra});

const blank=c.snapshot();
assert.deepEqual(c.expect({context:'A',input:5,path:['inc']}),{status:'unknown',output:null});
assert.deepEqual(c.suggest({context:'A',input:5,desired:6}),[]);
const plain=act(c,'plain');
assert.deepEqual(plain,point('plain'));
assert.deepEqual(c.expect({context:'A',input:5,path:['inc']}),{status:'known',output:6});
assert.deepEqual(c.suggest({context:'A',input:5,desired:6}),[['inc']]);
assert.deepEqual(c.suggest({context:'A',input:5,desired:7}),[]);
assert.deepEqual(c.suggest({context:'B',input:5,desired:6}),[]);
console.log('PASS unlabelled observation and known lookup');

const hit=act(c,'hit',{desired:6});
assert.deepEqual(hit,point('hit',{desired:6,prior:'known',expected:6,different:false,met:true}));
const miss=act(c,'miss',{desired:10});
assert.deepEqual(miss,point('miss',{desired:10,prior:'known',expected:6,different:false,met:false}));
assert.deepEqual(c.suggest({context:'A',input:5,desired:6}),[['inc']]);
assert.deepEqual(c.suggest({context:'A',input:5,desired:10}),[]);
console.log('PASS desired match and mismatch stay descriptive');

const saved=c.snapshot();
let calls=0;
const again=c.act({id:'plain',context:'A',input:5,path:['inc']},tools);
assert.deepEqual(again,plain);
assert.equal(c.snapshot(),saved);
const restored=restoreCore(saved);
assert.deepEqual(restored.expect({context:'A',input:5,path:['inc']}),{status:'known',output:6});
assert.deepEqual(restored.act({id:'plain',context:'A',input:5,path:['inc']},{inc:()=>{calls++;return 9;}}),plain);
assert.equal(calls,0);
assert.equal(restored.snapshot(),saved);
console.log('PASS same id and restore do not replay tools');

const first=act(restored,'other',{input:5,path:['double']});
assert.equal(first.output,10);
assert.deepEqual(restored.expect({context:'A',input:5,path:['double']}),{status:'known',output:10});
const mixed=restored;
const second=mixed.act({id:'clash',context:'A',input:5,path:['double']},{double:()=>11});
assert.equal(second.output,11);
assert.deepEqual(mixed.expect({context:'A',input:5,path:['double']}),{status:'conflict',output:null});
assert.deepEqual(mixed.suggest({context:'A',input:5,desired:10}),[]);
assert.deepEqual(mixed.suggest({context:'A',input:5,desired:11}),[]);
assert.deepEqual(mixed.suggest({context:'A',input:5,desired:6}),[['inc']]);
console.log('PASS conflicting observations are not suggested');

const temp=fresh('temp'), empty=temp.snapshot();
const transient=temp.act({id:'temp',context:'A',input:5,path:['inc'],temporary:true},tools);
assert.deepEqual(transient,point('temp'));
assert.equal(temp.snapshot(),empty);
assert.deepEqual(temp.expect({context:'A',input:5,path:['inc']}),{status:'unknown',output:null});
assert.deepEqual(temp.experiences({skills:['inc']}),[]);
const retry=temp.act({id:'temp',context:'A',input:5,path:['inc']},tools);
assert.deepEqual(retry,transient);
assert.notEqual(temp.snapshot(),empty);
console.log('PASS temporary outcome is returned but not stored');

assert.deepEqual(other.expect({context:'A',input:5,path:['inc']}),{status:'unknown',output:null});
assert.deepEqual(other.suggest({context:'A',input:5,desired:6}),[]);
assert.deepEqual(JSON.parse(other.snapshot()).memory,JSON.parse(blank).memory);
const listed=c.experiences({skills:['inc'],limit:8});
assert.ok(listed.some(e=>e.id==='plain'&&e.kind==='outcome'&&e.ok===null));
assert.deepEqual(c.recall({skill:'inc',limit:8}).filter(e=>e.id==='plain'),[]);
assert.deepEqual(c.evidence({goal:'none',context:'A',limit:8}),[]);
console.log('PASS individuals stay separate and old verdict indexes stay empty');
