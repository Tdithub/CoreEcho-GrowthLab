// Group within one question only. Conflicting copies are not an extra vote.
export function group(messages) {
  const roots=new Map();
  for(const {origin,value} of messages){
    if(value!==0&&value!==1)throw Error('invalid value');
    if(origin===null)continue;
    if(typeof origin!=='string'||!origin)throw Error('invalid origin');
    if(!roots.has(origin))roots.set(origin,value);
    else if(roots.get(origin)!==value)roots.set(origin,null);
  }
  return [...roots].filter(([,v])=>v!==null);
}
export function decide(messages,history,mode){
  const votes=mode==='mentions'?messages.map(m=>[m.origin,m.value]):group(messages);
  const parts=votes.map(([origin,value])=>{
    const outcomes=history.get(origin)??[];
    const weight=mode==='weighted'?Math.max(0,(2*outcomes.filter(Boolean).length-outcomes.length)/(outcomes.length+4)):1;
    return {origin,value,weight};
  });
  const score=parts.reduce((s,p)=>s+(2*p.value-1)*p.weight,0);
  return {answer:Math.abs(score)<1e-10?null:Number(score>0),parts};
}
// Caller supplies a verified, ordered stream with at most one verdict per question.
export function verify(history,messages,verdict){
  if(verdict!==0&&verdict!==1)throw Error('invalid verdict');
  const next=new Map(history);
  for(const [origin,value] of group(messages))next.set(origin,[...(history.get(origin)??[]),value===verdict].slice(-12));
  return next;
}
