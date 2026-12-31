import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root = process.cwd();
assert.deepEqual(readdirSync(root), []);
const keys = ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(Object.keys(process.env).sort(), keys.slice().sort());
for (const key of keys) assert.equal(process.env[key], root);
isolate(root, 'pixel');
const {createCore, restoreCore} = await import('../../framework/core.mjs');
const {enumerate, predict, choose} = await import('./reader.mjs');

const codes = [...'abcd'], paths = enumerate(codes), context = 'canvas';
const points = Array.from({length:9}, (_, i) => 1 << i);
const images = Array.from({length:512}, (_, n) => n).filter(n => points.filter(b => n & b).length === 3);
assert.equal(images.length, 84);
assert.deepEqual(paths, ['a','b','c','d','aa','ab','ac','ad','ba','bb','bc','bd','ca','cb','cc','cd','da','db','dc','dd']);
const pairs = images.flatMap(x => images.filter(y => y !== x).map(y => [x,y]));
assert.equal(pairs.length, 6972);
function freeze(obj) {
  if (obj && typeof obj === 'object') {
    for (const value of Object.values(obj)) freeze(value);
    Object.freeze(obj);
  }
  return obj;
}

// Physical implementation: each list specifies the input bits for output slots 0..8.
function environment(reverse, changed) {
  const apply = (x, order) => order.reduce((v, i, j) => v | (((x >> i) & 1) << j), 0);
  const tools = [
    x => apply(x, changed && (x & (x-1)) ? [1,2,0,4,5,3,7,8,6] : [2,0,1,5,3,4,8,6,7]),
    x => apply(x, [6,7,8,0,1,2,3,4,5]),
    x => apply(x, [6,3,0,7,4,1,8,5,2]),
    x => apply(x, [2,1,0,5,4,3,8,7,6])
  ];
  return Object.fromEntries(codes.map((c,i) => [c,tools[reverse ? 3-i : i]]));
}

// Independent judge: move each source coordinate forward, with no permutation table.
function coordinates(input, path, reverse, changed) {
  const steps = [input];
  for (const code of path) {
    const x = steps.at(-1), multi = x.toString(2).split('1').length > 2;
    let out = 0;
    for (let r=0; r<3; r++) for (let c=0; c<3; c++) {
      if (!(x & (1 << (3*r+c)))) continue;
      const [u,v] = [[r,(c+(changed && multi ? 2 : 1))%3],[(r+1)%3,c],[c,2-r],[r,2-c]][(reverse?'dcba':'abcd').indexOf(code)];
      out += 2 ** (3*u+v);
    }
    steps.push(out);
  }
  return steps;
}
function perform(core, world, id, input, path, desired, temporary=true) {
  const row = core.act({id,context,input,path:[...path],desired,temporary},world.tools);
  assert.equal(row.path.join(''),path);
  assert.deepEqual(row.steps,coordinates(input,path,world.reverse,world.changed));
  assert.equal(row.output,row.steps.at(-1));
  assert.equal(row.met,desired === undefined ? null : desired === row.output);
  assert.equal(row.steps.length-1,row.path.length);
  return row;
}
const demos = core => [...core.associate({context})].filter(r => r.id.startsWith('s')).reverse();
function prepare(reverse, changed) {
  const world = {reverse,changed,tools:environment(reverse,changed)};
  const core = createCore({id:'pixels',skills:codes,maxDepth:2});
  let count = 0;
  for (const code of codes) for (const x of points) {
    const row = perform(core,world,`s${++count}`,x,code,undefined,false);
    assert.equal(row.steps.length,2);
  }
  const snapshot = core.snapshot(), history = demos(restoreCore(snapshot));
  assert.equal(history.length,36);
  const forecasts = {
    main:predict(codes,history,images,2), none:predict(codes,[],images,2),
    shifted:predict(codes,history,images,2,1), single:predict(codes,history,images,1)
  };
  const offers = Object.fromEntries(Object.entries(forecasts).map(([name,table]) => {
    const byInput = {};
    for (const [x,y] of pairs) {
      const options = choose(table[x],y);
      if (options.length) (byInput[x] ??= {})[y] = options;
    }
    return [name,byInput];
  }));
  return {world,snapshot,plan:freeze({forecasts,offers,revisit:predict(codes,history,points,1)})};
}

const layers = ['one','two','unreachable','ordered'];
const grouped = factory => Object.fromEntries(layers.map(name => [name,factory()]));
function solutions(x,y,judge) {
  const all = paths.filter(path => judge[x][path].at(-1) === y);
  const layer = !all.length ? 'unreachable' : all[0].length === 1 ? 'one' : 'two';
  const shortest = all.filter(p => p.length === all[0].length);
  const ordered = layer === 'two' && all.every(([a,b]) => a !== b && !all.includes(b+a));
  return {all,shortest,layers:ordered ? [layer,'ordered'] : [layer]};
}
function score({world,snapshot,plan}) {
  const core = restoreCore(snapshot);
  assert.equal(core.snapshot(),snapshot);
  const revisit = {attempts:0,hits:0,operations:0};
  for (const x of points) for (const p of plan.revisit[x]) {
    const row = perform(core,world,`old:${x}:${p.path}`,x,p.path,p.steps.at(-1));
    revisit.attempts++;
    revisit.operations += row.path.length;
    if (row.met && row.prior === 'known' && row.expected === row.output) revisit.hits++;
  }
  assert.equal(revisit.hits,36);
  const judge = {}, actual = {}, ceilingCost = {acts:0,operations:0};
  for (const x of images) {
    judge[x] = {}; actual[x] = {};
    for (const path of paths) {
      judge[x][path] = coordinates(x,path,world.reverse,world.changed);
      const row = perform(core,world,`all:${x}:${path}`,x,path);
      actual[x][path] = row.steps;
      ceilingCost.acts++;
      ceilingCost.operations += row.steps.length-1;
    }
  }
  assert.deepEqual(actual,judge);
  assert.deepEqual(ceilingCost,{acts:1680,operations:3024});
  const stats = grouped(() => ({n:0,multipleShortest:0,multipleAny:0,shortestCounts:{},blindHits:0,ceilingHits:0}));
  const methods = Object.fromEntries(Object.keys(plan.offers).map(name => [name,grouped(() => ({
    hit:0,miss:0,defer:0,falseReach:0,missedReach:0,wrongOnReachable:0,submitted:0,operations:0,candidates:0
  }))]));
  const answers = {}, executions = {};
  for (const [x,y] of pairs) {
    const sol = solutions(x,y,judge), reachable = !!sol.all.length;
    const matches = paths.filter(path => actual[x][path].at(-1) === y);
    assert.deepEqual(matches,sol.all);
    if (reachable) (answers[x] ??= {})[y] = {shortest:sol.shortest,all:sol.all,ordered:sol.layers.includes('ordered')};
    for (const group of sol.layers) {
      const s = stats[group], k = sol.shortest.length;
      s.n++;
      s.multipleShortest += +(k>1);
      s.multipleAny += +(matches.length>1);
      s.shortestCounts[k] = (s.shortestCounts[k] || 0)+1;
      s.blindHits += matches.filter(p => p.length===2).length/16;
      s.ceilingHits += +!!matches.length;
    }
    for (const [name,table] of Object.entries(plan.offers)) {
      const path = table[x]?.[y]?.[0];
      let row;
      if (path) {
        row = perform(core,world,`${name}:${x}:${y}`,x,path,y);
        assert.deepEqual(row.steps,actual[x][path]);
        ((executions[name] ??= {})[x] ??= {})[y] = [path,row.output];
      }
      for (const group of sol.layers) {
        const s = methods[name][group];
        s.candidates += plan.forecasts[name][x].length;
        if (!row) { s.defer++; s.missedReach += +reachable; continue; }
        s.submitted++;
        s.operations += row.path.length;
        s[row.met ? 'hit' : 'miss']++;
        s.falseReach += +!reachable;
        s.wrongOnReachable += +(reachable && !row.met);
      }
    }
  }
  assert.equal(stats.one.n + stats.two.n + stats.unreachable.n,pairs.length);
  for (const group of layers) {
    const s = stats[group];
    s.blind = {hit:s.blindHits,miss:s.n-s.blindHits,defer:0,operations:2*s.n,submitted:s.n};
    s.ceiling = {hit:s.ceilingHits,miss:0,defer:s.n-s.ceilingHits,acts:20*s.n,operations:36*s.n};
    for (const [name,byLayer] of Object.entries(methods)) {
      const m = byLayer[group];
      assert.equal(m.hit+m.miss+m.defer,s.n);
      assert.equal(m.miss,m.falseReach+m.wrongOnReachable);
      m.coverage = s.n ? m.submitted/s.n : null;
      if (name === 'none') assert.equal(m.submitted,0);
      if (name === 'main' && !world.changed) assert.equal(m.hit,s.ceilingHits);
      if (name === 'single' && group !== 'one' && !world.changed) assert.equal(m.submitted,0);
    }
    delete s.blindHits; delete s.ceilingHits;
  }
  assert.equal(core.snapshot(),snapshot);
  return {stats,methods,revisit,ceilingCost,actual,answers,executions,unchanged:true};
}

function continuity({world,snapshot},answers) {
  let core = restoreCore(snapshot);
  const works = [], snapshots = [], previews = [], traces = [];
  const first = pairs.find(([x,y]) => answers[x]?.[y]?.ordered);
  if (!first) return {gap:'first'};
  for (let i=0; i<2; i++) {
    const input = i ? core.fragment('art1').content : first[0];
    const target = i ? images.find(y => y !== first[0] && answers[input]?.[y]?.ordered) : first[1];
    if (target === undefined) return {works,snapshots,previews,gap:'second'};
    const predictions = predict(codes,demos(core),[input],2)[input];
    const options = freeze(choose(predictions,target));
    const path = options[0];
    if (!path) return {works,snapshots,previews,gap:`no proposal ${i+1}`};
    const row = perform(core,world,`work${i+1}`,input,path,target,false);
    const used = predictions.find(p => p.path===path).refs;
    works.push({...row,refs:used,options});
    traces.push(core.trace({id:`art${i+1}`,context,content:row.output,
      refs:[row.id,...new Set(used.flat()),...(i ? ['art1'] : [])]}));
    const saved = core.snapshot();
    snapshots.push(saved);
    core = restoreCore(saved);
    assert.deepEqual(core.traces(),traces);
    for (const [j,{refs,options,...work}] of works.entries()) {
      const art = core.fragment(`art${j+1}`);
      const action = core.result(art.refs[0]);
      assert.deepEqual(action,work);
      assert.equal(art.content,action.output);
      if (j) assert.equal(core.fragment(art.refs.at(-1)).content,action.input);
      const usedIds = [];
      for (const [step,code] of action.path.entries()) {
        const ids = demos(core).filter(d => d.path[0] === code && (action.steps[step] & d.input)).map(d => d.id);
        assert.deepEqual(ids,refs[step]);
        usedIds.push(...ids);
      }
      assert.deepEqual(art.refs,[action.id,...new Set(usedIds),...(j ? ['art1'] : [])]);
    }
    const seen = core.fragment(`art${i+1}`).content;
    previews.push(predict(codes,demos(core),[seen],2)[seen].map(p => [p.path,p.steps.at(-1)]));
    assert.equal([...core.associate({context})].length,36+works.length);
    assert.equal(core.snapshot(),saved);
  }
  return {works,snapshots,traces,previews,readOnly:true};
}

// Complete all four plans before executing any multi-pixel operation.
const prepared = [false,true].map(reverse => {
  const normal = prepare(reverse,false), counter = prepare(reverse,true);
  assert.equal(normal.snapshot,counter.snapshot);
  assert.deepEqual(normal.plan,counter.plan);
  return {normal,counter};
});
const results = {protocol:'D2a-149080c',images,paths,orders:{}};
for (const [i,{normal,counter}] of prepared.entries()) {
  const a = score(normal), b = score(counter);
  results.orders[i?'reverse':'forward'] = {snapshot:normal.snapshot,plan:normal.plan,identicalBefore:true,normal:a,counter:b};
  if (!i) results.continuity = continuity(normal,a.answers);
}
console.log(JSON.stringify(results));
