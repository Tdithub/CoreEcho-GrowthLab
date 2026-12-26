// Only observed actions with known feedback occupy a position in the evidence window.
export function estimate(state, width=16){
  if(!Number.isInteger(width)||width<1)throw Error('invalid window');
  const recent=state.events.filter(e=>e.action!==null&&e.feedback!==null).slice(-width);
  const scores=Array.from({length:8},(_,rule)=>recent.reduce((n,e)=>
    n+Number((infer(rule,e.lights)===e.action)===e.feedback),0));
  const order=scores.map((score,rule)=>({score,rule})).sort((a,b)=>b.score-a.score);
  const margin=order[0].score-order[1].score;
  return {rule:margin>=2?order[0].rule:null,margin,scores,ids:recent.map(e=>e.id)};
}
export function infer(rule,x){
  if(typeof x!=='string'||!/^[01]{4}$/.test(x))throw Error('invalid lights');
  if(rule===null)return null;
  if(!Number.isInteger(rule)||rule<0||rule>7)throw Error('invalid rule');
  const lit=x[Math.floor(rule/2)]==='1';
  return lit!==Boolean(rule%2)?'right':'left';
}
