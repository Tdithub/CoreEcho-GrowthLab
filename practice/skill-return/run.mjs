import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
isolate(root,'skill-return');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const tools={'0':x=>(x+1)%64,'1':x=>63-x,'2':x=>3*x%64,'3':x=>8*(x%8)+Math.floor(x/8)};
const apply=(path,x)=>[...path].reduce((v,k)=>tools[k](v),x);

function explains(path,history){
  return history.every(({input,examples,attempts})=>{
    if(!examples.every(([x,y])=>apply(path,x)===y))return false;
    const prediction=apply(path,input);
    return attempts.every(a=>(prediction===a.steps.at(-1))===a.ok);
  });
}

// No target code, branch label or future feedback enters this decision.
function select(policy,history,latest){
  if(policy==='base')return;
  const index=latest.attempts.length-1;
  const candidate=latest.attempts[index];
  if(!candidate?.ok)return;
  if(policy!=='blind'&&!explains(candidate.path,history))return;
  if(policy==='reject'){
    const previous=history.flatMap(e=>e.attempts).findLast(a=>a.ok);
    if(previous&&explains(previous.path,history))return;
  }
  return {id:latest.id,index};
}

function practice(c,code,id,goal,input,budget,examplesAt=[],hint){
  const req={id,goal,context:'lab',input,budget,memoryLimit:0,revise:id==='new'};
  if(examplesAt.length)req.examples=examplesAt.map(x=>[x,apply(code,x)]);
  if(hint)req.hint=hint;
  const expected=apply(code,input);
  return c.practice(req,tools,y=>y===expected);
}
function summary(event){
  const last=event.attempts.at(-1);
  assert.ok(last&&typeof last.ok==='boolean'&&Number.isSafeInteger(event.calls));
  return [last.path.join(''),last.ok,last.origin,event.calls];
}

const source=JSON.parse(fs.readFileSync(new URL('../skill-bud/results.json',import.meta.url)));
assert.equal(source.length,512);
const rows=[];
for(const [p,s] of source){
  const parent=createCore({id:'bud',skills:Object.keys(tools),maxDepth:4});
  const first=practice(parent,p,'first','a',s+8,2,[s]);
  const again=practice(parent,p,'again','a',s+16,2);
  const saved=parent.snapshot();
  for(const mode of ['same','different']){
    const branch=restoreCore(saved);
    const code=mode==='same'?p:[...p].map(k=>(Number(k)+1)%4).join('');
    const latest=practice(branch,code,'new','b',s+56,2,[s+24,s+32,s+40,s+48]);
    const after=branch.snapshot();
    const trials=['base','blind','fit','reject'].map(policy=>{
      const c=restoreCore(after);
      const hint=select(policy,[first,again],latest);
      const back=practice(c,p,'back','a',s+20,1,[],hint);
      const later=practice(c,p,'later','a',s+21,1);
      assert.equal(back.attempts[0].origin==='hint',Boolean(hint));
      return [Boolean(hint),summary(back),summary(later)];
    });
    rows.push([p,s,mode,summary(latest),trials]);
  }
}
assert.equal(rows.length,1024);
console.log(JSON.stringify(rows));
