import assert from 'node:assert/strict';
import {restoreCore} from '../../framework/core.mjs';

// Audit only: move illuminated cells forward rather than pulling bits by permutation.
const codes = [...'abcd'];
function move(input,c,w) {
  const op = (w.reverse?'dcba':'abcd').indexOf(c);
  const dx = w.changed && input.toString(2).split('1').length>2 ? 2 : 1;
  let output = 0;
  for (let r=0;r<3;r++) for (let k=0;k<3;k++) if (input & 2**(3*r+k)) {
    const [u,v] = [[r,(k+dx)%3],[(r+1)%3,k],[k,2-r],[r,2-k]][op];
    output += 2**(3*u+v);
  }
  return output;
}
function verify(row,w) {
  const steps = [row.input];
  for (const c of row.path) steps.push(move(steps.at(-1),c,w));
  assert.deepEqual(row.steps,steps);
  assert.equal(steps.at(-1),row.output);
  assert.equal(row.met,row.desired===null ? null : row.output===row.desired);
  return steps.length-1;
}
function distances(x,w) {
  const d = new Map([[x,0]]);
  for (const [v,n] of d) if (n<3) for (const c of codes) {
    const u = move(v,c,w);
    if (!d.has(u)) d.set(u,n+1);
  }
  return d;
}
const inc = (obj,k,n=1)=>{obj[k]=(obj[k]??0)+n;};
const layer = ()=>({n:0,firstSteps:0,alreadyM:0,duplicates:{},patterns:{},neverMet:{},
  mustChange:{},withoutChange:{},bounds:{},positions:{},methods:{},common:{},stopSteps:0,
  neverMetDistinct:{},byPattern:{}});
const counts = ()=>({hit:0,miss:0,defer:0,already:0,steps:0,successLength:0,rollbackEdges:0,
  unsupported:0,conflict:0,unanimous:0,unanimousHit:0,multiple:0,multiTried:0,multiHit:0,
  changedTried:0,changedHit:0,mustHit:0,optionalOrUnchangedHit:0,allReachHit:0,uniqueHit:0});
function summarize(g,item,trial,w,distance) {
  const {first} = item, {steps,desired:y} = first, depth = steps.length-1;
  const pos = depth===2?'SMF':'SF', changed = w.reverse?'d':'a';
  const {choices,results} = trial;
  g.n++; g.firstSteps += depth;
  const already = depth===2 && steps[1]===y;
  if (already) g.alreadyM++;
  const equal = [...pos].filter((p,i)=>steps.indexOf(steps[i])!==steps.lastIndexOf(steps[i])).join('');
  inc(g.duplicates,equal||'-');
  const solutions = steps.map(x=>x===y ? null : codes.filter(c=>move(x,c,w)===y).join(''));
  const mask = fn=>[...pos].filter((_,i)=>solutions[i] && fn(solutions[i])).join('') || '-';
  const reach = mask(()=>true), must = mask(s=>s===changed), without = mask(s=>s!==changed);
  inc(g.patterns,reach); inc(g.mustChange,must); inc(g.withoutChange,without);
  if (!already) inc(g.neverMet,reach);
  if (!already && !equal) inc(g.neverMetDistinct,reach);
  const subgroup = g.byPattern[(already?'already:':equal?'repeat:':'distinct:')+reach] ??= {};
  const same = {};
  for (const [i,a] of [...pos].entries()) for (const b of pos.slice(i+1)) {
    if (steps[i]!==steps[pos.indexOf(b)]) continue;
    for (const m of 'UFD') {
      assert.deepEqual(choices[a+m].votes,choices[b+m].votes);
      assert.deepEqual(results[a+m],results[b+m]);
    }
  }
  for (const [i,p] of [...pos].entries()) {
    const s = solutions[i], a = g.positions[p] ??= {reachable:0,must:0,without:0,both:0,blindSteps:0,blindHit:0};
    const b = g.bounds[p] ??= {maxLength:i+1,fromS:0,fromSWithoutAlready:0};
    if (distance<=i+1) { b.fromS++; if (!already) b.fromSWithoutAlready++; }
    if (s===null) continue;
    a.blindSteps++; a.blindHit += s.length/4;
    if (s) {
      a.reachable++;
      if (s===changed) a.must++; else a.without++;
      if (s.includes(changed) && s!==changed) a.both++;
    }
  }
  const records = [];
  for (const [key,q] of Object.entries(choices)) {
    const row = results[key], i = q.index, p = pos[i];
    assert.equal(Boolean(row),Boolean(q.action));
    if (row) {
      assert.equal(row.input,steps[i]); assert.equal(row.desired,y);
      assert.deepEqual(row.path,[q.action]); assert.equal(verify(row,w),1);
      assert.equal(row.met,solutions[i].includes(q.action));
    }
    if (key[0]==='P') continue; // exact duplicate of F, checked before scoring
    records.push([q.votes,q.action,row?.output??null]);
    const a = g.methods[key] ??= counts();
    const summary = subgroup[key] ??= [0,0,0,0];
    summary[row ? row.met?0:1 : q.reason==='already'?3:2]++;
    a.rollbackEdges += depth-i;
    if (q.reason==='already') {a.already++; continue;}
    const multi = q.ids.length>1, unanimous = q.ids.length>0 && q.votes.includes(q.ids.length);
    if (key[1]!=='U' && unanimous) assert.equal(row?.met,true);
    if (multi) a.multiple++;
    if (!row) {a.defer++; inc(a,q.reason); continue;}
    a.steps += row.steps.length-1;
    inc(a,row.met?'hit':'miss');
    if (multi) { a.multiTried++; a.multiHit+=+row.met; }
    if (unanimous) {a.unanimous++; a.unanimousHit+=+row.met;}
    if (q.action===changed) {a.changedTried++; a.changedHit+=+row.met;}
    if (row.met) {
      a.successLength += i+1;
      inc(a,must.includes(p)?'mustHit':'optionalOrUnchangedHit');
      if (reach===pos) a.allReachHit++;
      if (reach===p) a.uniqueHit++;
    }
    for (const [other,met] of Object.entries(same)) {
      const c = g.common[other+'/'+key] ??= [0,0,0,0];
      c[0]++; c[1]+=+(met&&!row.met); c[2]+=+(!met&&row.met); c[3]+=+(met&&row.met);
    }
    same[key] = row.met;
  }
  return {already,reach,solutions,records};
}
function example(item,trial,w,solutions,chosen) {
  const {first,base,paused,expected} = item, {choices,results,saves} = trial;
  const snapshots = {base,paused,FD:saves.FD,PD:saves.PD};
  if (chosen!=='FD') snapshots[chosen] = saves[chosen];
  for (const [k,s] of Object.entries(snapshots)) {
    const core = restoreCore(s);
    assert.equal(core.snapshot(),s);
    assert.deepEqual(core.result('first'),first);
    assert.deepEqual(JSON.parse(core.fragment('forecast').content),{x:first.input,y:first.desired,expected});
    assert.equal(JSON.parse(core.fragment('verdict').content).met,false);
    if (k==='paused'||k==='PD') assert.deepEqual(JSON.parse(core.fragment('pause').content),{source:'first',index:2});
    if (choices[k]) {
      const q = choices[k];
      assert.deepEqual(JSON.parse(core.fragment('choice').content),{reader:'D',source:'first',start:first.steps[q.index],...q});
      if (results[k]) assert.deepEqual(core.result('extra'),results[k]);
      else assert.ok(!core.result('extra'));
    } else assert.ok(!core.result('extra'));
  }
  return {reverse:w.reverse,chosen,first,expected,solutions,extra:results[chosen],snapshots};
}
export function score(w,pairs,examples) {
  const first = {hit:0,miss:0,defer:pairs.length-w.rows.length,steps:0,demoSteps:0};
  for (const d of w.demos) first.demoSteps+=verify(d,w);
  const one = layer(), two = layer(), trials = [], cache = new Map();
  for (const [j,item] of w.rows.entries()) {
    const r = item.first, n = verify(r,w);
    first.steps+=n;
    assert.equal(r.path.join(''),item.expected.path);
    if (r.met) {first.hit++; continue;}
    first.miss++;
    if (!cache.has(r.input)) cache.set(r.input,distances(r.input,w));
    const distance = cache.get(r.input).get(r.desired) ?? null;
    const trial = w.branches[j], {choices,results} = trial;
    const {already,reach,solutions,records} = summarize(n===1?one:two,item,trial,w,distance??Infinity);
    trials.push([r.desired,item.expected.steps,r.path.join(''),r.steps,choices.SF.ids,choices.SD.ids,records,solutions,distance]);
    if (n!==2) continue;
    if (results.FD?.met) examples.continue ??= example(item,trial,w,solutions,'FD');
    if (!reach.includes('F') && (results.SD?.met || results.MD?.met)) {
      const k = results.SD?.met?'SD':'MD';
      examples.rollback ??= example(item,trial,w,solutions,k);
      if (!already) examples.rollbackNeverMet ??= example(item,trial,w,solutions,k);
    }
  }
  for (const g of [one,two]) for (const a of Object.values(g.methods)) {
    assert.equal(a.hit+a.miss+a.defer+a.already,g.n);
    assert.equal(a.steps,a.hit+a.miss);
  }
  return {first,one,two,trials};
}
