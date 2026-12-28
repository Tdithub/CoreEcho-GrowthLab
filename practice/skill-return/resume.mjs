import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'resume');
const {restoreCore}=await import('../../framework/core.mjs');
const states=JSON.parse(fs.readFileSync(new URL('../skill-revise/continuations.json',import.meta.url)));
const tools={'0':x=>(x+1)%64,'1':x=>63-x,'2':x=>3*x%64,'3':x=>8*(x%8)+Math.floor(x/8)};
const run=(path,x)=>path.reduce((v,k)=>tools[k](v),x);
function propose(state,mode){
  const records=state.events.filter(e=>e.goal==='b'&&e.context==='lab');
  const old=records.findLast(e=>e.ok).attempts.at(-1);
  const other=state.events.findLast(e=>e.context==='lab'&&e.goal!=='b'&&e.ok);
  const fits=p=>records.every(e=>e.examples.every(([x,y])=>run(p,x)===y)&&
    e.attempts.every(a=>(run(p,e.input)===a.steps.at(-1))===a.ok));
  const next=other.attempts.at(-1);
  const use=mode==='blind'||((mode==='fit'||(mode==='reject'&&!fits(old.path)))&&fits(next.path));
  return use?{id:other.id,index:other.attempts.length-1}:undefined;
}
const kept=[];
for(const [i,full] of states.entries())for(const pre of [true,false]){
  const state=structuredClone(full);
  if(pre){
    assert.equal(state.events.pop().id,'old');
    assert.deepEqual(state.memory.timeline.pop(),['practice','old']);
  }
  const target=i?x=>9*x%64:x=>(x+4)%64;
  for(const mode of ['base','blind','fit','reject']){
    const agent=restoreCore(JSON.stringify(state)),hint=propose(state,mode);
    const trial=(id,input,hint)=>agent.practice({id,input,context:'lab',goal:'b',hint},tools,y=>y===target(input));
    const back=trial('back',2,hint),later=trial('later',11);
    const history=JSON.parse(agent.snapshot());
    assert.deepEqual(history.events.slice(0,state.events.length),state.events);
    assert.equal(restoreCore(agent.snapshot()).snapshot(),agent.snapshot());
    if(!pre&&mode==='reject')kept.push(history);
    console.log(i,pre?'before':'after',mode,Boolean(hint),...[back,later].map(e=>e.attempts[0].path.join('')+':'+e.ok));
  }
}
if(process.argv.includes('--save'))console.log(JSON.stringify(kept));
