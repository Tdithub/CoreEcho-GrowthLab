import assert from 'node:assert/strict';
import {readFileSync,readdirSync,openSync,readSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=process.cwd(),keys=['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for(const key of keys)assert.equal(process.env[key],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'shared-return');
const {restoreCore}=await import('../../framework/core.mjs');
const {policy}=await import('./policy.mjs');
const {steps}=await import('../local-uncertainty/reader.mjs');
const {environments,toolsFor}=await import('../local-uncertainty/worlds.mjs');
const json=JSON.stringify,sha=x=>createHash('sha256').update(x).digest('hex');
const load=p=>readFileSync(new URL(p,import.meta.url),'utf8');
function seal(x){
  if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(seal);Object.freeze(x);}
  return x;
}
const cross=load('../cross-canvas/results.json'),file=JSON.parse(cross);
const s=file.reports.find(w=>w.world==='stress').arms.find(a=>a.name==='G'&&!a.reverse).continued;
const prefix=seal(s.timeline.map(i=>file.records[i]));
const costs={save:0,reopen:0,setup:0,old:0,side:0,main:0};
function expand(suffix){return json({version:s.version,config:file.config,events:[],memory:{observations:[],timeline:prefix.concat(suffix)}});}
function open(suffix){
  costs.reopen++;
  const raw=expand(suffix),core=restoreCore(raw);
  assert.equal(core.snapshot(),raw);
  for(const t of core.traces())for(const id of t.refs)assert(core.fragment(id)||core.result(id));
  return core;
}
function save(core){
  costs.save++;
  const raw=core.snapshot(),suffix=JSON.parse(raw).memory.timeline.slice(prefix.length);
  assert.equal(expand(suffix),raw);return seal(suffix);
}
const base=open([]),project=({id,context,input,path,steps})=>({id,n:+context,x:input,path:path.join(''),out:steps.slice(1)});
const history=seal(prefix.filter(([k])=>k==='outcome').map(([,row])=>{
  assert.deepEqual(base.result(row.id),row);return project(row);
}));
assert.equal(history.length,138);assert.equal(base.result('one').output,104);
const {r,initial,vote,side,stats}=policy(history);
assert.equal(r.facts.length,139);assert.equal(initial.keep.length,6);
function act(core,w,kind,id,n,x,c){
  assert(core.result(id)==null);
  const row=core.act({id,context:String(n),input:x,path:[c]},toolsFor(w,n));
  assert.deepEqual(core.result(id),row);assert.deepEqual(row.steps,[x,row.output]);
  costs[kind]++;return steps([project(row)])[0];
}
const trace=(core,id,data,refs)=>core.trace({id,content:json(data),refs});
const peek=(core,id)=>JSON.parse(core.fragment(id).content);
const oldVote=vote(3,104,304,initial.keep);
assert(oldVote.paths.every(p=>p.first===oldVote.c));
const old=environments.map(w=>{
  const core=open([]),fact=act(core,w,'old','finishOld',3,104,oldVote.c);
  assert.equal(fact.y,304);const screen=r.screen(initial.keep,[fact]);assert.deepEqual(screen.keep,initial.keep);
  return {fact,screen};
});
const targets=[17+512,12+128,6+64]; // left one, right two, right one from {0,1,5}
const disagreement=r.choose(initial.keep,[{n:5,x:35}]);assert(disagreement.options[0].pairs>0);
function setup(w){
  const core=open([]),fact=act(core,w,'setup','start',5,(1<<20)|(1<<21)|1,'b');
  assert.equal(fact.y,35);const screen=r.screen(initial.keep,[fact]);assert.deepEqual(screen.keep,initial.keep);
  trace(core,'shared',{fact,screen},['start','one']);return {snapshot:save(core),fact};
}
function run(w,ready,name,provider=null){
  let core=open(ready);
  const {target}=peek(core,'task'),start=peek(core,'shared').fact;
  let keep=peek(core,'shared').screen.keep,x=start.y;
  const log=[],used=[],seen=new Set();
  function append(kind,fact,decision){
    const screen=r.screen(keep,[fact]),hit=kind==='main'&&fact.y===target;
    const effect=(keep.length>screen.keep.length?2:0)+(hit?1:0);
    log.push({kind,fact,decision,screen,effect});keep=screen.keep;
    assert.deepEqual(keep,r.screen(initial.keep,[start,...log.map(e=>e.fact)]).keep);
  }
  let sideStop=null;
  if(provider){
    for(const {fact} of provider.log.slice(0,provider.sideCount)){
      const source=provider.name,copy=structuredClone(fact);
      trace(core,copy.ref.split('/')[0],{source,copy},['task']);
      append('received',copy,{source});
    }
    sideStop='received';
  }else if(name==='forward'||name==='reverse'){
    for(;;){
      const {stop,decision}=side(keep,used,name==='reverse');
      if(stop){sideStop={stop,decision};break;}
      const {n,x}=decision.options[decision.pick];assert(!used.includes(x)&&x!==35);used.push(x);
      append('side',act(core,w,'side',`side${used.length}`,n,x,decision.tool),decision);
    }
  }else if(name==='fixedA'||name==='fixedB'){
    const c=name==='fixedA'?'a':'b';append('side',act(core,w,'side','side1',5,7,c),{fixed:c});sideStop='once';
  }
  const sideCount=log.length,back=keep;
  if(name!=='direct'){
    trace(core,'paused',{x,keep,sideStop},['task',...log.map(e=>e.fact.ref.split('/')[0])]);
    const pause=save(core);core=open(pause);
    assert.equal(core.result('start').output,35);assert.equal(core.result('one').output,104);
    assert.equal(peek(core,'task').target,target);
    const recovered=log.map(({fact,kind})=>{
      const id=fact.ref.split('/')[0];
      if(kind==='received'){
        const {source,copy}=peek(core,id);assert.equal(source,provider.name);return copy;
      }
      return steps([project(core.result(id))])[0];
    });
    assert.deepEqual(recovered,log.map(e=>e.fact));
    x=core.result('start').output;keep=r.screen(initial.keep,[start,...recovered]).keep;
    assert.deepEqual(peek(core,'paused').keep,keep);
  }
  let stop,terminal=null;
  for(;;){
    if(name==='idle'){stop='paused';break;}
    if(x===target){stop='goal';break;}
    if(!keep.length){stop='empty';break;}
    const state=json([x,keep]);if(seen.has(state)){stop='cycle';break;}
    seen.add(state);if(seen.size>2300*6){stop='guard';break;}
    const decision=vote(5,x,target,keep);
    if(!decision.c){stop='noPath';terminal=decision;break;}
    const f=act(core,w,'main',`main${log.length-sideCount+1}`,5,x,decision.c);
    append('main',f,decision);x=f.y;
  }
  const snapshot=save(core),copy=open(snapshot);
  assert.equal(copy.result('one').output,104);assert.equal(copy.result('start').output,35);
  assert.deepEqual(snapshot.slice(0,ready.length),ready);
  for(const e of log)if(e.kind!=='received')assert.deepEqual(steps([project(copy.result(e.fact.ref.split('/')[0]))])[0],e.fact);
  const total=log.length,provided=provider?sideCount:0;
  return seal({name,sideCount,provided,own:total-provided,total,first:stop==='goal'?total:null,sideStop,back,keep,x,stop,terminal,log,suffix:snapshot.slice(ready.length)});
}
const sequence=a=>a.log.map(e=>e.fact);
const hit=(a,budget)=>a.first!==null&&a.first<=budget;
const worlds=environments.map(w=>{
  const shared=setup(w);
  const trials=targets.map(target=>{
    const core=open(shared.snapshot);trace(core,'task',{target},['shared']);const ready=save(core);
    const direct=run(w,ready,'direct'),pause=run(w,ready,'pause'),idle=run(w,ready,'idle');
    assert.deepEqual(direct.log,pause.log);assert.equal(idle.total,0);
    const arms=[direct,pause,idle];
    for(const name of ['forward','reverse','fixedA','fixedB']){
      const active=run(w,ready,name),received=run(w,ready,`from-${name}`,active);
      assert.deepEqual(sequence(active),sequence(received));assert.deepEqual(active.keep,received.keep);
      assert.deepEqual(active.log.slice(active.sideCount),received.log.slice(received.sideCount));
      arms.push(active,received);
    }
    assert.deepEqual(save(open(ready)),ready);assert.deepEqual(save(open(ready.concat(idle.suffix))),ready.concat(idle.suffix));
    const cuts=arms.map(a=>({directAtArm:hit(direct,a.total),armAtDirect:hit(a,direct.total),sameAs:arms.find(b=>json(sequence(a))===json(sequence(b))).name}));
    return {target,ready,arms,cuts};
  });
  return {w,shared,trials};
});
const activity=seal({history,initial,models:r.models,disagreement,oldVote,old,worlds,costs,cache:stats()});
const activityHash=sha(json(activity));
// Only extract the question array. Do not parse score objects until forecasts are sealed.
const archive='../local-uncertainty/results.json';
function questionsOnly(){
  const fd=openSync(new URL(archive,import.meta.url),'r'),byte=Buffer.alloc(1);
  try{
    let raw='';
    while(readSync(fd,byte)===1){
      raw+=String.fromCharCode(byte[0]);
      if(raw.endsWith(']')){
        const part=raw.match(/"questions":(\[\{[^\]]+\}\])$/);
        if(part)return JSON.parse(part[1]);
      }
    }
    throw Error('missing questions');
  }finally{closeSync(fd);}
}
const questions=seal(questionsOnly());
for(const [g,n] of Object.entries({new:72,pixel:136,seen:3,replay:1}))assert.equal(questions.filter(q=>q.group===g).length,n);
const forecasts=[],byHistory=new Map();
function predict(extra){
  const key=json(extra);
  const keep=r.screen(initial.keep,extra).keep,answers=r.forecast('rules',keep,questions,extra).map(p=>p.answer);
  if(byHistory.has(key)){
    const i=byHistory.get(key);assert.deepEqual(forecasts[i],{extra,keep,answers});return i;
  }
  const i=forecasts.push({extra,keep,answers})-1;byHistory.set(key,i);return i;
}
const stages=worlds.map(({shared,trials})=>trials.map(({arms})=>arms.map(a=>{
  const extra=[shared.fact,...sequence(a)];return [1,1+a.sideCount,extra.length].map(k=>predict(extra.slice(0,k)));
})));
const cuts=worlds.map(({shared,trials})=>trials.map(({arms})=>arms.map(a=>{
  const direct=arms[0];
  const at=(b,k)=>predict([shared.fact,...sequence(b).slice(0,k)]);
  return [at(direct,a.total),at(a,direct.total)];
})));
const plans=seal({questions,forecasts,stages,cuts}),plansHash=sha(json(plans));
const {grade}=await import('./grade.mjs');
const scores=grade(activity,plans,JSON.parse(load(archive)));
assert.equal(sha(json(activity)),activityHash);assert.equal(sha(json(plans)),plansHash);
assert.deepEqual(readdirSync(process.cwd()),[]);
console.log(json({hashes:{activityHash,plansHash,cross:sha(cross),archive:sha(load(archive))},activity,plans,scores}));
