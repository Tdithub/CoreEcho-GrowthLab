const key=JSON.stringify;
function check(value){if(!value)throw new TypeError('invalid local experience');}

export function rangeOf(part,length){
  const {start,end}=part;
  check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&start<end&&end<=length);
  return {start,end};
}

export function measurements(parts,length){
  check(Array.isArray(parts));
  const seen=new Set(),out=[];
  for(const part of parts){
    const span=rangeOf(part,length),stamp=key(span);
    check(!seen.has(stamp)&&typeof part.ok==='boolean'&&typeof part.source==='string'&&part.source.trim());
    seen.add(stamp);out.push({...span,ok:part.ok,source:part.source});
  }
  return out;
}

export function branchIndex(episodes){
  // Index a single occurrence once. Longer combinations are matched on demand.
  const starts=new Map(),current=new Map();
  function record(e){
    e.attempts.forEach((a,index)=>{
      a.path.forEach((skill,start)=>{
        if(!starts.has(skill))starts.set(skill,[]);
        starts.get(skill).push({id:e.id,index,start});
      });
      for(const {start,end,ok} of a.parts??[]){
        const path=a.path.slice(start,end),k=key([e.context,path]);
        current.delete(k);
        if(ok)current.set(k,{context:e.context,path,ref:{id:e.id,index,start,end}});
      }
    });
  }
  function resolve({id,index,start,end}){
    const a=episodes.get(id)?.attempts[index];
    check(a?.parts?.some(p=>p.start===start&&p.end===end&&p.ok));
    return a.path.slice(start,end);
  }
  function local({path,goal,context,limit=8,offset=0}){
    check(Array.isArray(path)&&path.length>0&&path.every(s=>typeof s==='string'&&s.trim()));
    check(Number.isSafeInteger(limit)&&limit>=0&&limit<=64&&Number.isSafeInteger(offset)&&offset>=0);
    const hits=starts.get(path[0])??[],result=[];
    for(let i=hits.length-1;i>=0&&result.length<limit;i--){
      const {id,index,start}=hits[i],e=episodes.get(id),a=e.attempts[index];
      if((goal!==undefined&&goal!==e.goal)||(context!==undefined&&context!==e.context))continue;
      if(!path.every((s,j)=>s===a.path[start+j]))continue;
      if(offset){offset--;continue;}
      const end=start+path.length,p=a.parts?.find(p=>p.start===start&&p.end===end);
      result.push({id,index,start,end,goal:e.goal,context:e.context,path:[...path],
        input:a.steps[start],output:a.steps[end],steps:a.steps.slice(start,end+1),
        ok:p?.ok??null,source:p?.source??null,overall:a.ok});
    }
    return result;
  }
  function* suggestions(context){
    for(const item of [...current.values()].reverse())if(item.context===context)
      yield [item.path,item.ref.id,'part',item.ref];
  }
  return {record,resolve,local,suggestions};
}
