// The index stores references, not additional demonstrations or practice votes.
const key=JSON.stringify;
const contextOf=e=>key([e.goal,e.context]);
const text=s=>typeof s==='string' && s.trim().length>0;
function check(condition){if(!condition)throw new TypeError('invalid or conflicting observation');}

export function evidenceIndex(episodes,raw){
  const observations=new Map(), sources=new Map(), accepted=new Set();
  const branches=new Map(), timeline=[], outcomes=new Map();
  // Episodes are preloaded during restore; only the replayed prefix can be cited.
  const visible=new Map(), fragments=new Map(), citedBy=new Map();
  const holds=new Map();
  let traceFormat=0;
  const decision=row=>row?.hold!==undefined||row?.release!==undefined;
  function assess(id){
    check(visible.has(id)&&!decision(fragments.get(id)));
    // Earlier references give a topological order, including shared subgraphs.
    const scope=new Set([id]),available=new Set();
    for(const current of scope)for(const group of fragments.get(current)?.needs??[])
      for(const ref of group)scope.add(ref);
    const complete=group=>group.every(ref=>available.has(ref));
    for(const current of [...scope].sort((a,b)=>visible.get(a)-visible.get(b))){
      const groups=fragments.get(current)?.needs;
      if(!holds.get(current)?.size&&(!groups||groups.some(complete)))available.add(current);
    }
    const routes=fragments.get(id)?.needs?.filter(complete)??[];
    return {status:available.has(id)?'available':'unresolved',holds:[...(holds.get(id)??[])],routes:structuredClone(routes)};
  }
  function append(kind,id,value=id){
    visible.set(id,timeline.length);timeline.push([kind,value]);
    if(kind==='trace')for(const ref of value.refs){
      if(!citedBy.has(ref))citedBy.set(ref,[]);
      citedBy.get(ref).push(id);
    }
  }
  function connections(id,{direction='up'}={}){
    check(visible.has(id)&&(direction==='up'||direction==='down'));
    const end=timeline.length;
    return (function*(){
      const queue=new Set([id]);
      for(const current of queue){
        const [kind]=timeline[visible.get(current)];
        const refs=fragments.get(current)?.refs??[];
        yield {id:current,kind,refs:[...refs]};
        // Reverse lists can grow while paused; their suffix belongs to a later query.
        const next=direction==='up'?refs:citedBy.get(current)??[];
        for(const ref of next){
          if(visible.get(ref)>=end)break;
          queue.add(ref);
        }
      }
    })();
  }
  function trace(data,restoring=false){
    check(data&&Object.getPrototypeOf(data)===Object.prototype);
    const {id,content,context,aspects:labels=[],refs:links=[],needs,hold,release}=data;
    check(Object.keys(data).every(k=>['id','content','context','aspects','refs','needs','hold','release'].includes(k)));
    check(text(id)&&(text(content)||Number.isSafeInteger(content)));
    check(context===undefined||text(context));
    check(Array.isArray(labels)&&Array.isArray(links));
    const aspects=[...labels],refs=[...links];
    for(const list of [aspects,refs])check(list.every(text)&&new Set(list).size===list.length);
    check(!episodes.has(id)&&!observations.has(id)&&!raw.has(id)&&refs.every(ref=>visible.has(ref)));
    const row={id,content:content===0?0:content,...(context===undefined?{}:{context}),aspects,refs};
    const modes=[needs,hold,release].filter(v=>v!==undefined).length;
    check(modes<=1);
    if(needs!==undefined){
      check(Array.isArray(needs));
      const allowed=new Set(refs),seen=new Set();
      row.needs=[...needs].map(group=>{
        check(Array.isArray(group));
        const ids=[...group];
        check(ids.length&&new Set(ids).size===ids.length&&ids.every(r=>allowed.has(r)&&!decision(fragments.get(r))));
        const signature=key([...ids].sort());
        check(!seen.has(signature));seen.add(signature);
        return ids;
      });
      check(row.needs.length);
    }
    if(hold!==undefined){
      check(refs.includes(hold)&&fragments.has(hold)&&!decision(fragments.get(hold)));
      row.hold=hold;
    }
    if(release!==undefined){
      check(refs.includes(release)&&fragments.get(release)?.hold!==undefined);
      row.release=release;
    }
    const old=fragments.get(id);
    if(old){check(!restoring&&key(old)===key(row));return structuredClone(old);}
    if(hold!==undefined){
      if(!holds.has(hold))holds.set(hold,new Set());
      holds.get(hold).add(id);
    }
    if(release!==undefined)check(holds.get(fragments.get(release).hold)?.delete(release));
    traceFormat=Math.max(traceFormat,modes?8:7);
    fragments.set(id,row);append('trace',id,row);
    return structuredClone(row);
  }
  // Posting lists contain only ordinals. Details stay in their original episode.
  const points=[], postings=new Map();
  const byScope=new Map(),anchors=new Map();
  const tag=(field,value)=>key([field,value]);
  function anchor(row,x,y){
    const signature=key([x,y]),scope=contextOf(row);
    if(!anchors.has(signature))anchors.set(signature,new Map());
    anchors.get(signature).set(scope,{goal:row.goal,context:row.context});
  }
  function link(row,ref){
    const ordinal=points.push(ref)-1;
    const tags=['id','goal','context'].map(k=>tag(k,row[k]));
    const scope=contextOf(row),a=ref.kind==='practice'?row.attempts[ref.index]:null;
    const output=a?a.steps.at(-1):row.output,ok=a?a.ok:ref.kind==='outcome'?null:true;
    tags.push(tag('input',row.input),tag('output',output),tag('ok',ok));
    if(ok)anchor(row,row.input,output);
    if(ref.kind!=='outcome'){
      if(!byScope.has(scope))byScope.set(scope,[]);
      byScope.get(scope).push(ref);
    }
    if(ref.kind==='outcome'){
      for(const skill of new Set(row.path))tags.push(tag('skill',skill));
    }else if(ref.kind==='observation')tags.push(tag('source',ref.source));
    else {
      const attempt=row.attempts[ref.index];
      if(attempt.source!==null)tags.push(tag('parentId',attempt.source));
      for(const skill of new Set(attempt.path))tags.push(tag('skill',skill));
    }
    for(const t of tags){
      if(!postings.has(t))postings.set(t,[]);
      postings.get(t).push(ordinal);
    }
  }
  function lookup(store,id){
    check(text(id));
    return structuredClone(store.get(id)??null);
  }
  function sameResult(output){
    check(Number.isSafeInteger(output));
    return associate({output,ok:null});
  }
  function detail(ref){
    if(ref.kind==='outcome')return structuredClone(raw.get(ref.id));
    if(ref.kind==='observation')return {...observations.get(ref.id),kind:ref.kind,ok:true};
    const row=episodes.get(ref.id),a=row.attempts[ref.index];
    return {...ref,goal:row.goal,context:row.context,input:row.input,...structuredClone(a),
      parentId:a.source,output:a.steps.at(-1),basis:structuredClone(row.basis??[])};
  }
  function associate(query={}){
    const fields=['input','output','ok','goal','context'].filter(k=>query[k]!==undefined);
    const lists=fields.map(k=>{
      const v=query[k];
      check(k==='ok'?(v===null||typeof v==='boolean'):k==='input'||k==='output'?Number.isSafeInteger(v):text(v));
      return postings.get(tag(k,v))??[];
    }).sort((a,b)=>a.length-b.length);
    const {skills=[]}=query;
    check(Array.isArray(skills)&&skills.every(text));
    const preferred=[...new Set(skills)].map(s=>postings.get(tag('skill',s))??[]);
    const length=lists[0]?.length??points.length;
    function contains(list,n){
      let lo=0,hi=list.length;
      while(lo<hi){const mid=Math.floor((lo+hi)/2);if(list[mid]<n)lo=mid+1;else hi=mid;}
      return list[lo]===n;
    }
    // Postings are append-only. Freeze the end, not a copy of the archive.
    return (function*(){
      for(const priority of preferred.length?[true,false]:[false]){
        for(let i=length-1;i>=0;i--){
          const n=lists.length?lists[0][i]:i;
          if(!lists.every(list=>contains(list,n)))continue;
          if(priority!==preferred.some(list=>contains(list,n)))continue;
          yield detail(points[n]);
        }
      }
    })();
  }
  function* facts(scope){
    for(const ref of byScope.get(contextOf(scope))??[]){
      if(ref.kind==='example'){
        const [input,output]=episodes.get(ref.id).examples[ref.index];
        yield {input,output,ok:true,ref:{...ref}};
      }else{
        const {input,output,ok}=detail(ref);
        yield {input,output,ok,ref:{...ref}};
      }
    }
  }
  function related(input,output){
    const bucket=anchors.get(key([input,output]));
    const size=bucket?.size??0;
    return (function*(){
      if(!size)return;
      let left=size;
      for(const item of bucket.values()){yield {...item};if(!--left)return;}
    })();
  }
  function experiences(query={}){
    const {skills,limit=8,offset=0}=query;
    check(Number.isSafeInteger(limit)&&limit>=0&&limit<=64&&Number.isSafeInteger(offset)&&offset>=0);
    check(skills===undefined || (Array.isArray(skills)&&skills.every(text)));
    const fields=['id','goal','context','source','parentId'].filter(k=>query[k]!==undefined);
    check(fields.every(k=>text(query[k])));
    if(!limit)return [];
    const list=(field,v)=>postings.get(tag(field,v))??[];
    const skillSet=skills && new Set(skills);
    if(skillSet?.size===0)return [];
    // Merge newest-first, consuming all matching references to a point at once.
    const queues=fields.length ? [fields.map(k=>list(k,query[k])).sort((a,b)=>a.length-b.length)[0]]
      : skillSet ? [...skillSet].map(s=>list('skill',s)) : null;
    const cursors=queues?.map(q=>q.length-1), found=[];
    let ordinal=points.length,skip=offset;
    while(found.length<limit){
      if(queues){
        ordinal=-1;
        for(let i=0;i<queues.length;i++)if(cursors[i]>=0)ordinal=Math.max(ordinal,queues[i][cursors[i]]);
        if(ordinal<0)break;
        for(let i=0;i<queues.length;i++)if(queues[i][cursors[i]]===ordinal)cursors[i]--;
      }else if(--ordinal<0)break;
      const ref=points[ordinal], observation=ref.kind==='observation';
      const row=observation?observations.get(ref.id):ref.kind==='outcome'?raw.get(ref.id):episodes.get(ref.id);
      const a=observation?null:ref.kind==='outcome'?row:row.attempts[ref.index];
      if(fields.some(k=>(k==='parentId'?a?.source:row[k])!==query[k]))continue;
      if(skillSet&&!a?.path.some(s=>skillSet.has(s)))continue;
      if(skip){skip--;continue;}
      found.push(detail(ref));
    }
    return found;
  }
  function observe({id,source,goal,context,input,output}){
    check([id,source,goal,context].every(text) && [input,output].every(Number.isSafeInteger));
    check(!episodes.has(id)&&!raw.has(id)&&!fragments.has(id));
    const row={id,source,goal,context,input,output};
    const old=observations.get(id),origin=sources.get(source);
    if(old)check(key(old)===key(row));
    if(origin)check(key({...row,id:origin.id})===key(origin));
    if(!origin)sources.set(source,row);
    observations.set(id,row);
    return structuredClone(row);
  }
  function add(row,output,ok,ref){
    link(row,ref);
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
    accepted.add(row.source);append('ingest',id);return true;
  }
  function record(id){
    const row=episodes.get(id);check(row && !observations.has(id));
    const scope=contextOf(row);
    if(!byScope.has(scope))byScope.set(scope,[]);
    row.examples.forEach(([x,y],index)=>{
      anchor(row,x,y);byScope.get(scope).push({kind:'example',id,index});
    });
    row.attempts.forEach((a,index)=>add(row,a.steps.at(-1),a.ok,{kind:'practice',id,index}));
    append('practice',id);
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
  function addOutcome(row){
    check(!episodes.has(row.id)&&!observations.has(row.id)&&!fragments.has(row.id));
    raw.add(row);link(row,{kind:'outcome',id:row.id});append('outcome',row.id,row);
  }
  function restore(data){
    for(const row of data.observations)observe(row);
    const ids=episodes.keys();
    for(const [kind,id] of data.timeline){
      if(kind==='ingest')check(ingest(id));
      else if(kind==='trace')trace(id,true);
      else if(kind==='outcome')addOutcome(id);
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
  return {observe,ingest,record,addOutcome,evidence,experiences,associate,connections,facts,related,restore,
    result:id=>lookup(raw,id),fragment:id=>lookup(fragments,id),sameResult,
    trace,traces:()=>structuredClone([...fragments.values()]),traceVersion:()=>traceFormat,assess,
    has:id=>observations.has(id)||raw.has(id)||fragments.has(id),
    dump:()=>({observations:[...observations.values()],timeline})};
}
