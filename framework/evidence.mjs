// The index stores references, not additional demonstrations or practice votes.
const key=JSON.stringify;
const contextOf=e=>key([e.goal,e.context]);
const text=s=>typeof s==='string' && s.trim().length>0;
function check(condition){if(!condition)throw new TypeError('invalid or conflicting observation');}

export function evidenceIndex(episodes){
  const observations=new Map(), sources=new Map(), accepted=new Set();
  const branches=new Map(), timeline=[], outcomes=new Map();
  function observe({id,source,goal,context,input,output}){
    check([id,source,goal,context].every(text) && [input,output].every(Number.isSafeInteger));
    check(!episodes.has(id));
    const row={id,source,goal,context,input,output};
    const old=observations.get(id),origin=sources.get(source);
    if(old)check(key(old)===key(row));
    if(origin)check(key({...row,id:origin.id})===key(origin));
    if(!origin)sources.set(source,row);
    observations.set(id,row);
    return structuredClone(row);
  }
  function add(row,output,ok,ref){
    const scope=contextOf(row),signature=key([row.input,output,ok]);
    if(!branches.has(scope))branches.set(scope,{all:new Map(),recent:[]});
    const {all:group,recent}=branches.get(scope);
    const item=group.get(signature)??{input:row.input,output,ok,refs:[]};
    item.refs.push(ref);
    group.set(signature,item);
    const pos=recent.indexOf(item);
    if(pos>=0)recent.splice(pos,1);
    recent.unshift(item);if(recent.length>64)recent.pop();
    const k=key([scope,row.input]);
    if(!outcomes.has(k))outcomes.set(k,{yes:new Set(),no:new Set()});
    const flags=outcomes.get(k);
    (ok?flags.yes:flags.no).add(output);
  }
  function ingest(id){
    const row=observations.get(id);check(row);
    if(accepted.has(row.source))return false;
    add(row,row.output,true,{kind:'observation',id,source:row.source});
    accepted.add(row.source);timeline.push(['ingest',id]);return true;
  }
  function record(id){
    const row=episodes.get(id);check(row && !observations.has(id));
    row.attempts.forEach((a,index)=>add(row,a.steps.at(-1),a.ok,{kind:'practice',id,index}));
    timeline.push(['practice',id]);
  }
  function evidence({goal,context,limit=8}){
    check(text(goal)&&text(context)&&Number.isSafeInteger(limit)&&limit>=0&&limit<=64);
    if(!limit)return [];
    const group=branches.get(contextOf({goal,context}));
    if(!group)return [];
    return group.recent.slice(0,limit).map(item=>{
      const {yes,no}=outcomes.get(key([contextOf({goal,context}),item.input]));
      const conflict=item.ok ? yes.size>1 || no.has(item.output) : yes.has(item.output);
      return {...structuredClone(item),conflict};
    });
  }
  function restore(data){
    for(const row of data.observations)observe(row);
    const ids=episodes.keys();
    for(const [kind,id] of data.timeline){
      if(kind==='ingest')check(ingest(id));
      else {
        check(kind==='practice' && ids.next().value===id);
        const e=episodes.get(id);
        const refs=evidence({...e,limit:e.memoryLimit??0}).map(r=>r.refs.at(-1));
        check(key(refs)===key(e.basis??[]));
        record(id);
      }
    }
    check(ids.next().done);
  }
  return {observe,ingest,record,evidence,restore,has:id=>observations.has(id),
    dump:()=>({observations:[...observations.values()],timeline})};
}
