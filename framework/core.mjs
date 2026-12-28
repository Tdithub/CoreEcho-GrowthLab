// Offline learning over deterministic, side-effect-free integer skills.
const text = x => typeof x === 'string' && x.trim().length > 0;
const integer = Number.isSafeInteger;
const key = JSON.stringify;
const copy = structuredClone;
function requireThat(valid, message) {
  if (!valid) throw new TypeError(message);
}

function requestOf({id,goal,context,input,examples=[],budget=1}) {
  requireThat([id,goal,context].every(text) && integer(input), 'invalid episode');
  requireThat(integer(budget) && budget>0 && budget<=4096, 'invalid budget');
  requireThat(Array.isArray(examples) && examples.length<=64 && examples.every(
    p=>Array.isArray(p) && p.length===2 && integer(p[0]) && integer(p[1])), 'invalid examples');
  return {id,goal,context,input,examples:copy(examples),budget};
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
  requireThat(data.version===1 && Array.isArray(data.events),'invalid snapshot');
  return build(data.config,data.events);
}

function build({id,skills,maxDepth=3},saved) {
  requireThat(text(id) && Array.isArray(skills) && skills.length>0 && skills.length<=16 &&
    skills.every(text) && new Set(skills).size===skills.length,'invalid individual or skills');
  requireThat(integer(maxDepth) && maxDepth>=1 && maxDepth<=6,'invalid depth');
  const config={id,skills:[...skills],maxDepth};
  const episodes=new Map(), links=new Map(), learned=new Map(), lastTrial=new Map();
  const situation=q=>key([q.goal,q.context,q.input,q.examples]);
  let busy=false;
  function record(event) {
    const req=requestOf(event);
    requireThat(!episodes.has(req.id) && Array.isArray(event.attempts) &&
      event.attempts.length<=req.budget,'invalid history');
    const tags=new Set();
    for (const [i,a] of event.attempts.entries()) {
      requireThat(Array.isArray(a.path) && a.path.length>0 && a.path.length<=maxDepth &&
        a.path.every(s=>config.skills.includes(s)) && Array.isArray(a.steps) &&
        a.steps.length===a.path.length+1 && a.steps.every(integer) && a.steps[0]===req.input &&
        typeof a.ok==='boolean' && (!a.ok || i===event.attempts.length-1),'invalid attempt');
      for(const s of a.path) tags.add(s);
    }
    requireThat(event.ok===(event.attempts.at(-1)?.ok??false),'outcome mismatch');
    episodes.set(req.id,event);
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
  for(const event of saved)record(event);

  function* candidates(req) {
    const recent=[...learned.values()].reverse();
    for(const e of recent)if(e.goal===req.goal && e.context===req.context)
      yield [e.attempts.at(-1).path,e.id,'reuse'];
    for(const s of config.skills)yield [[s],null,'search'];
    for(const e of recent){
      const path=e.attempts.at(-1).path;
      if(path.length<maxDepth)for(const s of config.skills)yield [[...path,s],e.id,'extend'];
    }
    for(let n=2;n<=maxDepth;n++)for(const path of chains(config.skills,n))yield [path,null,'search'];
  }

  function practice(request,tools,feedback) {
    requireThat(!busy,'practice already running');
    const req=requestOf(request), prior=episodes.get(req.id);
    if(prior){
      requireThat(key(requestOf(prior))===key(req),'conflicting episode id');
      return copy(prior);
    }
    requireThat(typeof feedback==='function' && config.skills.every(s=>Object.hasOwn(tools,s) &&
      typeof tools[s]==='function'),'missing skill or feedback');
    busy=true;
    try {
      const event={...req,attempts:[],ok:false,checked:0,calls:0,stop:'exhausted'};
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
      for(const [path,source,origin] of ranked()){
        if(event.checked===4096){event.stop='search-limit';break;}
        event.checked++;
        if(!req.examples.every(([x,y])=>apply(path,x).at(-1)===y))continue;
        const steps=apply(path,req.input), ok=feedback(steps.at(-1));
        requireThat(typeof ok==='boolean','feedback must be boolean');
        event.attempts.push({path:[...path],steps,source,origin,ok});
        if(ok){event.ok=true;event.stop='success';break;}
        if(event.attempts.length>=req.budget){event.stop='budget';break;}
      }
      record(event);return copy(event);
    } finally {busy=false;}
  }
  function recall({skill,limit=8}) {
    requireThat(text(skill) && integer(limit) && limit>=0,'invalid recall');
    const ids=links.get(skill)??[];
    return ids.slice(Math.max(0,ids.length-limit)).reverse().map(i=>copy(episodes.get(i)));
  }
  return {practice,recall,snapshot:()=>key({version:1,config,events:[...episodes.values()]})};
}
