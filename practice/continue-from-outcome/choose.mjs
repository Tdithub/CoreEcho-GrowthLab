import {codes,hypotheses,freeze} from '../second-choice/decision.mjs';

// Anonymous forecasts only. The current image is for voting, never for filtering.
function project(table,x,c,h) {
  const out = table[x][codes.indexOf(c)].steps[1];
  if (!h || h[0]!==c) return out;
  let shifted = 0;
  for (let i=0;i<9;i++) if (out & (1<<i)) {
    shifted |= 1 << (3*((Math.floor(i/3)+h[1])%3)+(i+h[2])%3);
  }
  return shifted;
}
export function filter(table,x,y,path,observation) {
  return freeze(hypotheses.flatMap((h,i)=>{
    const simulated = [x];
    for (const c of path) simulated.push(project(table,simulated.at(-1),c,h));
    const agrees = 'met' in observation ? (simulated.at(-1)===y)===observation.met :
      simulated.every((v,j)=>v===observation.steps[j]);
    return agrees ? [i] : [];
  }));
}
export function vote(table,current,y,ids) {
  const votes = codes.map(c=>ids.filter(i=>project(table,current,c,hypotheses[i])===y).length);
  const top = Math.max(...votes);
  const reason = current===y ? 'already' : !ids.length ? 'conflict' : !top ? 'unsupported' : 'positive';
  return freeze({votes,reason,action:reason==='positive' ? codes[votes.indexOf(top)] : null});
}
