import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root = process.cwd();
assert.deepEqual(readdirSync(root),[]);
const keys = ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for (const key of keys) assert.equal(process.env[key],root);
isolate(root,'second-choice');
const {createCore,restoreCore} = await import('../../framework/core.mjs');
const {codes,paths,methods,order,hypotheses,freeze,plan,decide} = await import('./decision.mjs');
const context = 'canvas';
const points = Array.from({length:9},(_,i)=>1<<i);
const images = Array.from({length:512},(_,i)=>i).filter(x=>points.filter(b=>x&b).length===3);
const pairs = images.flatMap(x=>images.filter(y=>x!==y).map(y=>[x,y]));
assert.equal(pairs.length,6972);
assert.equal(hypotheses.length,33);
assert.equal(paths.length,20);
assert.deepEqual(paths.slice(0,4),codes);
assert.deepEqual(paths,[...paths].sort((a,b)=>a.length-b.length || (a<b?-1:a>b?1:0)));

// Same destination-to-source bit permutations as D2a. No scoring tables are imported.
function build(reverse,changed) {
  const permutations = [[2,0,1,5,3,4,8,6,7],[6,7,8,0,1,2,3,4,5],
    [6,3,0,7,4,1,8,5,2],[2,1,0,5,4,3,8,7,6]];
  const tools = Object.fromEntries(codes.map((c,i)=>{
    const j = reverse ? 3-i : i;
    return [c,x=>{
      const perm = j===0 && changed && (x & (x-1)) ? [1,2,0,4,5,3,7,8,6] : permutations[j];
      return perm.reduce((v,b,k)=>v|(((x>>b)&1)<<k),0);
    }];
  }));
  const core = createCore({id:'pixels',skills:codes,maxDepth:2});
  const demos = [];
  for (const c of codes) for (const input of points) {
    demos.push(core.act({context,id:`s${demos.length+1}`,input,path:[c]},tools));
  }
  const snapshot = core.snapshot();
  const history = [...restoreCore(snapshot).associate({context})].reverse();
  assert.deepEqual(history,demos);
  return {reverse,changed,tools,snapshot,demos,forecast:plan(history,images),cases:[]};
}
function note(core,id,data,refs) {
  core.trace({id,context,content:JSON.stringify(data),refs:[...new Set(refs)]});
}
function act(core,tools,id,x,y,path) {
  const r = core.act({id,context,input:x,desired:y,path:[...path]},tools);
  assert.equal(r.path.join(''),path);
  assert.equal(r.steps[0],x);
  assert.equal(r.steps.length-1,r.path.length);
  assert.equal(r.met,r.output===y);
  assert.deepEqual(core.result(id),r);
  return freeze(r);
}
function reopen(saved,rows,notes) {
  const core = restoreCore(saved);
  assert.equal([...core.associate({context})].filter(r=>r.kind==='outcome').length,36+rows.length);
  for (const row of rows) assert.deepEqual(core.result(row.id),row);
  assert.deepEqual(core.traces().map(t=>t.id),notes);
  for (const id of notes) {
    const fragment = core.fragment(id);
    JSON.parse(fragment.content);
    for (const ref of fragment.refs) assert.ok(core.result(ref) || core.fragment(ref));
  }
  assert.equal(core.snapshot(),saved);
  return core;
}
function firstRound(w) {
  const {table,offers} = w.forecast;
  for (const [x,y] of pairs) {
    const match = offers[x][y];
    if (!match) continue;
    const core = restoreCore(w.snapshot);
    const expected = table[x].filter(p=>match.includes(p.path));
    note(core,'before',{x,y,order,first:match[0],unselected:match.slice(1),expected},expected.flatMap(p=>p.refs.flat()));
    const first = act(core,w.tools,'one',x,y,match[0]);
    const difference = first.steps.map((v,i)=>v!==expected[0].steps[i]);
    note(core,'after',{difference,met:first.met},['before','one']);
    const item = {x,y,first,difference};
    if (!first.met) {
      item.base = core.snapshot();
      const choice = decide(table,x,y,match,first);
      assert.deepEqual(Object.keys(choice.picks),methods);
      for (const [name,path] of Object.entries(choice.picks)) if (path && name!=='A') {
        assert.ok(name.endsWith('+') ? paths.includes(path)&&path!==match[0] : match.slice(1).includes(path));
      }
      assert.ok(choice.D.compatible.every(i=>choice.C.compatible.includes(i)));
      assert.ok(choice.C.compatible.every(i=>choice.F.compatible.includes(i)));
      item.choice = choice;
    }
    w.cases.push(freeze(item));
  }
  freeze(w.cases);
}
function secondRound(w) {
  const failures = w.cases.filter(r=>!r.first.met);
  const level = r=>Math.min(2,r.choice.blindPool.length);
  const example = [2,1,0].map(n=>failures.find(r=>level(r)===n)).find(Boolean);
  const records = {}, history = example ? {x:example.x,y:example.y,level:level(example),gap:level(example)<2} : null;
  for (const item of failures) {
    const {x,y,first,base,choice} = item, attempts = {};
    const stopped = reopen(base,[first],['before','after']);
    assert.deepEqual(JSON.parse(stopped.fragment('before').content).unselected,choice.blindPool);
    assert.equal(stopped.snapshot(),base);
    if (item===example) history.stop = base;
    for (const [name,path] of Object.entries(choice.picks)) {
      if (!path) continue;
      const core = restoreCore(base);
      assert.deepEqual(core.result('one'),first);
      if (name==='D+') {
        note(core,'revision',{method:name,order,pool:paths.filter(p=>p!==first.path.join('')),
          rule:'most compatible votes > 0',hypotheses,...choice.D},['after','one',...w.demos.map(r=>r.id)]);
      }
      const row = act(core,w.tools,`two:${name}`,x,y,path);
      attempts[name] = row;
      if (item===example && name==='D+') {
        note(core,'consequence',{met:row.met,output:row.output},['revision',row.id]);
        history.continue = core.snapshot();
        const restored = reopen(history.continue,[first,row],['before','after','revision','consequence']);
        assert.equal(JSON.parse(restored.fragment('revision').content).expanded,path);
      }
    }
    records[`${x}:${y}`] = attempts;
  }
  if (history) {
    assert.ok(history.continue);
    reopen(history.stop,[example.first],['before','after']);
  }
  w.records = freeze(records);
  w.history = history;
}
const worlds = [false,true].map(reverse=>[build(reverse,false),build(reverse,true)]);
for (const [normal,counter] of worlds) {
  assert.equal(normal.snapshot,counter.snapshot);
  assert.deepEqual(normal.forecast,counter.forecast);
}
for (const w of worlds.flat()) firstRound(w);
for (const w of worlds.flat()) secondRound(w);
// Only now can the coordinate judge inspect outcomes or evaluate untried paths.
const {score} = await import('./score.mjs');
const results = {protocol:'D2b-1-ff139ee',images,paths,hypotheses,methods,orders:{}};
for (const [normal,counter] of worlds) {
  results.orders[normal.reverse?'reverse':'forward'] = {
    snapshot:normal.snapshot,forecast:normal.forecast,normal:score(normal,pairs),counter:score(counter,pairs)
  };
}
console.log(JSON.stringify(results));
