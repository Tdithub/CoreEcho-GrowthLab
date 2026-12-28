import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'transfer');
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
const scope={goal:'tile',context:'new'};
const input=pack([7,1,1,1,3,0,0]);
const check=restoreCore(snapshot);
const branch=check.experiences({skills:['flip','turn']});
assert.equal(branch.length,5);assert.equal(check.experiences({limit:64}).length,9);
assert.deepEqual(branch.map(p=>p.id),['sail','boot','flag','arrow','fish']);
for(const [name,answer] of Object.entries({transpose:[31,17,1,0,0,0,0],mirror:[112,64,64,64,96,0,0]})){
  for(const context of [null,'A','B']){
    const c=restoreCore(snapshot);
    const point=context&&c.experiences({skills:['turn','flip'],context,limit:1})[0];
    assert.deepEqual(c.evidence(scope),[]);
    const req={...scope,id:'new-hook',input,budget:1,memoryLimit:8};
    if(point)req.hint={id:point.id,index:point.index};
    const e=c.practice(req,tools,v=>v===pack(answer));
    assert.equal(e.basis.length,0);
    assert.equal(c.evidence(scope).length,1);
    assert.deepEqual(c.experiences({goal:'stamp'}),check.experiences({goal:'stamp'}));
    const restored=restoreCore(c.snapshot());
    if(point){
      const descendants=restored.experiences({parentId:point.id,goal:'tile',skills:['turn','flip']});
      assert.deepEqual(descendants.map(a=>[a.id,a.ok]),[['new-hook',e.ok]]);
      assert.deepEqual(restored.experiences({source:point.id}),[]);
    }
    assert.deepEqual(restored.experiences(scope),c.experiences(scope));
    assert.equal(restored.experiences({limit:64}).length,10);
    const a=e.attempts[0];
    console.log(name,context??'none',a.source,a.path.join('>'),rows(a.steps.at(-1)).join(','),a.ok);
    assert.equal(a.ok,name==='transpose'?context==='A':!context);
  }
}
