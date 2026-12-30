// Offline learning over deterministic, side-effect-free integer skills.
import {evidenceIndex} from './evidence.mjs';
import {branchIndex,measurements,rangeOf} from './parts.mjs';
import {variants} from './revisions.mjs';
import {outcomeMemory} from './outcomes.mjs';
const text = x => typeof x === 'string' && x.trim().length > 0;
const integer = Number.isSafeInteger;
const key = JSON.stringify;
const copy = structuredClone;
function requireThat(valid, message) {
  if (!valid) throw new TypeError(message);
}

function requestOf({id,goal,context,input,examples=[],budget=1,memoryLimit=0,temporary=false,hint,partHint,useParts=false,revise=false}) {
  requireThat([id,goal,context].every(text) && integer(input), 'invalid episode');
  requireThat(integer(budget) && budget>0 && budget<=4096, 'invalid budget');
  requireThat(Array.isArray(examples) && examples.length<=64 && examples.every(
    p=>Array.isArray(p) && p.length===2 && integer(p[0]) && integer(p[1])), 'invalid examples');
  requireThat(integer(memoryLimit)&&memoryLimit>=0&&memoryLimit<=64,'invalid memory limit');
  requireThat(typeof temporary==='boolean','invalid retention');
  const req={id,goal,context,input,examples:copy(examples),budget,memoryLimit,...(temporary?{temporary}: {})};
  requireThat(typeof useParts==='boolean' && !(hint&&partHint),'invalid local options');
  if(useParts)req.useParts=true;
  requireThat(typeof revise==='boolean','invalid revision option');
  if(revise)req.revise=true;
  if(partHint!==undefined){
    requireThat(text(partHint?.id)&&integer(partHint.index)&&partHint.index>=0,'invalid part hint');
    req.partHint={id:partHint.id,index:partHint.index,...rangeOf(partHint,6)};
  }
  if(hint!==undefined){
    requireThat(text(hint?.id)&&integer(hint.index)&&hint.index>=0,'invalid hint');
    req.hint={id:hint.id,index:hint.index};
  }
  return req;
}

function* chains(skills,depth) {
  if (!depth) { yield []; return; }
  for (const prefix of chains(skills,depth-1)) for (const s of skills) yield [...prefix,s];
}

export function createCore(options) {
  return build(options,[]);
}

export function restoreCore(snapshot) {
  const data=JSON.parse(snapshot);
  requireThat([1,2,3,4,5,6,7,8].includes(data.version) && Array.isArray(data.events),'invalid snapshot');
  requireThat((data.version>=7)===Boolean(data.memory?.timeline?.some(([kind])=>kind==='trace')),'invalid trace version');
  if(data.version<6)requireThat(!data.memory?.timeline?.some(([kind])=>kind==='outcome'),'invalid outcome version');
  if(data.version<5)requireThat(!data.events.some(e=>e.revise),'invalid revision version');
  if(data.version>=2)requireThat(data.memory,'missing memory');
  return build(data.config,data.events,data.version>=2?data.memory:null,data.version);
}

function build({id,skills,maxDepth=3},saved,memory,savedVersion) {
  requireThat(text(id) && Array.isArray(skills) && skills.length>0 && skills.length<=16 &&
    skills.every(text) && new Set(skills).size===skills.length,'invalid individual or skills');
  requireThat(integer(maxDepth) && maxDepth>=1 && maxDepth<=6,'invalid depth');
  const config={id,skills:[...skills],maxDepth};
  const episodes=new Map(), links=new Map(), learned=new Map(), lastTrial=new Map();
  const raw=outcomeMemory(config);
  const index=evidenceIndex(episodes,raw);
  const branches=branchIndex(episodes);
  const situation=q=>key([q.goal,q.context,q.input,q.examples]);
  let busy=false, version=2;
  function hinted(hint){
    const a=episodes.get(hint.id)?.attempts[hint.index];
    requireThat(a?.ok===true,'missing or unsuccessful hint');
    return a.path;
  }
  function record(event,restoring=false) {
    const req=requestOf(event);
    const suggested=req.hint && hinted(req.hint);
    if(req.partHint)branches.resolve(req.partHint);
    requireThat(!req.temporary && !episodes.has(req.id) && Array.isArray(event.attempts) &&
      event.attempts.length<=req.budget,'invalid history');
    // Several parents may yield the same path. Rebuild its first eligible source.
    if(restoring&&req.revise&&event.attempts.length){
      const pending=new Map(event.attempts.map(a=>[key(a.path),a])),seen=new Set();
      for(const [path,source,origin,partRef,edit] of candidates(req)){
        const token=key(path);
        if(seen.has(token))continue;
        if(seen.size>=4096)break;
        seen.add(token);
        const a=pending.get(token);
        if(!a)continue;
        requireThat(a.source===source&&a.origin===origin&&key(a.edit)===key(edit)&&
          key(a.partRef)===key(partRef??undefined),'revision provenance mismatch');
        pending.delete(token);
        if(!pending.size)break;
      }
      requireThat(!pending.size,'unreachable revision');
    }
    const tags=new Set(),seenPaths=new Set();
    for (const [i,a] of event.attempts.entries()) {
      requireThat(Array.isArray(a.path) && a.path.length>0 && a.path.length<=maxDepth &&
        a.path.every(s=>config.skills.includes(s)) && Array.isArray(a.steps) &&
        a.steps.length===a.path.length+1 && a.steps.every(integer) && a.steps[0]===req.input &&
        typeof a.ok==='boolean' && (!a.ok || i===event.attempts.length-1),'invalid attempt');
      requireThat(!seenPaths.has(key(a.path)),'duplicate attempted path');
      seenPaths.add(key(a.path));
      for(const s of a.path) tags.add(s);
      if(a.parts!==undefined)measurements(a.parts,a.path.length);
      requireThat(a.origin==='revise'||a.edit===undefined,'unexpected edit');
      if(a.origin==='search')requireThat(a.source===null,'unexpected source');
      else if(a.origin==='borrow'||a.origin==='revise'){
        const parent=episodes.get(a.source);
        requireThat(req.revise&&parent?.ok&&parent.context===req.context,'invalid revision source');
        const before=parent.attempts.at(-1).path;
        if(a.origin==='borrow')requireThat(key(before)===key(a.path),'invalid borrowed path');
        else requireThat(variants(before,config.skills,maxDepth).some(v=>
          key(v.path)===key(a.path)&&key(v.edit)===key(a.edit)),'invalid edit');
      }
      else if(a.origin==='part'){
        const ref=a.partRef;
        requireThat(text(ref?.id)&&integer(ref.index)&&ref.index>=0&&ref.id===a.source&&
          (key(req.partHint)===key(ref)||(req.useParts&&episodes.get(ref.id)?.context===req.context))&&
          key(branches.resolve(ref))===key(a.path),'invalid local reference');
      }
      else if(a.origin==='hint')requireThat(suggested && req.hint.id===a.source &&
        key(suggested)===key(a.path),'invalid hint path');
      else {
        const parent=episodes.get(a.source),extend=a.origin==='extend';
        requireThat(parent?.ok && (extend || (a.origin==='reuse' &&
          parent.goal===req.goal && parent.context===req.context)) &&
          key(parent.attempts.at(-1).path)===key(extend?a.path.slice(0,-1):a.path),'invalid parent path');
      }
    }
    requireThat(event.ok===(event.attempts.at(-1)?.ok??false),'outcome mismatch');
    episodes.set(req.id,event);
    if(req.revise)version=5;
    else if(req.partHint||req.useParts||event.attempts.some(a=>a.parts!==undefined))version=Math.max(4,version);
    else if(req.hint)version=Math.max(3,version);
    branches.record(event);
    if(event.attempts.length)lastTrial.set(situation(req),event);
    for(const s of tags) {
      if(!links.has(s))links.set(s,[]);
      links.get(s).push(req.id);
    }
    if(event.ok){
      const k=key([req.goal,req.context,event.attempts.at(-1).path]);
      learned.delete(k);learned.set(k,event);
    }
  }
  for(const event of saved)record(event,true);
  if(memory)index.restore(memory);
  else for(const event of saved)index.record(event.id);
  requireThat((savedVersion===8)===(index.traceVersion()===8),'invalid reassessment version');

  function* candidates(req) {
    if(req.hint)yield [hinted(req.hint),req.hint.id,'hint'];
    if(req.partHint)yield [branches.resolve(req.partHint),req.partHint.id,'part',req.partHint];
    const recent=[...learned.values()].reverse();
    for(const e of recent)if(e.goal===req.goal && e.context===req.context)
      yield [e.attempts.at(-1).path,e.id,'reuse'];
    if(req.useParts)yield* branches.suggestions(req.context);
    for(const s of config.skills)yield [[s],null,'search'];
    if(req.revise){
      // Reserve room for ordinary search even with many unrelated memories.
      const parents=new Set();
      for(const e of recent){
        if(e.context!==req.context)continue;
        const path=e.attempts.at(-1).path,token=key(path);
        if(parents.has(token))continue;
        parents.add(token);
        yield [path,e.id,'borrow'];
        for(const v of variants(path,config.skills,maxDepth))yield [v.path,e.id,'revise',null,v.edit];
        if(parents.size>=8)break;
      }
    }
    for(const e of recent){
      const path=e.attempts.at(-1).path;
      if(path.length<maxDepth)for(const s of config.skills)yield [[...path,s],e.id,'extend'];
    }
    for(let n=2;n<=maxDepth;n++)for(const path of chains(config.skills,n))yield [path,null,'search'];
  }

  function practice(request,tools,feedback,{onAttempt}={}) {
    requireThat(!busy,'practice already running');
    const req=requestOf(request), prior=episodes.get(req.id);
    requireThat(!index.has(req.id),'observation id already used');
    if(prior){
      requireThat(key(requestOf(prior))===key(req),'conflicting episode id');
      return copy(prior);
    }
    requireThat(onAttempt===undefined || typeof onAttempt==='function','invalid attempt handler');
    requireThat(typeof feedback==='function' && config.skills.every(s=>Object.hasOwn(tools,s) &&
      typeof tools[s]==='function'),'missing skill or feedback');
    busy=true;
    try {
      const event={...req,attempts:[],ok:false,checked:0,calls:0,stop:'exhausted'};
      const evidence=index.evidence({...req,limit:req.memoryLimit});
      event.basis=evidence.map(e=>e.refs.at(-1));
      // Consult conflict flags across the branch, even if the other item is off-page.
      const rules=evidence.filter(a=>!a.conflict&&!req.examples.some(([x])=>x===a.input));
      const tried=new Set();
      const previous=lastTrial.get(situation(req));
      const missed=new Set(previous?.attempts.filter(a=>!a.ok).map(a=>key(a.path)));
      function* ranked(){
        const later=[];
        for(const candidate of candidates(req)){
          const token=key(candidate[0]);
          if(tried.has(token))continue;
          tried.add(token);
          if(missed.has(token))later.push(candidate);
          else yield candidate;
        }
        yield* later;
      }
      function apply(path,input){
        const steps=[input];
        for(const s of path){
          const out=tools[s](steps.at(-1));
          requireThat(integer(out),'skill must return a safe integer');
          event.calls++;steps.push(out);
        }
        return steps;
      }
      function* compatible(){
        const deferred=[];
        for(const candidate of ranked()){
          if(event.checked===4096){event.stop='search-limit';break;}
          event.checked++;
          const path=candidate[0];
          if(!req.examples.every(([x,y])=>apply(path,x).at(-1)===y))continue;
          if(rules.every(e=>(apply(path,e.input).at(-1)===e.output)===e.ok))yield candidate;
          else deferred.push(candidate);
        }
        yield* deferred;
      }
      const avoid=new Set();
      function* proposals(){
        const held=[];
        for(const [path,source,origin,partRef,edit] of compatible()){
          const steps=apply(path,req.input);
          const proposal={path:[...path],steps,source,origin};
          if(partRef)proposal.partRef={...partRef};
          if(edit)proposal.edit={...edit};
          if(avoid.has(steps.at(-1)))held.push(proposal);
          else yield proposal;
        }
        // A past rejection changes priority, not the set of allowed actions.
        yield* held;
      }
      for(const attempt of proposals()){
        const result=attempt.steps.at(-1);
        const response=feedback(result,copy({path:attempt.path,steps:attempt.steps}));
        const ok=typeof response==='boolean'?response:response?.ok;
        requireThat(typeof ok==='boolean','feedback must be boolean');
        if(typeof response!=='boolean')attempt.parts=measurements(response.parts,attempt.path.length);
        attempt.ok=ok;
        const indexInEvent=event.attempts.push(attempt)-1;
        if(onAttempt){
          const {id,goal,context,input}=req;
          const decision=onAttempt({id,goal,context,input,index:indexInEvent,attempt:copy(attempt)});
          requireThat([undefined,'stop','avoid-output'].includes(decision),'invalid live decision');
          if(decision)attempt.decision=decision;
          if(!ok && decision==='stop'){event.stop='stopped';break;}
          if(!ok && decision==='avoid-output')avoid.add(result);
        }
        if(ok){event.ok=true;event.stop='success';break;}
        if(event.attempts.length>=req.budget){event.stop='budget';break;}
      }
      if(!req.temporary){record(event);index.record(event.id);}
      return copy(event);
    } finally {busy=false;}
  }
  function recall({skill,limit=8}) {
    requireThat(text(skill) && integer(limit) && limit>=0,'invalid recall');
    const ids=links.get(skill)??[];
    return ids.slice(Math.max(0,ids.length-limit)).reverse().map(i=>copy(episodes.get(i)));
  }
  function probe(ref,tools){
    requireThat(text(ref?.id)&&integer(ref.index)&&ref.index>=0,'invalid probe');
    const path=hinted(ref);
    return input=>{
      requireThat(integer(input),'invalid probe input');
      let x=input;
      for(const skill of path){
        requireThat(Object.hasOwn(tools,skill)&&typeof tools[skill]==='function','missing skill');
        x=tools[skill](x);requireThat(integer(x),'invalid prediction');
      }
      return x;
    };
  }
  function readOnly(fn){
    requireThat(!busy,'practice already running');busy=true;
    try{return fn();}finally{busy=false;}
  }
  function review(ref,tools,{goal,context}){
    requireThat(text(goal)&&text(context),'invalid review scope');
    return readOnly(()=>{
      const predict=probe(ref,tools),cache=new Map(),checks=[];
      let conflict=false;
      for(const fact of index.facts({goal,context})){
        if(!cache.has(fact.input))cache.set(fact.input,predict(fact.input));
        const prediction=cache.get(fact.input);
        const consistent=(prediction===fact.output)===fact.ok;
        if(!consistent)conflict=true;
        checks.push({...fact,prediction,consistent});
      }
      return {status:conflict?'conflict':checks.length?'compatible':'unknown',checks};
    });
  }
  function related(ref,tools,input){
    return readOnly(()=>index.related(input,probe(ref,tools)(input)));
  }
  function act(request,tools){
    return readOnly(()=>{
      const req=copy(request);
      requireThat(!episodes.has(req.id)&&(!index.has(req.id)||raw.has(req.id)),'id already used');
      const row=raw.prepare(req,tools);
      if(!req.temporary&&!raw.has(req.id))index.addOutcome(row);
      return copy(row);
    });
  }
  const idle=fn=>arg=>{requireThat(!busy,'practice already running');return fn(arg);};
  return {practice,recall,observe:idle(index.observe),ingest:idle(index.ingest),evidence:index.evidence,
    experiences:index.experiences,local:branches.local,associate:index.associate,connections:index.connections,related,review,
    act,expect:raw.expect,suggest:raw.suggest,trace:data=>readOnly(()=>index.trace(data)),traces:index.traces,
    assess:index.assess,result:index.result,fragment:index.fragment,sameResult:index.sameResult,
    snapshot:()=>key({version:index.traceVersion()||(raw.active()?6:version),config,events:[...episodes.values()],memory:index.dump()})};
}
