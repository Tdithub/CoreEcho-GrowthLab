import assert from 'node:assert/strict';
import {paths,methods} from './decision.mjs';

// Independent scorer moves each illuminated coordinate forward; no call to a physical tool.
function coordinates(x,path,{reverse,changed}) {
  const steps = [x];
  for (const c of path) {
    const input = steps.at(-1), multi = input.toString(2).split('1').length>2;
    let output = 0;
    for (let r=0;r<3;r++) for (let k=0;k<3;k++) if (input & (1<<(3*r+k))) {
      const [u,v] = [[r,(k+(changed&&multi?2:1))%3],[(r+1)%3,k],[k,2-r],[r,2-k]][(reverse?'dcba':'abcd').indexOf(c)];
      output += 2**(3*u+v);
    }
    steps.push(output);
  }
  return steps;
}
const all = [...methods,'blind','blind19'];
const keyed = fn=>Object.fromEntries(all.map(name=>[name,fn()]));
const group = ()=>({n:0,reachable:0,oldSolution:0,newOnly:0,allOldContainChanged:0,
  methods:keyed(()=>({hit:0,wrong:0,defer:0,steps:0,oldHit:0,newHit:0,newAttempts:0})),common:{}});
function add(group,solutions,old,values,changedCode) {
  group.n++;
  if (solutions.length) group[old.some(p=>solutions.includes(p))?'oldSolution':'newOnly']++;
  group.reachable += +!!solutions.length;
  if (old.length && old.every(p=>p.includes(changedCode))) group.allOldContainChanged++;
  for (const [i,name] of all.entries()) {
    const s = group.methods[name], v = values[name];
    if (!v) { s.defer++; continue; }
    s.hit += v.hit;
    s.wrong += 1-v.hit;
    s.steps += v.steps;
    s.oldHit += v.oldHit;
    s.newHit += v.newHit;
    s.newAttempts += v.newAttempts;
    for (const other of all.slice(i+1)) if (values[other]) {
      const row = group.common[`${name}/${other}`] ??= [0,0,0];
      row[0]++;
      row[1] += v.hit*(1-values[other].hit);
      row[2] += (1-v.hit)*values[other].hit;
    }
  }
}
function expectation(pool,solutions,old) {
  if (!pool.length) return null;
  const mean = fn=>pool.reduce((n,p)=>n+Number(fn(p)),0)/pool.length;
  const hit = mean(p=>solutions.includes(p)), oldHit = mean(p=>old.includes(p)&&solutions.includes(p));
  return {hit,oldHit,newHit:hit-oldHit,newAttempts:mean(p=>!old.includes(p)),steps:mean(p=>p.length)};
}
export function score(w,pairs) {
  const first = {hit:0,miss:0,defer:0,steps:0,reachable:0,missedReach:0};
  const groups = {all:group(),zero:group(),one:group(),many:group()};
  const trials = {}, audit = {}, byPair = new Map(w.cases.map(r=>[`${r.x}:${r.y}`,r]));
  for (const d of w.demos) assert.deepEqual(d.steps,coordinates(d.input,d.path,w));
  for (const [x,y] of pairs) {
    const key = `${x}:${y}`, item = byPair.get(key);
    const solutions = paths.filter(p=>coordinates(x,p,w).at(-1)===y);
    if (solutions.length) { first.reachable++; audit[key] = solutions; }
    if (!item) { first.defer++; first.missedReach += +!!solutions.length; continue; }
    const {first:r,difference,choice} = item;
    const path = r.path.join('');
    assert.deepEqual(r.steps,coordinates(x,path,w));
    assert.equal(r.met,solutions.includes(path));
    first.steps += r.steps.length-1;
    first[r.met?'hit':'miss']++;
    const trial = trials[key] = {one:[path,r.steps,difference]};
    if (r.met) continue;
    const old = choice.blindPool, other = paths.filter(p=>p!==path);
    trial.choice = choice;
    trial.two = {};
    const values = {};
    for (const [name,p] of Object.entries(choice.picks)) {
      const row = w.records[key][name];
      if (!p) { assert.equal(row,undefined); continue; }
      assert.deepEqual(row.steps,coordinates(x,p,w));
      assert.equal(row.met,solutions.includes(p));
      trial.two[name] = row.steps;
      const hit = +row.met, isNew = !old.includes(p) && p!==path;
      values[name] = {hit,steps:row.steps.length-1,oldHit:hit*old.includes(p),newHit:hit*isNew,newAttempts:+isNew};
    }
    values.blind = expectation(old,solutions,old);
    values.blind19 = expectation(other,solutions,old);
    for (const g of [groups.all,[groups.zero,groups.one,groups.many][Math.min(2,old.length)]]) {
      add(g,solutions,old,values,w.reverse?'d':'a');
    }
  }
  assert.equal(first.hit+first.miss+first.defer,pairs.length);
  assert.equal(first.miss,groups.all.n);
  assert.equal(first.reachable,first.hit+first.missedReach+groups.all.reachable);
  assert.equal(first.miss,groups.zero.n+groups.one.n+groups.many.n);
  if (!w.changed) assert.equal(first.miss,0);
  const final = {};
  for (const g of Object.values(groups)) {
    assert.equal(g.oldSolution+g.newOnly,g.reachable);
    for (const [name,s] of Object.entries(g.methods)) {
      assert.ok(Math.abs(s.hit+s.wrong+s.defer-g.n)<1e-7);
      assert.ok(Math.abs(s.hit-s.oldHit-s.newHit)<1e-7);
      assert.ok(s.oldHit<=g.oldSolution+1e-7 && s.hit<=g.reachable+1e-7);
      if (!name.endsWith('+') && name!=='blind19') assert.equal(s.newAttempts,0);
      s.netVsB = s.hit-g.methods.B.hit;
      if (g===groups.all) final[name] = {hit:first.hit+s.hit,covered:first.hit+first.miss,
        totalSteps:first.steps+s.steps,reachable:first.reachable,questions:pairs.length};
    }
    assert.equal(g.methods.A.hit,0);
    assert.equal(g.methods.stop.defer,g.n);
  }
  return {first,groups,final,trials,history:w.history,audit};
}
