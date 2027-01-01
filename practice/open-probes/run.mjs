import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
const root=process.cwd(),keys=['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for(const k of keys) assert.equal(process.env[k],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'open-probes');
const {restoreCore,createCore}=await import('../../framework/core.mjs');
const {decide}=await import('./select.mjs');
const {read,steps}=await import('../local-uncertainty/reader.mjs');
const {environments,toolsFor}=await import('../local-uncertainty/worlds.mjs');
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
const load=name=>JSON.parse(readFileSync(new URL(`../${name}/results.json`,import.meta.url),'utf8'));
function source() {
  const file=load('cross-canvas');
  const s=file.reports.find(w=>w.world==='stress').arms.find(a=>a.name==='G'&&!a.reverse).continued;
  return {version:s.version,config:file.config,events:[],memory:{observations:[],timeline:s.timeline.map(i=>file.records[i])}};
}
const base=seal(source()),prefix=base.memory.timeline;
const project=({id,context,input,path,steps})=>({id,n:Number(context),x:input,path:path.join(''),out:steps.slice(1)});
const oldIds=prefix.filter(([kind])=>kind==='outcome').map(([,row])=>row.id);
const history=core=>oldIds.map(id=>project(core.result(id)));
const old=seal(history(restoreCore(json(base)))),reader=read(old);
const initial=reader.screen(reader.models.map((_,i)=>i),reader.facts);
assert.deepEqual([old.length,reader.facts.length,initial.keep.length],[138,139,6]);
const pool=seal([{n:5,x:35},{n:5,x:7},{n:5,x:33},{n:3,x:19}]);
const orders=[pool,pool.toReversed()];
const states=intern(),paths=intern(),observations=intern();
function act(core,w,id,n,x,c,cost,key) {
  assert(core.result(id)==null);
  const row=core.act({id,context:String(n),input:x,path:[c]},toolsFor(w,n));
  assert.deepEqual(core.result(id),row);
  assert.deepEqual([row.steps,row.path],[[x,row.output],[c]]);
  cost[key]++; return project(row);
}
function permutations(xs) {
  return xs.length?xs.flatMap(x=>permutations(xs.filter(y=>y!==x)).map(p=>[x,...p])):[[]];
}
const blindOrders=permutations(pool.map(p=>p.x));
assert.equal(blindOrders.length,24);
function study(w) {
  const cost={practice:0,resume:0,checkpoints:0};
  function run(order,{first=false,fixed=null,shared=null}={},snapshot=json(base),key='practice') {
    const core=restoreCore(snapshot);
    assert.equal(core.snapshot(),snapshot);
    const prior=history(core); assert.deepEqual(prior,old);
    const added=JSON.parse(snapshot).memory.timeline.slice(prefix.length).filter(([,r])=>r.id!=='restricted').map(([kind,r])=>
      kind==='outcome'?project(core.result(r.id)):JSON.parse(core.fragment(r.id).content));
    const trail=[],checkpoints=[];
    while(true) {
      const state=decide(prior,added,order,first);
      const pick=shared?shared[added.length]?.x??null:fixed?fixed[added.length]??null:state.next;
      const index=states.add(state);
      if(pick===null) {
        const end=core.snapshot();
        assert.equal(restoreCore(end).snapshot(),end);
        if(shared) assert.deepEqual(added,shared);
        const result={trail,end:index,stop:fixed?'control':state.stop,obs:observations.add(added)};
        if(key==='practice') for(const [i,s] of checkpoints.entries()) {
          const resumed=run(order,{first,fixed,shared},s,'resume');
          assert.deepEqual(resumed,{...result,trail:trail.slice(i)});
          cost.checkpoints++;
        }
        return result;
      }
      const option=state.options.find(o=>o.x===pick);
      assert(option && (fixed||option.pairs>0));
      assert(!added.some(a=>a.x===pick));
      if(key==='practice') checkpoints.push(core.snapshot());
      const id=`open${added.length}`, {n,x}=option, path=state.tool;
      let row;
      if(shared) {
        row=structuredClone(shared[added.length]);
        assert.deepEqual([row.id,row.n,row.x,row.path],[id,n,x,path]);
        core.trace({id,refs:[],content:json(row)});
        assert(core.result(id)==null);
      } else row=act(core,w,id,n,x,path,cost,key);
      added.push(row);
      const left=reader.screen(state.screen.keep,steps([row])).keep.length;
      trail.push({state:index,x,y:row.out[0],pairs:option.pairs,removed:state.screen.keep.length-left});
    }
  }
  const none=paths.add(run(pool,{fixed:[]}));
  const restricted=run([pool.at(-1)]);
  assert.deepEqual([restricted.trail,restricted.stop],[[],'same']);
  const restrictedCore=restoreCore(json(base));
  restrictedCore.trace({id:'restricted',refs:oldIds,content:json(states.values[restricted.end])});
  const paused=restoreCore(restrictedCore.snapshot());
  assert.deepEqual(JSON.parse(paused.fragment('restricted').content),states.values[restricted.end]);
  assert.deepEqual(history(paused),old);
  const blind=new Map();
  function fixedPath(xs) {
    if(!blind.has(json(xs))) blind.set(json(xs),paths.add(run(pool,{fixed:xs})));
    return blind.get(json(xs));
  }
  const arms=orders.map(order=>{
    const main=run(order),length=main.trail.length;
    const passive=run(order,{shared:observations.values[main.obs]});
    assert.deepEqual(main,passive);
    const reopened=run(order,{},paused.snapshot());
    assert.deepEqual(reopened,main);
    const firstOnly=run(order,{fixed:[main.trail[0].x]});
    assert.deepEqual(firstOnly.trail,main.trail.slice(0,1));
    return {max:paths.add(main),passive:paths.add(passive),reopened:paths.add(reopened),
      firstOnly:paths.add(firstOnly),ordered:paths.add(run(order,{first:true})),
      fixed:fixedPath(order.slice(0,length).map(p=>p.x)),uniform:blindOrders.map(xs=>fixedPath(xs.slice(0,length)))};
  });
  return {none,restricted:paths.add(restricted),arms,cost};
}
const runs=seal(environments.map(study));
const frozen=seal({runs,observations:observations.values,states:states.values,paths:paths.values});
const before=json(frozen);

// No D2c questions, evaluation paths or answers are loaded during practice.
const {matches}=await import('../local-uncertainty/score.mjs');
const {questions}=load('local-uncertainty');
const groups=['new','pixel','seen','replay'];
assert.deepEqual(groups.map(g=>questions.filter(q=>q.group===g).length),[72,136,3,1]);
const plans=observations.values.map(rows=>{
  const extra=steps(rows),keep=reader.screen(initial.keep,extra).keep;
  const forecasts=reader.forecast('rules',keep,questions,extra);
  if(!keep.length) assert.deepEqual(forecasts,reader.forecast('mask',[],questions,extra));
  return seal({keep,forecasts,extra});
});
const tables=intern();
const scores=environments.map((w,j)=>{
  const core=createCore(base.config),cost={validation:0,audit:0};
  // Exhaustive audit is not a continuation of the stopped branch.
  const auditCore=restoreCore(json(base));
  const auditRows=pool.map(({n,x},i)=>act(auditCore,w,`audit${i}`,n,x,reader.affected[0],cost,'audit'));
  const extra=steps(auditRows), screen=reader.screen(initial.keep,extra);
  const forecasts=reader.forecast('rules',screen.keep,questions,extra);
  if(!screen.keep.length) assert.deepEqual(forecasts,reader.forecast('mask',[],questions,extra));
  const truth=questions.map(({n,x,path},i)=>[...path].map((c,k)=>
    x=act(core,w,`v${i}_${k}`,n,x,c,cost,'validation').out[0]));
  function grade({keep,forecasts,extra}) {
    const counts=Object.fromEntries(groups.map(g=>[g,[0,0,0]]));
    const overlap=[],wrong=[],split=[];
    for(const [i,q] of questions.entries()) {
      const {answer,middle}=forecasts[i],out=truth[i];
      const col=answer===null?2:answer===out.at(-1)?0:1;
      counts[q.group][col]++;
      if(col===1) wrong.push([i,answer,out.at(-1)]);
      if(middle) split.push(i);
      const hits=matches(q,out,extra);
      if(hits.some(Boolean)) overlap.push([i,hits,col]);
    }
    assert.deepEqual(groups.slice(1).map(g=>counts[g]),[[136,0,0],[3,0,0],[1,0,0]]);
    const field={three:'count',narrow:'width',twoRows:'rows'}[w.condition];
    const trueId=reader.models.findIndex(m=>m.field===field&&m.dx===w.dx);
    const excluded=trueId<0?null:!keep.includes(trueId);
    if(field) assert(!excluded && !wrong.length);
    return tables.add({counts,excluded,wrong,overlap,split,fallback:!keep.length});
  }
  const run=runs[j],byPath={};
  function table(id) {
    const path=paths.values[id],plan=plans[path.obs];
    assert.deepEqual(plan.keep,states.values[path.end].screen.keep);
    return tables.values[byPath[id]??=grade(plan)];
  }
  table(run.none); table(run.restricted);
  const changes=run.arms.map(({firstOnly,max})=>{
    const cells=id=>plans[paths.values[id].obs].forecasts;
    const path=paths.values[max];
    const sequence=[run.none,firstOnly,...(path.trail.length>1?[max]:[])];
    return sequence.slice(1).map((id,k)=>{
      const prior=cells(sequence[k]),now=cells(id);
      const matrix=Array.from({length:3},()=>[0,0,0]);
      for(const [i,q] of questions.entries()) if(q.group==='new') {
        const col=({answer})=>answer===null?2:answer===truth[i].at(-1)?0:1;
        matrix[col(prior[i])][col(now[i])]++;
      }
      assert.equal(matrix[0][1]+matrix[0][2],0);
      return matrix;
    });
  });
  const uniform=run.arms.map(({uniform,...arms})=>{
    Object.values(arms).forEach(table);
    const rows=uniform.map(table);
    const sum=f=>rows.reduce((s,t)=>s+Number(f(t)),0);
    return {newSum:[0,1,2].map(i=>sum(t=>t.counts.new[i])),fallback:sum(t=>t.fallback),
      falseAgreement:sum(t=>t.wrong.length>0),denominator:rows.length};
  });
  const audit={auditRows,screen,table:grade({keep:screen.keep,forecasts,extra})};
  return {...cost,byPath,uniform,changes,audit,truth};
});
const reference=load('local-uncertainty').scores;
scores.forEach((s,i)=>assert.deepEqual(s.truth,reference[i].truth.map(t=>t.out)));
assert.equal(before,json(frozen));
assert.deepEqual(readdirSync(process.cwd()),[]);
console.log(json({source:'cross-canvas/stress/G/forward/continued',models:reader.models,initial,pool,environments,
  ...frozen,blindOrders,questionSource:'local-uncertainty/questions',tables:tables.values,
  scores:scores.map(({truth,...report})=>report)}));
