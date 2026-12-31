import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'])assert.equal(process.env[key],root);
isolate(root,'tentative');
const {createCore,restoreCore}=await import('../../framework/core.mjs');

function freeze(value){
  if(value && typeof value==='object' && !Object.isFrozen(value)){
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
const family=[];
for(const sign of ['x','15-x'])for(let d=0;d<=3;d++){
  const sum=x=>(sign==='x'?x:15-x)+d;
  family.push({rule:[sign,d,'add'],predict:sum});
  for(const m of [8,10,12,14]){
    family.push({rule:[sign,d,'wrap',m],predict:x=>sum(x)%m});
    family.push({rule:[sign,d,'cap',m],predict:x=>Math.min(sum(x),m-1)});
  }
}
assert.equal(family.length,72);
const named=freeze(family.map(({predict},i)=>({id:i,predict})));
const renamed=freeze(named.map(({predict},i)=>({id:`r${71-i}`,predict})));
const controls=[named.slice().reverse(),renamed,renamed.slice().reverse()];
const visible=({input,output})=>[input,output];

// One sign per candidate per observation, including candidates already contradicted.
function fit(models,rows){
  const signs=rows.map(([x,y])=>models.map(h=>h.predict(x)===y?'+':'-').join(''));
  const live=models.filter((_,i)=>signs.every(s=>s[i]==='+'));
  return {signs,live,comparisons:models.length*rows.length};
}
function plan(models,rows,pool){
  const {signs,live,comparisons}=fit(models,rows);
  const partitions=freeze(pool.map(x=>{
    const groups={};
    for(const h of live)(groups[h.predict(x)]??=[]).push(h.id);
    const pairs=n=>n*(n-1)/2;
    const split=pairs(live.length)-Object.values(groups).reduce((s,g)=>s+pairs(g.length),0);
    const distance=Math.min(...rows.map(([old])=>Math.abs(x-old)));
    return {x,groups,split,distance};
  }));
  const best=key=>partitions.reduce((a,b)=>b[key]>a[key] || (b[key]===a[key] && b.x<a.x)?b:a);
  const winner=best('split');
  const picks={split:winner.split?winner.x:null,min:Math.min(...pool),max:Math.max(...pool),far:best('distance').x};
  return freeze({signs,live:live.map(h=>h.id),comparisons,forecastCalls:live.length*pool.length,partitions,picks});
}
function answer(models,rows,questions){
  const {signs,live,comparisons}=fit(models,rows);
  const answers=questions.map(x=>{
    const values=new Set(live.map(h=>h.predict(x)));
    return values.size===1?[...values][0]:null;
  });
  return freeze({signs,live:live.map(h=>h.id),answers,comparisons,forecastCalls:questions.length*live.length});
}
function checkedAnswer(rows,questions){
  const result=answer(named,rows,questions);
  for(const models of controls)assert.deepEqual(answer(models,rows,questions).answers,result.answers);
  return result;
}
assert.equal(plan([],[[0,1]],[4]).picks.split,null);
assert.deepEqual(answer([],[],[5]).answers,[null]);

const worlds=['add','wrap8','wrap10','wrap12','wrap14','cap8','cap10','cap12','cap14'];
function environment(mirror,world){
  const m=Number(world.match(/\d+$/)?.[0]);
  return x=>{
    const u=mirror?15-x:x;
    if(world==='stress' && u===13)return 0;
    if(world.startsWith('wrap'))return (u+1)%m;
    if(world.startsWith('cap'))return Math.min(u+1,m-1);
    return u+1;
  };
}
let acts=0;
function observe(core,id,input,f,desired){
  const row=core.act({id,input,context:'integer',path:['op'],desired},{op:f});
  assert.equal(row.ok,null);
  assert.equal(row.met,desired===undefined?null:row.output===desired);
  acts++;
  return freeze(row);
}
function prepare(mirror){
  const at=u=>mirror?15-u:u;
  const pool=[4,6,8,10,12,14].map(at).sort((a,b)=>a-b);
  const questions=[5,7,9,11,13,15].map(at);
  const core=createCore({id:'tentative',skills:['op'],maxDepth:1});
  const old=[0,1,2,3].map(u=>observe(core,`o${u}`,at(u),environment(mirror,'add'),3));
  assert.deepEqual(old.map(r=>r.met),[false,false,true,false]);
  const snapshot=core.snapshot();
  const materials={all:old,met:old.filter(r=>r.met),miss:old.filter(r=>!r.met)};
  const plans={};
  for(const [name,records] of Object.entries(materials)){
    const rows=records.map(visible);
    const pre=plan(named,rows,pool);
    for(const models of controls)assert.deepEqual(plan(models,rows,pool).picks,pre.picks);
    plans[name]={ids:records.map(r=>r.id),...pre,none:checkedAnswer(rows,questions)};
  }
  const masked=old.map(({input,output})=>({input,output})).map(visible);
  assert.deepEqual(plan(named,masked,pool),plan(named,materials.all.map(visible),pool));
  const diagnostic=questions.map(x=>(mirror?15-x:x)+1);
  return freeze({mirror,pool,questions,snapshot,old,plans,diagnostic});
}
function probe({mirror,pool,questions,snapshot,old,plans},world){
  const f=environment(mirror,world);
  for(const r of old)assert.equal(f(r.input),r.output);
  return freeze(pool.map(x=>{
    const branch=restoreCore(snapshot);
    assert.equal(branch.snapshot(),snapshot);
    const measurement=observe(branch,'p',x,f);
    const timeline=JSON.parse(branch.snapshot()).memory.timeline;
    assert.equal(timeline.length,old.length+1);
    const groups={};
    for(const [name,pre] of Object.entries(plans)){
      const rows=old.filter(r=>pre.ids.includes(r.id)).map(visible);
      const post=checkedAnswer([...rows,visible(measurement)],questions);
      assert.deepEqual(post.signs.slice(0,-1),pre.signs);
      assert.deepEqual(post.live,pre.partitions.find(p=>p.x===x).groups[measurement.output]??[]);
      groups[name]=post;
    }
    return {measurement,groups};
  }));
}
const setups=[prepare(false),prepare(true)];
const trials=freeze(setups.map(setup=>Object.fromEntries([...worlds,'stress'].map(w=>[w,probe(setup,w)]))));
assert.equal(acts,128);

// No held-out reference is evaluated until both directions and all branches are sealed.
function reference(mirror,world,x){
  const value=mirror?16-x:x+1;
  switch(world){
    case 'add':return value;
    case 'stress':return value===14?0:value;
    default:{
      const limit=parseInt(world.replace(/^\D+/,''),10);
      if(world.startsWith('cap'))return value>=limit?limit-1:value;
      return value-limit*Math.floor(value/limit);
    }
  }
}
function grade(answers,truth){
  let correct=0,wrong=0,wait=0;
  answers.forEach((y,i)=>y===null?wait++:y===truth[i]?correct++:wrong++);
  return [correct,wrong,wait];
}
function total(vectors){
  return vectors[0].map((v,i)=>v===null?null:vectors.reduce((s,row)=>s+row[i],0));
}
function score(setup,world,branches){
  const {mirror,old,questions,plans}=setup;
  const oracle=x=>reference(mirror,world,x);
  const matches=named.filter(h=>Array.from({length:16},(_,x)=>x).every(x=>h.predict(x)===oracle(x)));
  assert.equal(matches.length,world==='stress'?0:1);
  const trueId=matches[0]?.id??null;
  for(const r of [...old,...branches.map(b=>b.measurement)])assert.equal(r.output,oracle(r.input));
  const truth=questions.map(oracle);
  const groups={};
  for(const [name,pre] of Object.entries(plans)){
    const base=grade(pre.none.answers,truth)[0];
    function metrics(post,extra){
      const counts=grade(post.answers,truth);
      const excluded=trueId===null?null:Number(!post.live.includes(trueId));
      return [...counts,counts[0]-base,post.live.length,excluded,extra,post.comparisons,post.forecastCalls];
    }
    const none=metrics(pre.none,0);
    const points=branches.map(b=>{
      const post=b.groups[name];
      return {live:post.live,answers:post.answers,metrics:metrics(post,1)};
    });
    const strategies={none};
    for(const [k,x] of Object.entries(pre.picks))strategies[k]=x===null?none:points[setup.pool.indexOf(x)].metrics;
    strategies.uniformSum=total(points.map(p=>p.metrics));
    groups[name]={points,strategies};
  }
  const probes=branches.map(({measurement:r,groups:g})=>{
    const signs=g.all.signs.at(-1);
    for(const post of Object.values(g))assert.equal(post.signs.at(-1),signs);
    return [r.id,r.input,r.output,signs];
  });
  return {world,trueId,truth,diagnostic:grade(setup.diagnostic,truth),probes,groups};
}
function report(setup,i){
  const main=worlds.map(w=>score(setup,w,trials[i][w]));
  const stress=score(setup,'stress',trials[i].stress);
  const totals={diagnostic:total(main.map(w=>w.diagnostic))};
  for(const name of Object.keys(setup.plans)){
    const rows=main.map(w=>w.groups[name].strategies);
    totals[name]=Object.fromEntries(Object.keys(rows[0]).map(k=>[k,total(rows.map(r=>r[k]))]));
  }
  const {snapshot,old,...rest}=setup;
  return {...rest,snapshot:JSON.parse(snapshot),totals,main,stress};
}
const result={protocol:'GL-D02 C2 @3242d40',acts,metrics:['correct','wrong','wait','delta','remaining','trueExcluded','extraAct','fitComparisons','answerCalls'],uniformDivisor:6,rules:family.map(h=>h.rule),directions:setups.map(report)};
console.log(JSON.stringify(result).replaceAll('{"world":','\n{"world":').replaceAll('"totals":','\n"totals":'));
