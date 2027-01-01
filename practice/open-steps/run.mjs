import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';

const root = process.cwd();
assert.deepEqual(readdirSync(root),[]);
const keys = ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for (const k of keys) assert.equal(process.env[k],root);
const {isolate} = await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'open-steps');
const {createCore,restoreCore} = await import('../../framework/core.mjs');
const {codes,hypotheses,freeze} = await import('../second-choice/decision.mjs');
const {reader} = await import('./reader.mjs');
const context = 'canvas';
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
  return {reverse,changed,tools,demos,snapshot,begin:reader(history,images)};
}
function act(core,tools,i,input,desired,c) {
  const id = `act${i}`, row = core.act({context,id,input,desired,path:[c]},tools);
  assert.deepEqual(core.result(id),row);
  assert.deepEqual(row.steps,[input,row.output]);
  assert.deepEqual(row.path,[c]);
  assert.equal(row.met,row.output===desired);
  return row;
}

// On resumption reconstruct all external reader state from earlier real rows, not from the answers.
function walk(w,[x,y],update,resume=null,capture=null) {
  const core = restoreCore(resume ?? w.snapshot), policy = w.begin(x,y,update);
  const steps = [x], decisions = [];
  let path = '', checkpoint;
  for (;;) {
    const q = policy.next();
    decisions.push(q);
    if (q.stop) return {steps,path,decisions,stop:q.stop,visited:policy.visited(),checkpoint};
    if (capture===path.length) checkpoint = core.snapshot();
    const previous = resume && core.result(`act${path.length}`);
    const row = previous || act(core,w.tools,path.length,steps.at(-1),y,q.action);
    assert.equal(row.desired,y);
    assert.deepEqual(row.path,[q.action]);
    policy.observe(row);
    steps.push(row.output);
    path += q.action;
  }
}
const seed = 0x2b49d3d;
function blind(w,index,limit,random) {
  const [x,y] = pairs[index], steps = [x];
  let path = '', state = (seed ^ Math.imul(index+1,0x9e3779b9))>>>0;
  if (limit) {
    const core = restoreCore(w.snapshot);
    for (let i=0;i<limit;i++) {
      state = (Math.imul(1664525,state)+1013904223)>>>0;
      const c = codes[random ? state>>>30 : i%4];
      const row = act(core,w.tools,i,steps.at(-1),y,c);
      steps.push(row.output);
      path += c;
      if (row.met) break;
    }
  }
  return {path,steps};
}
function experiment(w,update) {
  const walks = freeze(pairs.map(pair=>walk(w,pair,update)));
  const controls = freeze(walks.map(({path},i)=>[false,true].map(r=>blind(w,i,path.length,r))));
  const examples = {};
  for (const kind of ['hit','miss']) {
    let index = -1;
    walks.forEach((v,i)=>{
      if ((v.stop==='hit')===(kind==='hit') && (index<0 || v.path.length>walks[index].path.length)) index=i;
    });
    const n = walks[index]?.path.length;
    if (index<0) { examples[kind] = null; continue; }
    if (!n) {
      assert.deepEqual(walk(w,pairs[index],update,w.snapshot),walks[index]);
      examples[kind] = {index,cut:0,checkpoint:null,initialOnly:true};
      continue;
    }
    const cut = Math.floor(n/2);
    const {checkpoint,...full} = walk(w,pairs[index],update,null,cut);
    assert.deepEqual({...full,checkpoint:undefined},walks[index]);
    assert.equal([...restoreCore(checkpoint).associate({context})].length,36+cut);
    assert.deepEqual(walk(w,pairs[index],update,checkpoint),walks[index]);
    examples[kind] = {index,cut,checkpoint};
  }
  return freeze({walks,controls,examples});
}
const orders = [false,true].map(r=>[prepare(r,false),prepare(r,true)]);
for (const [normal,counter] of orders) {
  assert.equal(normal.snapshot,counter.snapshot);
  for (const w of [normal,counter]) {
    w.update = experiment(w,true);
    w.union = experiment(w,false);
  }
}
freeze(orders);
const {score} = await import('./score.mjs');
console.log(JSON.stringify(score(orders,pairs,{protocol:'D2d-2A-2b49d3d',images,codes,hypotheses,seed})));
