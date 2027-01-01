import assert from 'node:assert/strict';
import {codes,hypotheses} from '../second-choice/decision.mjs';
import {predict} from '../pixel-workshop/reader.mjs';

function translate(x,dr,dc) {
  let out = 0;
  for (let i=0;i<9;i++) if (x & (1<<i)) {
    out |= 1 << (3*((Math.floor(i/3)+dr)%3)+(i+dc)%3);
  }
  return out;
}

// One directed graph per explanation. Ties are all outgoing edges down one level.
function graph(table,images,h) {
  const incoming = new Map(images.map(x=>[x,[]])), edges = new Map();
  for (const x of images) edges.set(x,table[x].map(({path,steps})=>{
    const v = h && h[0]===path ? translate(steps[1],h[1],h[2]) : steps[1];
    incoming.get(v).push(x);
    return v;
  }));
  const cache = new Map();
  function first(x,y) {
    if (!cache.has(y)) {
      const d = new Map([[y,0]]);
      for (const [v,n] of d) for (const u of incoming.get(v)) if (!d.has(u)) d.set(u,n+1);
      cache.set(y,d);
    }
    const d = cache.get(y);
    return edges.get(x).flatMap((u,i)=>d.get(u)===d.get(x)-1 ? [i] : []);
  }
  return {first,after:(x,i)=>edges.get(x)[i]};
}

export function reader(history,images) {
  const table = predict(codes,history,images,1);
  const models = hypotheses.map(h=>graph(table,images,h));
  return function begin(x,y,update) {
    let ids = update ? models.map((_,i)=>i) : [0];
    const seen = new Set();
    function next() {
      if (x===y) return {ids,stop:'hit'};
      if (!ids.length) return {ids,stop:'empty'};
      const key = `${x}:${ids}`;
      if (seen.has(key)) return {ids,stop:'cycle'};
      seen.add(key);
      if (seen.size>84*33) return {ids,stop:'truncated'};
      const votes = codes.map(()=>0);
      for (const i of ids) for (const j of models[i].first(x,y)) votes[j]++;
      const top = Math.max(...votes);
      return top ? {ids,votes,action:codes[votes.indexOf(top)]} : {ids,votes,stop:'noPath'};
    }
    function observe(row) {
      assert.equal(row.input,x);
      const j = codes.indexOf(row.path[0]);
      if (update) ids = ids.filter(i=>models[i].after(x,j)===row.output);
      x = row.output;
    }
    return {next,observe,visited:()=>seen.size};
  };
}
