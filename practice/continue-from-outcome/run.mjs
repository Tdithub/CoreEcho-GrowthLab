import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root = process.cwd();
assert.deepEqual(readdirSync(root),[]);
const keys = ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for (const k of keys) assert.equal(process.env[k],root);
isolate(root,'continue-from-outcome');
const {createCore,restoreCore} = await import('../../framework/core.mjs');
const {codes,hypotheses,plan,freeze} = await import('../second-choice/decision.mjs');
const {filter,vote} = await import('./choose.mjs');
const context = 'canvas', readers = ['U','F','D'];
const points = Array.from({length:9},(_,i)=>1<<i);
const images = Array.from({length:512},(_,i)=>i).filter(x=>points.filter(b=>x&b).length===3);
const pairs = images.flatMap(x=>images.filter(y=>x!==y).map(y=>[x,y]));
assert.equal(pairs.length,6972);
assert.equal(hypotheses.length,33);

function prepare(reverse,changed) {
  const permutations = [[2,0,1,5,3,4,8,6,7],[6,7,8,0,1,2,3,4,5],
    [6,3,0,7,4,1,8,5,2],[2,1,0,5,4,3,8,7,6]];
  const tools = Object.fromEntries(codes.map((c,i)=>{
    const j = reverse ? 3-i : i;
    return [c,x=>{
      const perm = j===0 && changed && (x & (x-1)) ? [1,2,0,4,5,3,7,8,6] : permutations[j];
      return perm.reduce((v,b,k)=>v|(((x>>b)&1)<<k),0);
    }];
  }));
  const core = createCore({id:'pixels',skills:codes,maxDepth:2}), demos = [];
  for (const c of codes) for (const input of points) {
    demos.push(core.act({context,id:`s${demos.length+1}`,input,path:[c]},tools));
  }
  const snapshot = core.snapshot(), history = [...restoreCore(snapshot).associate({context})].reverse();
  assert.deepEqual(history,demos);
  const {table,offers} = plan(history,images);
  const firsts = freeze(pairs.flatMap(([x,y])=>{
    const path = offers[x][y]?.[0];
    return path ? [{x,y,expected:table[x].find(p=>p.path===path)}] : [];
  }));
  return {reverse,changed,tools,demos,snapshot,table,firsts};
}
function trace(core,id,data,refs) {
  core.trace({id,context,content:JSON.stringify(data),refs:[...new Set(refs)]});
}
function act(core,tools,id,input,desired,path) {
  const r = core.act({id,context,input,desired,path:[...path]},tools);
  assert.deepEqual(core.result(id),r);
  assert.equal(r.steps.length,path.length+1);
  assert.equal(r.met,r.output===desired);
  return freeze(r);
}
function firstRound(w) {
  w.rows = freeze(w.firsts.map(({x,y,expected})=>{
    const core = restoreCore(w.snapshot);
    trace(core,'forecast',{x,y,expected},expected.refs.flat());
    const first = act(core,w.tools,'first',x,y,expected.path);
    if (first.met) return {first,expected};
    trace(core,'verdict',{met:first.met},['first','forecast']);
    const base = core.snapshot();
    const stop = restoreCore(base);
    trace(stop,'pause',{source:'first',index:first.steps.length-1},['first','verdict']);
    return {first,expected,base,paused:stop.snapshot()};
  }));
}
function open(item,pos) {
  const core = restoreCore(pos==='P'?item.paused:item.base);
  const first = core.result('first');
  assert.deepEqual(first,item.first);
  const index = pos==='S'?0:pos==='M'?1:first.steps.length-1;
  if (pos==='P') assert.deepEqual(JSON.parse(core.fragment('pause').content),{source:'first',index});
  return {core,first,index};
}
function decide(item,table,reverse=false) {
  const positions = item.first.steps.length===3 ? 'SMFP' : 'SFP';
  const keys = [...positions].flatMap(p=>readers.map(m=>p+m));
  const choices = {};
  for (const key of reverse ? [...keys].reverse() : keys) {
    const [pos,m] = key, {first,index} = open(item,pos);
    const {input,desired,path,steps,met} = first;
    const ids = m==='U' ? [0] : filter(table,input,desired,path,m==='F'?{met}:{steps});
    choices[key] = {index,ids,...vote(table,steps[index],desired,ids)};
  }
  for (const m of readers) assert.deepEqual(choices['P'+m],choices['F'+m]);
  assert.ok(choices.SD.ids.every(i=>choices.SF.ids.includes(i)));
  return freeze({keys,choices});
}
function branch(item,key,choice,keep) {
  const {core,first,index} = open(item,key[0]);
  assert.equal(index,choice.index);
  const start = first.steps[index];
  trace(core,'choice',{reader:key[1],source:'first',start,...choice},['first',key[0]==='P'?'pause':'verdict']);
  const row = choice.action ? act(core,item.tools,'extra',start,first.desired,choice.action) : null;
  assert.deepEqual(core.result('first'),first);
  return {row,saved:keep ? core.snapshot() : null};
}
function execute(w,item,decision) {
  const {keys,choices} = decision, results = {}, saves = {};
  const trial = {...item,tools:w.tools};
  for (const key of keys) {
    const {row,saved} = branch(trial,key,choices[key],key[1]==='D' && item.first.steps.length===3);
    results[key] = row;
    if (saved) saves[key] = saved;
  }
  for (const key of [...keys].reverse()) {
    const {row} = branch(trial,key,choices[key],false);
    assert.deepEqual(row,results[key]);
  }
  for (const m of readers) assert.deepEqual(results['P'+m],results['F'+m]);
  assert.equal(open(item,'P').core.snapshot(),item.paused);
  assert.equal(open(item,'S').core.snapshot(),item.base);
  return freeze({choices,results,saves});
}
const orders = [false,true].map(reverse=>[prepare(reverse,false),prepare(reverse,true)]);
for (const [normal,counter] of orders) {
  assert.equal(normal.snapshot,counter.snapshot);
  assert.deepEqual(normal.firsts,counter.firsts);
}
const worlds = orders.flat();
for (const w of worlds) firstRound(w);
for (const w of worlds) w.plans = freeze(w.rows.map(item=>{
  if (!item.base) return null;
  const decision = decide(item,w.table);
  assert.deepEqual(decide(item,w.table,true),decision);
  return decision;
}));
for (const w of worlds) w.branches = freeze(w.rows.map((item,i)=>item.base ? execute(w,item,w.plans[i]) : null));
const {score} = await import('./score.mjs');
const archive = {protocol:'D2d-1-3ffa765',codes,readers,hypotheses,images,orders:{},examples:{}};
for (const [normal,counter] of orders) {
  const name = normal.reverse?'reverse':'forward';
  archive.orders[name] = {snapshot:normal.snapshot,normal:score(normal,pairs,archive.examples),
    counter:score(counter,pairs,archive.examples)};
}
for (const kind of ['continue','rollback','rollbackNeverMet']) archive.examples[kind] ??= null;
console.log(JSON.stringify(archive));
