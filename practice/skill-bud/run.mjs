import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'skill-bud');
const {createCore,restoreCore}=await import('../../framework/core.mjs');

const skills=['0','1','2','3'];
const tools={
  '0':x=>(x+1)%64,
  '1':x=>63-x,
  '2':x=>3*x%64,
  '3':x=>8*(x%8)+Math.floor(x/8)
};
const fresh=()=>createCore({id:'bud',skills:[...skills],maxDepth:4});
function target(code,x){
  for(const digit of code)x=tools[digit](x);
  return x;
}

function trial(agent,id,goal,input,code,examplesAt){
  const request={id,goal,input,context:'lab',budget:2,memoryLimit:0};
  if(examplesAt)request.examples=examplesAt.map(x=>[x,target(code,x)]);
  const expected=target(code,input);
  const {attempts,checked,calls}=agent.practice(request,tools,y=>y===expected);
  assert.ok(Number.isSafeInteger(checked)&&Number.isSafeInteger(calls));
  assert.ok(attempts.length<=2);
  return [attempts.map(a=>[a.path.join(''),a.ok,a.origin,a.source]),checked,calls];
}

const rows=[];
for(let n=0;n<64;n++){
  const p=n.toString(4).padStart(3,'0');
  for(let s=0;s<8;s++){
    const agent=fresh();
    const first=trial(agent,'first','a',s+8,p,[s]);
    const again=trial(agent,'again','a',s+16,p);
    const saved=agent.snapshot(),children=[];
    for(const j of skills){
      for(const code of [p+j,j+p]){
        const test=c=>trial(c,'new','b',s+40,code,[s+24,s+32]);
        children.push([code,test(restoreCore(saved)),test(fresh())]);
      }
    }
    assert.equal(children.length,8);
    rows.push([p,s,first,again,children]);
  }
}
assert.equal(rows.length,512);
console.log(JSON.stringify(rows));
