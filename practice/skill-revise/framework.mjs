import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'revision');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const read=f=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url)));
const tools={'0':x=>(x+1)%64,'1':x=>63-x,'2':x=>3*x%64,'3':x=>8*(x%8)+Math.floor(x/8)};
const answer=(code,x)=>[...code].reduce((v,k)=>tools[k](v),x);
function practice(c,id,goal,input,examples,code,revise=false){
  const req={id,goal,context:'lab',input,budget:2,examples:examples.map(x=>[x,answer(code,x)]),revise};
  return c.practice(req,tools,v=>v===answer(code,input));
}
const rows=read('./results.json'),logs={},next=[];
let pairs=0;
for(const [p,s,targets] of rows){
  const c=createCore({id:'bud',skills:Object.keys(tools),maxDepth:4});
  practice(c,'first','a',s+8,[s],p);
  practice(c,'again','a',s+16,[],p);
  const state=c.snapshot();
  for(const [target,baseline,edit] of targets){
    for(const revise of [false,true]){
      const branch=restoreCore(state);
      const r=practice(branch,'new','b',s+40,[s+24,s+32],target,revise);
      assert.deepEqual([r.attempts.map(a=>[a.path.join(''),a.ok]),r.checked,r.calls],revise?edit:baseline);
      if(!revise)continue;
      const winner=r.attempts.at(-1);
      const kind=r.ok?(winner.edit?.kind??winner.origin):'failed';
      const stats=logs[kind]??={count:0,repeat:0,exact:0,original:0};
      stats.count++;
      const saved=branch.snapshot(),later=restoreCore(saved);
      assert.equal(later.snapshot(),saved);
      assert.deepEqual(later.experiences({goal:'a'}),c.experiences({goal:'a'}));
      if(r.ok){
        const reused=practice(later,'next','b',s+48,[],target);
        assert.equal(reused.attempts[0].source,'new');
        stats.repeat+=Number(reused.attempts[0].ok);
        stats.exact+=Number(Array.from({length:64},(_,x)=>x).every(x=>answer(winner.path,x)===answer(target,x)));
      }
      const original=practice(later,'return','a',s+56,[],p);
      stats.original+=Number(original.attempts[0].ok);
    }
    pairs++;
  }
}
assert.equal(pairs,3072);
console.log('paired',pairs,JSON.stringify(logs));
const saved=read('../skill-bud/snapshots.json');
for(const [i,code] of ['2000','2233'].entries()){
  const c=restoreCore(JSON.stringify(saved[i]));
  const trial=practice(c,'revision','c',0,[3,7,14,31],code,true);
  const reuse=practice(c,'repeat','c',53,[],code);
  const old=practice(c,'old','b',0,[],i?'2233':'0000');
  console.log(i,...[trial,reuse,old].map(r=>JSON.stringify(r.attempts.map(a=>[a.path.join(''),a.origin,a.source,a.ok]))));
  assert.deepEqual(JSON.parse(c.snapshot()).events.slice(0,3),saved[i].events);
  const state=c.snapshot();assert.equal(restoreCore(state).snapshot(),state);
  next.push(JSON.parse(state));
}
const test=createCore({id:'trace',skills:['0','1','2','3'],maxDepth:4});
for(const code of ['01','02','03']){
  const result=practice(test,code,code,42,[0,1,2,3,17],code,code==='03');
  assert.equal(result.attempts.at(-1).path.join(''),code);
}
const tampered=JSON.parse(test.snapshot());
const child=tampered.events.at(-1).attempts.at(-1);
assert.equal(child.source,'02');child.source='01';
assert.throws(()=>restoreCore(JSON.stringify(tampered)),/provenance/);
const limit=createCore({id:'limit',skills:Array.from({length:16},(_,i)=>String(i)),maxDepth:6});
const nullOps=Object.fromEntries(Array.from({length:16},(_,i)=>[String(i),x=>x]));
const exhausted=limit.practice({id:'x',goal:'x',context:'lab',input:0,examples:[[0,1]],revise:true},nullOps,()=>{throw Error('unexpected attempt')});
assert.equal(exhausted.checked,4096);assert.equal(exhausted.stop,'search-limit');
console.log('PASS alternate parent rejected; search limit preserved');
if(process.argv[2]==='--save')console.log(JSON.stringify(next));
