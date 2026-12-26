// Two disjoint views, not two copies of the same vote.
export function decide(rule, x) {
  return rule === null ? null : ((x >> (rule >> 1)) & 1) ^ (rule & 1);
}
export function view(events) {
  const scores = Array(8).fill(0);
  for (const {x,action,ok} of events) {
    for (let i=0;i<8;i++) scores[i]+=Number((decide(i,x)===action)===ok);
  }
  const [first,second]=[...scores].sort((a,b)=>b-a);
  return first-second>=2 ? scores.indexOf(first) : null;
}
export function compare(history) {
  const recent=view(history.slice(-11));
  const prior=view(history.slice(-48,-11));
  const conflict=recent!==null && prior!==null && recent!==prior;
  return {recent,prior,conflict};
}
export function select(pair, start, targeted, permitted, remaining) {
  if (!permitted || !pair.conflict || remaining<=0) return null;
  for(let i=0;i<16;i++) {
    const x=(start+i)%16;
    if (!targeted || decide(pair.recent,x)!==decide(pair.prior,x)) return x;
  }
  return null;
}
export function reconcile(pair,probe,now) {
  if (!pair.conflict) return pair.recent;
  if (!probe || now-probe.t>5 || now<=probe.t) return null;
  const {x,ok,action}=probe;
  const matches=[pair.recent,pair.prior].filter(h=>(decide(h,x)===action)===ok);
  return matches.length===1 ? matches[0] : null;
}
