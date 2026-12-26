// No clock or answer key. Scan cost is charged before filtering by context.
export function recall(log,{limit=8,filter=true,indexed=false}={}) {
  if(!Number.isInteger(limit)||limit<1)throw Error('invalid limit');
  const pool=indexed?log.filter(e=>e.context==='a'):log;
  const scan=pool.slice(-limit);
  const known=new Map();
  for(const e of scan){
    if(filter&&e.context!=='a')continue;
    if(e.feedback===null||e.action===null)continue;
    if(typeof e.feedback!=='boolean'||![0,1].includes(e.action)||!Number.isInteger(e.x)||e.x<0||e.x>15)throw Error('invalid event');
    // Same observed case, same skill: keep only the last verified attempt.
    known.set(e.context+':'+e.x,e);
  }
  const scores=Array(8).fill(0);
  for(const e of known.values())for(let r=0;r<8;r++)
    scores[r]+=Number((apply(r,e.x)===e.action)===e.feedback);
  const winners=scores.flatMap((s,i)=>s===Math.max(...scores)?[i]:[]);
  return {rule:winners.length===1?winners[0]:null,scanned:scan.length,used:known.size,scores};
}
export function apply(r,x){return r===null?null:((x>>(r>>1))&1)^(r%2);}
export function act(r,x,{willing,opportunity,permitted}){
  const prediction=apply(r,x);
  const reasons=[];
  for(const [name,v] of Object.entries({willing,opportunity,permitted}))if(v!==true)reasons.push(name);
  if(prediction===null)reasons.push('unknown');
  return {prediction,reasons,action:reasons.length?null:prediction};
}
