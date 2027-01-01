import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
const root=process.cwd(),keys=['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for(const k of keys) assert.equal(process.env[k],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'local-uncertainty');
const {restoreCore,createCore}=await import('../../framework/core.mjs');
const {read,steps}=await import('./reader.mjs');
const {environments,toolsFor}=await import('./worlds.mjs');
const {fields,score,mean,matches}=await import('./score.mjs');
const json=JSON.stringify;
function seal(x) {
  if(x && typeof x==='object' && !Object.isFrozen(x)) {
    Object.values(x).forEach(seal); Object.freeze(x);
  }
  return x;
}
function intern() {
  const values=[],seen=new Map();
  return {values,add(x){
    const k=json(x);
    if(!seen.has(k)) seen.set(k,values.push(seal(x))-1);
    return seen.get(k);
  }};
}
const records=intern(),cells=intern(),plans=intern(),tables=intern();
function source() {
  const file=JSON.parse(readFileSync(new URL('../cross-canvas/results.json',import.meta.url),'utf8'));
  const s=file.reports.find(w=>w.world==='stress').arms.find(a=>a.name==='G'&&!a.reverse).continued;
  return {version:s.version,config:file.config,events:[],memory:{observations:[],timeline:s.timeline.map(i=>file.records[i])}};
}
const base=seal(source()), prefix=base.memory.timeline;
function restore(snapshot) {
  const core=restoreCore(snapshot);
  assert.equal(core.snapshot(),snapshot);
  for(const t of core.traces()) for(const id of t.refs) assert(core.fragment(id)||core.result(id));
  return core;
}
function reopen(suffix) {
  return restore(json({...base,memory:{observations:[],timeline:prefix.concat(suffix.map(i=>records.values[i]))}}));
}
function save(core) {
  const snapshot=core.snapshot(),timeline=JSON.parse(snapshot).memory.timeline;
  assert.deepEqual(timeline.slice(0,prefix.length),prefix);
  const suffix=timeline.slice(prefix.length).map(r=>records.add(r));
  assert.equal(reopen(suffix).snapshot(),snapshot);
  return seal(suffix);
}
function trace(core,id,data,refs) { core.trace({id,content:json(data),refs:[...new Set(refs)]}); }
const content=(core,id)=>JSON.parse(core.fragment(id).content);
const project=({id,context,input,path,steps})=>({id,n:Number(context),x:input,path:path.join(''),out:steps.slice(1)});
const original=reopen([]);
const old=seal(prefix.filter(([kind])=>kind==='outcome').map(([,row])=>{
  assert.deepEqual(original.result(row.id),row); return project(row);
}));
assert.equal(old.length,138);
assert.deepEqual(old.slice(-2),[{id:'one',n:3,x:19,path:'ab',out:[13,104]},{id:'probe',n:5,x:3,path:'a',out:[6]}]);
assert.deepEqual(content(original,'before').forecasts.find(f=>f.path==='ab').steps,[19,38,304]);
assert.deepEqual(content(original,'new').review.keep,[]);
assert.deepEqual(content(original,'new').review.contradicted,content(original,'old').review.keep);
const reader=read(old), {facts,models,affected,discrepancies}=reader;
const ids=models.map((_,i)=>i), initial=seal(reader.screen(ids,facts));
assert.equal(affected.length,1);
assert.equal(discrepancies.length,1);
assert.equal(initial.keep.length,6);
const bits=arr=>arr.reduce((m,i)=>m|(1<<i),0);
const pool=seal([[0,1,5],[0,1,2],[0,5]].map(p=>({n:5,x:bits(p)})).concat({n:3,x:19}));
const choice=seal(reader.choose(initial.keep,pool));
assert.equal(reader.choose([],pool).pick,null);
const groups=[[5,[[5,6,7],[2,7],[2,3,7],[0,6,12],[1,2,6,7],[0,6,12,18]]],
              [3,[[3,4,5],[0,3],[1,2,4],[0,4,8],[1,2,4,5],[0,1,4,8]]]];
function question(group,n,x,path) {
  const kind=path.length>1?path:affected.includes(path)?'local':'other';
  return {group,n,x,path,kind};
}
const questions=seal([
  ...facts.map(({n,x,c})=>question((x&(x-1))?'seen':'pixel',n,x,c)),
  ...old.filter(r=>r.path.length>1).map(({n,x,path})=>question('replay',n,x,path)),
  ...groups.flatMap(([n,images])=>images.flatMap(image=>[...'abcd','ab','ba'].map(path=>question('new',n,bits(image),path))))
]);
assert.equal(questions.filter(q=>q.group==='pixel').length,136);
assert.equal(questions.filter(q=>q.group==='new').length,72);
const review=seal({models,affected,discrepancies,initial});
trace(original,'local',review,old.map(r=>r.id));
trace(original,'options',choice,['local']);
const ready=save(original);
const stopCore=reopen(ready);
const untried=seal({empty:predict('empty'),union:predict('union'),...baseline(),
  rules:predict('rules',initial.keep),noCount:predict('rules',initial.keep.filter(i=>models[i].field!=='count'))});
trace(stopCore,'pause',{pick:null,unresolved:initial.keep,reason:'no further evidence',plans:untried},['options','new','before']);
const stop=save(stopCore), stopped=reopen(stop), still=stopped.snapshot();
assert.deepEqual(content(stopped,'local'),review);
assert.deepEqual(content(stopped,'pause').unresolved,initial.keep);
const reread=read(old.map(r=>project(stopped.result(r.id))));
assert.deepEqual(reread.screen(ids,reread.facts),initial);
assert.deepEqual(reread.forecast('rules',initial.keep,questions),
  plans.values[content(stopped,'pause').plans.rules].cells.map(i=>cells.values[i]));
assert.equal(stopped.snapshot(),still);
assert(stop.every(i=>records.values[i][0]==='trace'));

// Renaming includes the entire table and both directions of the two-step questions.
const swap=s=>[...s].map(c=>({a:'b',b:'a'}[c]??c)).join('');
function symmetry(rows,extra=[]) {
  const rename=rs=>seal(rs.map(r=>({...r,path:swap(r.path)})));
  const other=read(rename(rows)), more=steps(rename(extra)), actual=steps(extra);
  assert.deepEqual(other.models,models.map(m=>m.c?{...m,c:swap(m.c)}:m));
  assert.deepEqual(other.affected,affected.map(swap));
  assert.deepEqual(other.screen(ids,other.facts),initial);
  assert.deepEqual(other.choose(initial.keep,pool),{...choice,tool:swap(choice.tool)});
  const filtered=reader.screen(initial.keep,actual);
  assert.deepEqual(other.screen(initial.keep,more),filtered);
  const renamed=rename(questions);
  for(const mode of ['rules','mask','exact','union']) assert.deepEqual(
    reader.forecast(mode,filtered.keep,questions,actual),other.forecast(mode,filtered.keep,renamed,more));
}
symmetry(old);
const without=old.map(r=>r.id==='one'?{...r,x:r.out[0],path:r.path.slice(1),out:r.out.slice(1)}:r);
const cleaned=read(seal(without));
assert.deepEqual(cleaned.affected,[]);
assert.deepEqual(cleaned.models,[{}]);
assert.deepEqual(cleaned.screen([0],cleaned.facts).keep,[0]);
assert.deepEqual(cleaned.forecast('rules',[0],questions),cleaned.forecast('union',[],questions));
assert.deepEqual(reader.forecast('rules',[],questions),reader.forecast('mask',[],questions));

// Physical calls counted outside pure tools and only on fresh record IDs.
function execute(core,w,counter,id,{n,x,path}) {
  assert(core.result(id)==null);
  const row=core.act({id,context:String(n),input:x,path:[...path]},toolsFor(w,n));
  assert.deepEqual(core.result(id),row);
  assert.equal(row.steps[0],x); assert.equal(row.path.join(''),path);
  assert.equal(row.steps.length,path.length+1); assert.equal(row.steps.at(-1),row.output);
  counter.calls+=row.steps.length-1;
  return seal(project(row));
}
const fresh=()=>createCore(base.config);
const costs={historical:facts.length,compatibility:0,newProbes:0,validation:0,stop:0};
const compatible=environments.map(w=>{
  const core=fresh(), cost={calls:0};
  for(const r of old) assert.deepEqual(execute(core,w,cost,r.id,r),r);
  assert.equal(cost.calls,facts.length); costs.compatibility+=cost.calls;
  return cost.calls;
});
const equalHistories=new Map();
function predict(mode,keep=[],extra=[]) {
  const cellsForPlan=reader.forecast(mode,keep,questions,extra).map(x=>cells.add(x));
  return plans.add({mode:mode==='rules'&&!keep.length?'fallback':mode,keep,cells:cellsForPlan});
}
function compare(acts,value) {
  const k=json(acts);
  if(equalHistories.has(k)) assert.deepEqual(equalHistories.get(k),value);
  else equalHistories.set(k,value);
}
function baseline(extra=[]) {
  return {exact:predict('exact',[],extra),mask:predict('mask',[],extra)};
}
function after(projection) {
  const extra=steps([projection]);
  const update=reader.screen(initial.keep,extra);
  const firstNew=reader.screen(ids,extra), thenOld=reader.screen(firstNew.keep,facts);
  assert.deepEqual(thenOld.keep,update.keep);
  const reduced=reader.screen(initial.keep.filter(i=>models[i].field!=='count'),extra);
  const rules=predict('rules',update.keep,extra), reordered=predict('rules',thenOld.keep,extra);
  assert.equal(rules,reordered);
  const result={update,firstNew,thenOld:thenOld.keep,reduced,
    unresolved:update.keep.length>1?'indistinguishable on observed steps':update.keep.length?'one left':'fallback to mask',
    plans:{rules,reordered,...baseline(extra),noCount:predict('rules',reduced.keep,extra)}};
  compare(projection,result); return seal(result);
}
function branch(w,pick,policy,shared) {
  const core=reopen(ready),cost={calls:0};
  const {n,x}=choice.options[pick], path=choice.tool;
  trace(core,'decision',{policy,pick,n,x,path},['options']);
  let act;
  if(shared) {
    act=seal(structuredClone(shared));
    trace(core,'shared',{source:'max/add',act},['decision']);
  } else act=execute(core,w,cost,'add',{n,x,path});
  assert.deepEqual([act.n,act.x,act.path],[n,x,path]);
  assert.equal(cost.calls,shared?0:1);
  const result=after(act);
  trace(core,'screen',result,['local','decision',shared?'shared':'add']);
  const continued=save(core), copy=reopen(continued);
  const recovered=shared?content(copy,'shared').act:project(copy.result('add'));
  assert.deepEqual(recovered,act);
  assert.deepEqual(after(recovered),content(copy,'screen'));
  assert.deepEqual(content(copy,'options'),choice);
  costs.newProbes+=cost.calls;
  return seal({policy,pick,calls:cost.calls,act,continued,plans:result.plans});
}
const runs=seal(environments.map(w=>{
  const fixed=pool.map((_,i)=>branch(w,i,'fixed'));
  const max=branch(w,choice.pick,'max');
  const passive=branch(null,choice.pick,'passive',max.act);
  assert.deepEqual(max.act,fixed[choice.pick].act);
  assert.deepEqual(max.plans,passive.plans);
  symmetry(old,[max.act]);
  return {fixed,max,passive};
}));
const frozen=seal({ready,stop,untried,runs,records:records.values,plans:plans.values,cells:cells.values});
const before=json(frozen);
const expand=id=>frozen.plans[id].cells.map(i=>frozen.cells[i]);
const union=expand(untried.union);
const scores=environments.map((w,j)=>{
  const core=fresh(),cost={calls:0};
  const truth=questions.map((q,i)=>{
    const {out}=execute(core,w,cost,`verify${i}`,q);
    const old=matches(q,out,facts);
    if(q.group==='new') assert(!old.some(Boolean));
    return {out,old};
  });
  costs.validation+=cost.calls;
  function evaluate(arms,act) {
    const extra=act?steps([act]):[];
    const actual=truth.map((t,i)=>({...t,extra:matches(questions[i],t.out,extra)}));
    const mask=expand(arms.mask);
    const scores=Object.fromEntries(Object.entries(arms).map(([name,id])=>{
      const values=score(questions,actual,expand(id),mask,union);
      if(name==='rules'&&w.condition!=='intersection') assert.equal(values.new[1],0);
      if(name==='exact'||name==='mask'||name==='rules'||name==='noCount') {
        for(const group of ['pixel','seen','replay']) assert.deepEqual(values[group].slice(1,3),[0,0]);
      }
      return [name,tables.add(values)];
    }));
    const extraHits=actual.flatMap((t,i)=>t.extra.some(Boolean)?[[i,t.extra]]:[]);
    return {scores,extraHits};
  }
  const {fixed,max,passive}=runs[j];
  const grade=a=>evaluate(a.plans,a.act);
  const fixedScores=fixed.map(grade),active=grade(max),received=grade(passive);
  assert.deepEqual(active,received); assert.deepEqual(active,fixedScores[choice.pick]);
  const uniform=Object.fromEntries(Object.keys(max.plans).map(k=>[k,tables.add(mean(fixedScores.map(f=>tables.values[f.scores[k]])))]));
  return {truth,calls:cost.calls,untried:evaluate(untried),fixed:fixedScores,max:active,passive:received,uniform};
});
assert.equal(json(frozen),before);
assert.deepEqual(readdirSync(process.cwd()),[]);
console.error(json({choice,costs}));
console.error(json(tables.values[scores[0].max.scores.rules]));
const stripe=questions.findIndex(q=>q.group==='new'&&q.n===3&&q.x===bits([3,4,5])&&q.path===choice.tool);
const stripeForecast=expand(runs[0].max.plans.rules)[stripe];
assert.equal(stripeForecast.answer,questions[stripe].x);
console.error(json({stripe,stripeForecast}));
for(const [i,s] of scores.entries()) {
  const row=id=>tables.values[id].new;
  console.error(json([environments[i],row(s.untried.scores.mask),row(s.untried.scores.rules),
    row(s.max.scores.rules),row(s.max.scores.noCount),row(s.uniform.rules),s.fixed.map(f=>row(f.scores.rules).slice(0,3))]));
}
console.log(json({source:'cross-canvas/stress/G/forward/continued',environments,compatible,costs,choice,questions,
  checks:{renamed:true,deletedDeviation:cleaned.models,fallbackEqualsMask:true,sameHistoryGroups:equalHistories.size,
    fallbackPlanIds:plans.values.flatMap((p,i)=>p.mode==='fallback'?[i]:[])},
  ...frozen,fields,tables:tables.values,scores}));
