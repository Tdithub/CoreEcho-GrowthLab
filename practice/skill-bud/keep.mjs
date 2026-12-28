import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'bud-keep');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const tools={'0':x=>(x+1)%64,'1':x=>63-x,'2':x=>3*x%64,'3':x=>8*(x%8)+Math.floor(x/8)};
const records=JSON.parse(fs.readFileSync(new URL('./results.json',import.meta.url)));
const snapshots=[];
for(const [p,s] of [['000',0],['223',1]]){
  const [,,first,again,children]=records.find(([code,x])=>code===p&&x===s);
  const [next,expected]=children.find(([code])=>code===p+p.at(-1));
  const agent=createCore({id:'bud',skills:Object.keys(tools),maxDepth:4});
  function practice(id,goal,input,xs,path,reference){
    const answer=x=>[...path].reduce((v,i)=>tools[i](v),x);
    const r=agent.practice({id,goal,context:'lab',input,budget:2,examples:xs.map(x=>[x,answer(x)])},tools,y=>y===answer(input));
    assert.deepEqual([r.attempts.map(a=>[a.path.join(''),a.ok,a.origin,a.source]),r.checked,r.calls],reference);
  }
  practice('first','a',s+8,[s],p,first);
  practice('again','a',s+16,[],p,again);
  practice('new','b',s+40,[s+24,s+32],next,expected);
  const saved=agent.snapshot();
  assert.equal(restoreCore(saved).snapshot(),saved);
  snapshots.push(JSON.parse(saved));
}
console.log(JSON.stringify(snapshots,null,2));
