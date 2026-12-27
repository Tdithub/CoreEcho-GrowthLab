const K=5;
export const methods=['scan','tree','context','history','graph'];
export function build(method,skills){
  const index=new Map(),edges=[];
  const add=(map,k,v)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(v);};
  const posting=(k)=>index.get(k)??[];
  if(method==='tree'){
    for(const s of skills){
      if(!index.has(s.op))index.set(s.op,new Map());
      add(index.get(s.op),s.item,s);
    }
    return q=>index.get(q.op)?.get(q.item)??[];
  }
  if(method==='scan')return ()=>skills;
  if(method==='context'){
    for(const s of skills)add(index,s.ctx,s);
    return q=>posting(q.ctx);
  }
  if(method==='history'){
    for(const s of skills)add(index,s.op,s);
    return q=>posting(q.prior).length?posting(q.prior):posting(q.op);
  }
  if(method!=='graph')throw Error(method);
  const linked=new Map();
  for(const s of skills){add(index,16*s.ctx+s.op,s);add(linked,32*s.op+s.item,s);}
  for(const members of linked.values())members.forEach((s,i)=>{
    edges[s.id]=[];
    for(let j=1;j<=Math.min(8,members.length-1);j++)edges[s.id].push(members[(i+j)%members.length]);
  });
  return q=>{
    const seeds=posting(16*q.ctx+q.op),pool=new Set(seeds);
    for(const s of seeds)for(const v of edges[s.id])pool.add(v);
    return [...pool];
  };
}
export function query(source,q){
  const pool=source(q),best=[];
  for(const s of pool){
    const score=4*(s.op===q.op)+4*(s.item===q.item)+2*(s.format===q.format)+2*(s.tag===q.tag)+(s.ctx===q.ctx);
    if(best.length===K&&score<best[K-1].score)continue;
    let i=best.length;
    while(i&&(score>best[i-1].score||(score===best[i-1].score&&s.id<best[i-1].id)))i--;
    if(i<K){best.splice(i,0,{id:s.id,score});if(best.length>K)best.pop();}
  }
  const pick=best.length&&best[0].score>=11&&best[0].score!==best[1]?.score?best[0].id:null;
  return {pool,best,pick};
}
