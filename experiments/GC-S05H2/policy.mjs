import {build,query} from './search.mjs';
export const fields=['item','ctx','tag','format'];
export function engine(skills){
  const tree=build('tree',skills),buckets=Array.from({length:16},()=>[]);
  for(const s of skills)buckets[s.op].push(s);
  function wide(q){
    const pool=buckets[q.op],best=[];
    for(const s of pool){
      const score=fields.reduce((n,k)=>n+Number(q[k]===s[k]),0);
      let i=best.length;
      while(i&&best[i-1].score<score)i--;
      if(i<5){best.splice(i,0,{s,score});if(best.length>5)best.pop();}
    }
    const pick=best[0].score>=3&&best[0].score>best[1].score?best[0].s.id:null;
    return {best,pick,scored:pool.length};
  }
  function choose(q,best){
    // First mismatch with the leading record, then disagreement among the top five.
    return fields.find(k=>q[k]!==best[0].s[k])??fields.find(k=>best.some(v=>v.s[k]!==q[k]))??'tag';
  }
  return (method,q,ask,randomField)=>{
    if(method==='tree'||method==='expanded'){
      const {pool,best,pick}=query(method==='tree'?tree:v=>buckets[v.op],q);
      return {pick,scored:pool.length,best};
    }
    const first=wide(q);
    if(method==='wide')return {pick:first.pick,scored:first.scored};
    if(method==='strict')return {pick:first.best[0].score===4?first.pick:null,scored:first.scored};
    const field=method==='directed'?choose(q,first.best):randomField;
    const value=ask(field),last=wide(value===null?q:{...q,[field]:value});
    return {pick:last.pick,scored:first.scored+last.scored,field,value};
  };
}
