import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'parts');
const {restoreCore}=await import('../../framework/core.mjs');
const snapshot=fs.readFileSync(new URL('./studio.json',import.meta.url),'utf8').trim();
const pack=rows=>rows.reduceRight((n,r)=>128*n+r,0);
const rows=n=>Array.from({length:7},(_,i)=>Math.floor(n/128**i)%128);
function move(n,at){
  let out=0;
  for(let i=0;i<49;i++)if(Math.floor(n/2**i)%2)out+=2**at(i%7,Math.floor(i/7));
  return out;
}
const tools={flip:n=>move(n,(x,y)=>6-x+7*y),turn:n=>move(n,(x,y)=>6-y+7*x)};
const old=restoreCore(snapshot),context='workshop';
const L=[1,1,1,1,1,1,15],flag=[1,31,63,31,1,1,1];
// The old cover template no longer matches the requested upright cover.
const cover=pack([...flag].reverse()),insert=move(pack(flag),(x,y)=>6-y+7*(6-x));
const order=old.practice({id:'order',context,goal:'two-prints',input:pack(flag),
  examples:[[pack(L),pack([...L].reverse())]],budget:2},tools,(output,{steps})=>{
  const inside=steps[2]===insert;
  return {ok:inside&&output===pack(flag),parts:[{start:0,end:2,ok:inside,source:'insert-check'}]};
},{onAttempt:()=> 'stop'});
const pair=['flip','turn'];
assert.deepEqual(order.attempts[0].path,[...pair,'turn']);
assert.equal(order.attempts[0].steps.at(-1),cover);
assert.equal(order.ok,false);
assert.equal(old.local({path:pair,context})[0].ok,true);
assert.equal(old.local({path:['flip'],context})[0].ok,null);
assert.equal(old.local({path:['turn'],context}).length,2);
assert.equal(old.experiences({id:'order'}).length,1);
const saved=old.snapshot(),broken=JSON.parse(saved);
const last=broken.events.at(-1);last.attempts.push(last.attempts[0]);
assert.throws(()=>restoreCore(JSON.stringify(broken)),/duplicate attempted path/);
const hook=pack([7,1,1,1,3,0,0]);
for(const [goal,target] of [['insert',pack([0,0,0,0,64,68,124])],['mirror',pack([112,64,64,64,96,0,0])]]){
  for(const useParts of [false,true])for(const budget of [1,8]){
    const c=restoreCore(saved);
    const r=c.practice({id:'new',goal,context,input:hook,budget,useParts},tools,n=>n===target);
    const a=r.attempts[0];
    if(useParts)assert.deepEqual(a.partRef,{id:'order',index:0,start:0,end:2});
    assert.equal(r.ok,budget===8 || useParts===(goal==='insert'));
    assert.deepEqual(c.experiences({id:'order'}),old.experiences({id:'order'}));
    assert.deepEqual(c.local({path:pair,context}),restoreCore(c.snapshot()).local({path:pair,context}));
    console.log(goal,useParts,budget,r.ok,r.attempts.length,r.calls,a.path.join('>'),rows(a.steps.at(-1)).join(','));
  }
  const demo=goal==='insert'?move(pack(L),(x,y)=>6-y+7*(6-x)):move(pack(L),(x,y)=>6-x+7*y);
  for(const useParts of [false,true]){
    const c=restoreCore(saved);
    const r=c.practice({id:'guided',goal,context,input:hook,budget:1,useParts,examples:[[pack(L),demo]]},tools,n=>n===target);
    assert.equal(r.ok,true);
    console.log(goal,'guided',useParts,r.ok,r.attempts.length,r.calls,r.attempts[0].origin);
  }
}
