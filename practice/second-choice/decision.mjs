import {enumerate, predict, choose} from '../pixel-workshop/reader.mjs';

export const codes = [...'abcd'], paths = enumerate(codes);
export const order = 'shortest, then abcd lexicographic';
export const hypotheses = [null,...codes.flatMap(code => Array.from({length:8},(_,i) =>
  [code, Math.floor((i+1)/3), (i+1)%3]))];
export const methods = ['stop','A','B','last','least','F','C','D','E','shift','F+','C+','D+'];
export function freeze(x) {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.values(x).forEach(freeze);
    Object.freeze(x);
  }
  return x;
}
freeze(hypotheses);
export function plan(demos,images) {
  const table = predict(codes,demos,images,2), offers = {};
  for (const x of images) {
    offers[x] = {};
    for (const y of images) if (x !== y) {
      const match = choose(table[x],y);
      if (match.length) offers[x][y] = match;
    }
  }
  return freeze({order,table,offers});
}
function translate(x,dr,dc) {
  let out = 0;
  for (let i=0;i<9;i++) if (x & (1<<i)) {
    out |= 1 << (3*((Math.floor(i/3)+dr)%3)+(i+dc)%3);
  }
  return out;
}
const count = (path,labels) => [...new Set(path)].filter(c => labels.includes(c)).length;
const best = (pool,scores) => pool.length ? pool[scores.indexOf(Math.min(...scores))] : null;

// Only anonymous codes, single-step forecasts on three-dot images, and the allowed observation.
function replay(table,x,path,h) {
  const steps = [x];
  for (const c of path) {
    const output = table[steps.at(-1)][codes.indexOf(c)].steps[1];
    steps.push(h && h[0]===c ? translate(output,h[1],h[2]) : output);
  }
  return steps;
}
function ballot(table,x,y,first,old,observation) {
  const compatible = [];
  hypotheses.forEach((h,i) => {
    const s = replay(table,x,first,h);
    const agrees = 'met' in observation ? (s.at(-1)===y)===observation.met :
      'final' in observation ? s.at(-1)===observation.final : s.every((v,j)=>v===observation.steps[j]);
    if (agrees) compatible.push(i);
  });
  const pool = paths.filter(p=>p!==first);
  const votes = pool.map(p=>compatible.filter(i=>replay(table,x,p,hypotheses[i]).at(-1)===y).length);
  function pick(options) {
    const scores = options.map(p=>votes[pool.indexOf(p)]);
    return Math.max(...scores)>0 ? best(options,scores.map(v=>-v)) : null;
  }
  return {compatible,votes,original:pick(old),expanded:pick(pool)};
}
function local(table,first,steps) {
  const expected = [...first].map((c,i)=>table[steps[i]][codes.indexOf(c)]);
  const labels = [...new Set([...first].filter((c,i)=>expected[i].steps[1]!==steps[i+1]))];
  return {expected,labels,shifted:labels.map(c=>codes[(codes.indexOf(c)+1)%codes.length])};
}
export function decide(table,x,y,[first,...old],{met,output,steps}) {
  const F = ballot(table,x,y,first,old,{met});
  const C = ballot(table,x,y,first,old,{final:output});
  const D = ballot(table,x,y,first,old,{steps});
  const evidence = local(table,first,steps);
  const penalty = labels=>old.map(p=>count(p,labels));
  const shared = penalty(first), wrong = penalty(evidence.labels), shifted = penalty(evidence.shifted);
  const picks = {stop:null,A:first,B:old[0]??null,last:old.at(-1)??null,least:best(old,shared),
    F:F.original,C:C.original,D:D.original,E:best(old,wrong),shift:best(old,shifted),
    'F+':F.expanded,'C+':C.expanded,'D+':D.expanded};
  return freeze({picks,blindPool:old,shared,wrong,shifted,evidence,F,C,D});
}
