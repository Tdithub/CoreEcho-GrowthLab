import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'revise-check');
const {createCore,restoreCore}=await import('./core.mjs');

// Nonzero base-four digits make all candidate paths distinguishable.
const tools={a:x=>4*x+1,b:x=>4*x+2,c:x=>4*x+3};
const fresh=()=>createCore({id:'tree',skills:Object.keys(tools),maxDepth:3});
const value=(path,x)=>x*4**path.length+parseInt(path.replace(/[abc]/g,d=>({a:1,b:2,c:3})[d]),4);
const request=(id,path,extra={})=>({id,goal:id,context:'A',input:5,budget:1,
  examples:[1,3].map(x=>[x,value(path,x)]),...extra});
function practice(agent,id,path,extra={},ok=true){
  const req=request(id,path,extra);
  const event=agent.practice(req,tools,y=>ok&&y===value(path,req.input));
  assert.equal(event.attempts.length,1);
  const [a]=event.attempts;
  assert.deepEqual(a.path,[...path]);
  assert.equal(a.steps.at(-1),value(path,req.input));
  assert.equal(a.ok,ok);
  assert.equal(event.ok,ok);
  return event;
}
const parent=fresh();
practice(parent,'parent','ab');
const seed=parent.snapshot();
const branch=()=>restoreCore(seed);
const enabled={revise:true};
for(const options of [{},{revise:false},{revise:true,context:'B'}]){
  const [a]=practice(branch(),'control','acb',options).attempts;
  assert.equal(a.origin,'search');
}
const [borrow]=practice(branch(),'copy','ab',enabled).attempts;
assert.deepEqual([borrow.origin,borrow.source],['borrow','parent']);
const [single]=practice(branch(),'single','a',enabled).attempts;
assert.equal(single.origin,'search');
const [fallback]=practice(branch(),'fallback','ccc',enabled).attempts;
assert.equal(fallback.origin,'search');
console.log('PASS opt-in, context, borrow, single-skill precedence and fallback');

function revision(agent,id,path,kind,at,source){
  const event=practice(agent,id,path,enabled);
  const [a]=event.attempts;
  assert.deepEqual([a.origin,a.source,a.edit],['revise',source,{kind,at}]);
  const saved=agent.snapshot();
  const restored=restoreCore(saved);
  for(const c of [agent,restored]){
    const duplicate=c.practice(request(id,path,enabled),tools,()=>{throw Error('feedback replayed');});
    assert.deepEqual(duplicate,event);
    assert.equal(c.snapshot(),saved);
  }
  const bad=JSON.parse(saved);
  const wrong=bad.events.find(e=>e.id===id).attempts[0].edit;
  wrong.at=at===0?1:0;
  assert.throws(()=>restoreCore(JSON.stringify(bad)));
  console.log(id,path,kind,at,source);
}
revision(branch(),'prefix','cab','insert',0,'parent');
const repeated=practice(branch(),'tie','aab',enabled).attempts[0];
assert.deepEqual([repeated.origin,repeated.source,repeated.edit],['revise','parent',{kind:'insert',at:0}]);
console.log('PASS repeated insertion uses lowest position');
revision(branch(),'replace','ac','replace',1,'parent');
const longer=fresh();
practice(longer,'long','acb');
revision(longer,'short','ab','delete',1,'long');
const tree=branch();
revision(tree,'middle','acb','insert',1,'parent');
for(const [goal,path] of [['parent','ab'],['middle','acb']]){
  const copy=restoreCore(tree.snapshot());
  const [a]=practice(copy,'repeat',path,{goal,examples:[],input:7,revise:true}).attempts;
  assert.deepEqual([a.origin,a.source],['reuse',goal]);
}
console.log('PASS both branches reusable, idempotence, restore and position tampering');

const scan=branch().practice({id:'scan',goal:'scan',context:'A',input:2,budget:64,revise:true},tools,()=>false);
const paths=scan.attempts.map(a=>a.path.join(''));
assert.equal(paths.length,39);
assert.equal(new Set(paths).size,39);
assert.deepEqual(paths.slice(0,4),['a','b','c','ab']);
assert.equal(scan.checked,39);
const temp=branch();
practice(temp,'middle','acb',{revise:true,temporary:true});
assert.equal(temp.snapshot(),seed);
const failed=branch();
practice(failed,'middle','acb',enabled,false);
for(const agent of [temp,restoreCore(failed.snapshot())]){
  const [a]=practice(agent,'retry','acb',enabled).attempts;
  assert.deepEqual([a.origin,a.source],['revise','parent']);
  const [old]=practice(agent,'old','ab',{goal:'parent',examples:[],input:8}).attempts;
  assert.deepEqual([old.origin,old.source],['reuse','parent']);
}
console.log('PASS 39 distinct candidates, temporary and failed revisions isolated');
