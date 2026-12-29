import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'associate-check');
const {createCore,restoreCore}=await import('./core.mjs');

const tools={inc:x=>x+1,double:x=>2*x};
const c=createCore({id:'links',skills:Object.keys(tools),maxDepth:2});
const branch=(goal,context='A')=>({goal,context});
const old=branch('scale'),clean=branch('scale','B'),pending=branch('waiting');
function show(id,scope,input,output,source=id){
  c.observe({id,...scope,input,output,source});
  return c.ingest(id);
}
c.observe({id:'pending',source:'pending',...pending,input:0,output:1});
assert.deepEqual([...c.associate()],[]);
assert.equal(show('oldest',old,0,1),true);
assert.equal(show('copy',old,0,1,'oldest'),false);
assert.equal(show('zero',clean,0,0),true);
const two=c.practice({id:'two',...branch('source'),input:5,budget:2},tools,y=>y===10);
assert.deepEqual(two.attempts.map(a=>[a.path,a.ok]),[[['inc'],false],[['double'],true]]);
const twice={id:'two',index:1},failed={id:'two',index:0};
const pair=c.practice({id:'pair',...branch('compose'),input:7,budget:1,
  examples:[[2,6],[3,8]]},tools,y=>y===16);
assert.deepEqual(pair.attempts[0].path,['inc','double']);
assert.equal(pair.ok,true);

// At input 1 both single skills return 2; only the request example distinguishes them.
for(const [goal,input,ok,examples] of [
  ['positive',4,true,[]],['negative',4,false,[]],['collision',1,false,[]],
  ['equal',1,true,[]],['example',1,true,[[3,4]]]
]){
  const result=c.practice({id:goal,...branch(goal),input,budget:1,examples},tools,()=>ok);
  assert.deepEqual(result.attempts.map(a=>[a.path,a.ok]),[[['inc'],ok]]);
}
for(let i=1;i<=70;i++)assert.equal(show(`demo-${i}`,old,i,2*i),true);
assert.equal(show('latest',clean,5,10),true);
const saved=c.snapshot();
const all=[...c.experiences({limit:64}),...c.experiences({offset:64,limit:64})];
assert.equal(all.length,81);
assert.equal(all.at(-1).id,'oldest');
const preferred=(rows,skills)=>{
  const hit=r=>r.kind==='practice' && r.path.some(s=>skills.includes(s));
  return [...rows.filter(hit),...rows.filter(r=>!hit(r))];
};

function check(agent){
  const before=agent.snapshot();
  const it=agent.associate();
  assert.equal(it[Symbol.iterator](),it);
  for(let i=0;i<64;i++)assert.deepEqual(it.next(),{value:all[i],done:false});
  assert.deepEqual([...it],all.slice(64));
  assert.equal(it.next().done,true);
  const rows=q=>[...agent.associate(q)];
  const tags=q=>rows(q).map(r=>r.kind==='practice'?`${r.id}:${r.index}`:r.id);
  assert.deepEqual(tags({input:0}),['zero','oldest']);
  assert.deepEqual(tags({output:0}),['zero']);
  assert.deepEqual(tags({input:0,ok:true,...clean}),['zero']);
  assert.deepEqual(tags({ok:false}),['collision:0','negative:0','two:0']);
  assert.deepEqual(tags({input:5,output:6,ok:false,...branch('source')}),['two:0']);
  assert.deepEqual(tags({input:5,output:10,ok:false}),[]);
  assert.deepEqual(tags({goal:'scale',input:5}),['latest','demo-5']);
  assert.deepEqual(tags({context:'B'}),['latest','zero']);
  assert.deepEqual(tags(old),[...Array.from({length:70},(_,i)=>`demo-${70-i}`),'oldest']);
  for(const skills of [['double'],['inc'],['double','inc']]){
    assert.deepEqual(rows({skills}),preferred(all,skills));
    assert.deepEqual(rows({skills,context:'A',ok:true}),
      preferred(all.filter(r=>r.context==='A' && r.ok),skills));
  }
  const view=rows({skills:['double']});
  assert.equal(view[0].id,'pair');
  view[0].path[0]='changed';
  view[0].steps[0]=-1;
  view.at(-1).output=-1;
  assert.deepEqual(rows({}),all);

  const review=(scope,status,ref=twice)=>{
    assert.equal(agent.review(ref,tools,scope).status,status,JSON.stringify(scope));
  };
  review(pending,'unknown');
  review(branch('absent'),'unknown');
  review(clean,'compatible');
  review(old,'conflict'); // Only the 71st point in this branch disagrees.
  review(branch('source'),'compatible');
  review(branch('positive'),'conflict');
  review(branch('negative'),'compatible');
  review(branch('collision'),'conflict');
  review(branch('equal'),'compatible');
  review(branch('example'),'conflict');
  review(branch('compose'),'compatible',{id:'pair',index:0});
  assert.throws(()=>agent.review(failed,tools,clean));
  assert.deepEqual(rows({}),all);
  assert.equal(agent.snapshot(),before);
}
check(c);
check(restoreCore(saved));
assert.equal(c.snapshot(),saved);
console.log('PASS association continuation, soft ordering, filters, detached points and read-only branch review before/after restore');
