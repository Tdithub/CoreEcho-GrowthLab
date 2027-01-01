import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd(), keys=['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for(const key of keys) assert.equal(process.env[key],root);
isolate(root,'cross-canvas');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const {learn,codes,order,family,paths}=await import('./reader.mjs');
const {first,pool,tests,worlds,tools,score}=await import('./environment.mjs');
const make=()=>createCore({id:'pixels',skills:codes,maxDepth:2});
const json=JSON.stringify;
function lock(x) {
  if(x && typeof x==='object' && !Object.isFrozen(x)) {
    for(const v of Object.values(x)) lock(v);
    Object.freeze(x);
  }
  return x;
}
lock(tests); lock(pool); lock(first); lock(family);
function execute(core,env,cost,id,n,input,path,desired) {
  assert.equal(core.result(id)==null,true);
  const row=core.act({context:String(n),id,input,path:[...path],desired},env);
  assert.equal(row.path.join(''),path);
  assert.equal(row.steps[0],input);
  assert.equal(row.steps.length,row.path.length+1);
  assert.equal(row.output,row.steps.at(-1));
  assert.deepEqual(row,core.result(id));
  cost.calls+=row.steps.length-1;
  return lock(row);
}
function note(core,id,data,refs=[]) {
  core.trace({id,content:json(data),refs:[...new Set(refs)]});
}
const restore=s=>{
  const core=restoreCore(s);
  assert.equal(core.snapshot(),s);
  for(const t of core.traces()) {
    JSON.parse(t.content);
    for(const ref of t.refs) assert(core.fragment(ref)||core.result(ref));
  }
  return core;
};
const records=[], ids=new Map(), forecasts=[], plans=new Map();
function intern(array,index,value) {
  const key=json(value);
  if(!index.has(key)) index.set(key,array.push(lock(value))-1);
  return index.get(key);
}
function save(core) {
  const text=core.snapshot(), data=JSON.parse(text);
  const timeline=data.memory.timeline.map(entry=>intern(records,ids,entry));
  data.memory.timeline=timeline.map(id=>records[id]);
  assert.equal(restore(json(data)).snapshot(),text);
  return {version:data.version,timeline};
}
const training=make(), trainingCost={calls:0}, demos=[];
for(const n of [3,5]) for(const c of codes) for(let i=0;i<n*n;i++) {
  demos.push(execute(training,tools(n,{}),trainingCost,`s${demos.length+1}`,n,1<<i,c));
}
assert.equal(trainingCost.calls,136);
const trained=save(training), base=training.snapshot();
const reader=learn(demos);
const opening=lock(reader.opening(first));
assert.equal(opening.pick,'ab');
assert.deepEqual(opening.forecasts.find(f=>f.path===opening.pick).steps,[19,38,304]);
note(training,'before',opening,opening.forecasts.flatMap(f=>f.refs));
const ready=training.snapshot(), task=lock({...first,path:opening.pick});
const sessions=worlds.map(w=>{
  const core=restore(ready), cost={calls:0};
  const row=execute(core,tools(3,w),cost,'one',3,first.x,opening.pick,first.y);
  assert.deepEqual(row.steps,!w.tool?[19,38,304]:w.tool==='a'?[19,13,104]:[19,38,104]);
  const snapshot=core.snapshot();
  const stopped=restore(snapshot);
  note(stopped,'stop',{choice:null,reason:'explicit pause'},['before','one']);
  const stop=save(stopped), reopened=restore(stopped.snapshot());
  assert.deepEqual(reopened.result('one'),row);
  assert.deepEqual(JSON.parse(reopened.fragment('before').content),opening);
  assert.equal(stop.timeline.filter(i=>records[i][0]==='outcome').length,demos.length+1);
  assert.equal(cost.calls,2);
  return {w,core:snapshot,row,report:{world:w.name,firstCalls:cost.calls,stop,stopCalls:0,arms:[]}};
});
const unambiguous=new Map();
function check(key,value) {
  const k=json(key);
  if(unambiguous.has(k)) assert.deepEqual(value,unambiguous.get(k));
  else unambiguous.set(k,value);
}
function project(s,view) {
  if(view==='blind') return null;
  const {row,w}=s;
  if(view==='met') return {met:row.met};
  if(view==='end') return {output:row.output};
  if(view==='swap') {
    const other=sessions.find(t=>t.w.tool && t.w.tool!==w.tool && t.w.dx===w.dx && !t.w.threeOnly);
    assert.equal(other.row.output,row.output);
    s.report.middleDonor={world:other.w.name,record:'one',step:1};
    return {steps:[row.input,other.row.steps[1],row.output]};
  }
  return {steps:row.steps};
}
function branch(s,reverse,name,view,policy='stop',timing='old-first',source=null) {
  const alphabet=order(reverse), cost={calls:0}, core=restore(s.core);
  const observed=lock(project(s,view));
  let models=name==='A'?['union']:family, previous='before';
  function record(id,data,refs=[]) {
    note(core,id,data,[previous,...refs]); previous=id;
  }
  function revise(id,observation,sourceId) {
    const review=reader.filter(models,lock(observation));
    record(id,{observation,review},[sourceId]);
    models=review.keep;
  }
  function look() {
    if(observed) revise('old',{task,seen:observed},'one');
  }
  if(timing==='old-first') look();
  const prior=models;
  const choice=reader.choose(prior,pool,alphabet,policy);
  if(source) assert.equal(choice.pick,source.pick);
  check([alphabet,policy,prior],choice);
  record('choose',{name,view,timing,alphabet,prior,choice,borrow:source?.name??null});
  const {pick}=choice;
  let probe=null;
  if(pick) {
    if(source) {
      probe=source.probe;
      record('shared',{probe,from:source.name});
    } else probe=execute(core,tools(pool.n,s.w),cost,'probe',pool.n,pool.x,pick);
    assert.equal(probe.desired,null);
    assert.equal(probe.path.join(''),pick);
    revise('new',{task:{...pool,path:pick},seen:{output:probe.output}},source?'shared':'probe');
  }
  if(timing==='new-first') look();
  const predictions=reader.predict(models,tests,alphabet);
  const forecast=intern(forecasts,plans,predictions);
  check([alphabet,view,observed,policy,timing,probe?.output??null,name==='A'],{pick,models,forecast});
  record('predict',{models,forecast,selection:'nonempty unanimity; length then alphabet'});
  const continued=save(core);
  assert.deepEqual(core.result('one'),s.row);
  assert.deepEqual(JSON.parse(core.fragment('before').content),opening);
  assert.equal(cost.calls,source?0:Number(!!pick));
  const arm=lock({reverse,name,prior,pick,models,forecast,probeCalls:cost.calls,budgetUsed:Number(!!pick),continued});
  s.report.arms.push(arm);
  return {...arm,probe};
}
for(const s of sessions) for(const reverse of [false,true]) {
  const run=(...args)=>branch(s,reverse,...args);
  run('A','blind');
  for(const [name,view] of [['B','met'],['C','end'],['D','full']]) {
    run(name,view);
    if(name!=='D') run(name+'+',view,'max');
  }
  const g=run('G','full','max');
  const passive=run('passive','full',g.pick??'stop','old-first',g);
  assert.equal(passive.forecast,g.forecast);
  assert.deepEqual(passive.models,g.models);
  run('masked','blind',g.pick??'stop','old-first',g);
  if(s.w.tool && !s.w.threeOnly) {
    run('E','swap'); run('E+','swap','max');
  }
  for(const c of ['a','b']) {
    const f=run('F'+c,'full',c);
    const early=run('early'+c,'full',c,'new-first');
    assert.deepEqual(f.probe,early.probe);
    assert.deepEqual(f.models,early.models);
    assert.equal(f.forecast,early.forecast);
    run('only'+c,'blind',c,'old-first',f);
  }
}
const reports=lock(sessions.map(s=>s.report));
lock(records); lock(forecasts);
const seal=json([reports,records,forecasts]);
const union=forecasts[reports[0].arms[0].forecast];
const scores=sessions.map(({w,report})=>score(w,make,execute,report.arms,forecasts,union));
assert.equal(json([reports,records,forecasts]),seal);
const main={forward:{},reverse:{}};
for(const [i,{arms,middleDonor}] of reports.entries()) {
  if(!middleDonor) continue;
  for(const [j,{name,reverse,pick}] of arms.entries()) {
    const byOrder=reverse?main.reverse:main.forward;
    const row=byOrder[name]??={picks:[],single:[0,0,0],draw:[0,0,0],reachable:0,missed:0,retry:[0,0,0]};
    row.picks.push(pick);
    const {groups}=scores[i].scores[j];
    for(const [k,key] of ['right','wrong','defer'].entries()) {
      for(const kind of ['single','draw']) row[kind][k]+=groups.new3[kind][key]+groups.new4[kind][key];
      row.retry[k]+=groups.retry.draw[key];
    }
    for(const key of ['reachable','missed']) row[key]+=groups.new3.draw[key]+groups.new4.draw[key];
    assert.equal(reverse,j>=arms.length/2);
  }
}
const costs={training:trainingCost.calls,opening:0,probes:0,truth:0,submissions:0};
console.error(json(main));
for (const [i,{world,arms,firstCalls}] of reports.entries()) {
  costs.opening+=firstCalls;
  costs.truth+=scores[i].truthCalls;
  for (const [j,a] of arms.entries()) {
    const {groups,submittedCalls}=scores[i].scores[j];
    costs.probes+=a.probeCalls;
    costs.submissions+=submittedCalls;
    if(a.name==='G' || (world==='stress' && !a.reverse)) {
      const counts=r=>[r.right,r.wrong,r.defer].join('/');
      console.error(world,a.reverse?'-':'+',a.name,a.pick,a.models.join(','),
        ...[groups.new3,groups.new4].flatMap(g=>[counts(g.single),counts(g.draw)]),counts(groups.other.single));
    }
  }
}
console.error(json(costs));

// Pure coordinate arithmetic checks after the freeze, not extra live pool trials.
let arithmeticChecks=0;
for(const n of [3,5]) for(const model of family) for(const path of paths(codes)) {
  for(let r=0;r<n;r++) for(let line=1;line<(1<<n);line++) {
    const x=line<<(n*r);
    let points=Array.from({length:n},(_,c)=>[r,c]).filter(([,c])=>line&(1<<c));
    const expected=[x];
    for(const c of path) {
      points=points.map(([a,b])=>{
        const [i,j]={a:[a,b+1],b:[a+1,b],c:[b,n-1-a],d:[a,n-1-b]}[c];
        const dx=c===model[0] && points.length>1 ? Number(model.slice(1)) : 0;
        return [i%n,(j+n+dx)%n];
      });
      expected.push(points.reduce((v,[i,j])=>v|(1<<(n*i+j)),0));
    }
    const actual=reader.simulate({n,x,path},model);
    assert.deepEqual(actual,expected);
    for(const y of actual) assert.equal(y.toString(2).split('1').length-1,points.length);
    arithmeticChecks++;
  }
}
assert.deepEqual(readdirSync(process.cwd()),[]);
console.log(json({config:JSON.parse(base).config,trainingCalls:trainingCost.calls,trained,task,pool,family,tests,
  arithmeticChecks,costs,main,reports,scores,records,forecasts}));
