import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {restoreCore} from '../../framework/core.mjs';

// Forward coordinate audit, independent of both the tools and the prediction graphs.
function move(input,c,w) {
  const op = (w.reverse?'dcba':'abcd').indexOf(c);
  const dx = w.changed && (input & (input-1)) ? 2 : 1;
  let output = 0;
  for (let r=0;r<3;r++) for (let k=0;k<3;k++) if (input & 2**(3*r+k)) {
    const [u,v] = [[r,(k+dx)%3],[(r+1)%3,k],[k,2-r],[r,2-k]][op];
    output += 2**(3*u+v);
  }
  return output;
}
function distances(x,w) {
  const d = new Map([[x,0]]);
  for (const [v,n] of d) for (const c of 'abcd') {
    const u = move(v,c,w);
    if (!d.has(u)) d.set(u,n+1);
  }
  return d;
}
function audit(w,x,y,{path,steps}) {
  assert.equal(steps[0],x);
  assert.equal(steps.length,path.length+1);
  for (const [i,c] of [...path].entries()) {
    assert.notEqual(steps[i],y);
    assert.equal(move(steps[i],c,w),steps[i+1]);
  }
  return steps.at(-1)===y;
}
function idle(examples) {
  return Object.fromEntries(Object.entries(examples).map(([name,example])=>{
    if (!example) return [name,null];
    const before = example.snapshots.base, core = restoreCore(before);
    const count = c=>[...c.associate({context:'canvas'})].filter(r=>r.kind==='outcome').length;
    const n = count(core);
    assert.equal(n,37);
    assert.deepEqual(core.result('first'),example.first);
    assert.equal(example.first.met,false);
    const after = core.snapshot();
    assert.equal(after,before);
    const delta = count(restoreCore(after))-n;
    assert.equal(delta,0);
    return [name,{n,delta,identical:true}];
  }));
}
function dictionary() {
  const keys = new Map(), rows = [];
  function add(value) {
    const key = JSON.stringify(value);
    if (!keys.has(key)) keys.set(key,rows.push(value)-1);
    return keys.get(key);
  }
  return {rows,add};
}
const inc = (o,k)=>{o[k]=(o[k]??0)+1;};
const base = ()=>({n:0,hit:0,steps:0,first:{}});
const group = ()=>({...base(),reachable:0,stop:{hit:0,cycle:0,noPath:0,empty:0,truncated:0},
  visited:0,visits:{},maxWalk:0,maxHit:0,maxVisit:0,extra:0,overhead:{},beyondTwo:0,
  failedSteps:0,fixed:base(),random:base()});
function add(a,n,hit) {
  a.n++; a.steps+=n;
  if (hit) { a.hit++; inc(a.first,n); }
}
function summarize(g,v,d,controls,y) {
  const hit = v.stop==='hit', n = v.path.length;
  add(g,n,hit);
  g.stop[v.stop]++;
  g.reachable += +(d!==null);
  g.visited+=v.visited;
  inc(g.visits,v.visited);
  g.maxVisit = Math.max(g.maxVisit,v.visited);
  g.maxWalk = Math.max(g.maxWalk,n);
  g.beyondTwo+=Math.max(0,n-2);
  if (hit) {
    assert.ok(d!==null && n>=d);
    g.maxHit = Math.max(g.maxHit,n);
    g.extra+=n-d;
    inc(g.overhead,n-d);
  } else g.failedSteps+=n;
  controls.forEach(({path,steps},j)=>add(j?g.random:g.fixed,path.length,steps.at(-1)===y));
}
function strata(b,d,pairs) {
  const old = b.trials, middle = new Set();
  assert.equal(pairs.length-Object.keys(old).length,d.first.defer);
  for (const k of ['hit','miss','defer','steps']) assert.equal(b.first[k],d.first[k]);
  for (const [y,,path,steps] of d.trials) {
    const key = `${steps[0]}:${y}`;
    assert.deepEqual(old[key].one.slice(0,2),[path,steps]);
    if (steps.length===3 && steps[1]===y) middle.add(key);
  }
  assert.equal(middle.size,d.two.alreadyM);
  return pairs.map(pair=>{
    const k = pair.join(':');
    return !old[k] ? 'defer' : middle.has(k) ? 'middle' : 'other';
  });
}
export function score(orders,pairs,archive) {
  const load = dir=>JSON.parse(readFileSync(new URL(`../${dir}/results.json`,import.meta.url),'utf8'));
  const b = load('second-choice'), d = load('continue-from-outcome');
  archive.idle = idle(d.examples);
  archive.orders = {};
  const sets = dictionary(), ballots = dictionary(), trails = dictionary(), records = dictionary();
  for (const worlds of orders) {
    const name = worlds[0].reverse?'reverse':'forward';
    const entry = archive.orders[name] = {snapshot:worlds[0].snapshot};
    assert.deepEqual(d.images,archive.images);
    assert.equal(entry.snapshot,d.orders[name].snapshot);
    for (const w of worlds) {
      const kind = w.changed?'counter':'normal';
      const layers = strata(b.orders[name][kind],d.orders[name][kind],pairs);
      const cache = new Map(), bounds = {};
      for (const row of w.demos) assert.equal(row.output,move(row.input,row.path[0],w));
      const truth = pairs.map(([x,y])=>{
        if (!cache.has(x)) cache.set(x,distances(x,w));
        const d = cache.get(x).get(y)??null;
        inc(bounds,d??'unreachable');
        return d;
      });
      const result = entry[kind] = {bounds,truth,layers:layers.map(s=>s[0]).join('')};
      for (const method of ['update','union']) {
        const {walks,controls,examples} = w[method];
        const stats = {all:group(),reachable:group(),unreachable:group(),defer:group(),middle:group()};
        const trials = pairs.map(([x,y],i)=>{
          const v = walks[i], d = truth[i], pair = controls[i];
          assert.equal(audit(w,x,y,v),v.stop==='hit');
          for (const r of pair) {
            const hit = audit(w,x,y,r);
            assert.ok(r.path.length<=v.path.length && (hit || r.path.length===v.path.length));
          }
          const groups = [stats.all,d===null?stats.unreachable:stats.reachable];
          if (layers[i]!=='other') groups.push(stats[layers[i]]);
          for (const g of groups) summarize(g,v,d,pair,y);
          const decisions = v.decisions.map(q=>ballots.add([sets.add(q.ids),q.votes??null,q.action??q.stop]));
          const routes = [v,...pair].map(r=>trails.add([r.path,r.steps]));
          return records.add([decisions,v.visited,...routes]);
        });
        assert.equal(stats.defer.n,d.orders[name][kind].first.defer);
        assert.equal(stats.all.n,stats.reachable.n+stats.unreachable.n);
        result[method] = {stats,examples,trials};
      }
    }
  }
  return {...archive,sets:sets.rows,ballots:ballots.rows,trails:trails.rows,records:records.rows};
}
