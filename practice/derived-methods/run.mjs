import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'])assert.equal(process.env[k],root);
isolate(root,'derived-methods');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const branches=['A','B'], orders=['AB','BA'], old=[0,1,2], fresh=[3,4,5,6,7,8];
const methods=['recall','refit','direct','derived'];
const obj=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
const ids=t=>old.map(x=>t+x), version=t=>t+'@1', point=(o,x)=>o+'@1:'+x;
const roots=branches.flatMap(ids), equal=assert.deepEqual, bytes=Buffer.byteLength;
function freeze(x){
  if(x && typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}
  return x;
}
function restore(s){const c=restoreCore(s);assert.equal(c.snapshot(),s);return c;}
const meter=()=>({fits:0,pairs:0,checks:0,add:0,subtract:0,multiply:0,divide:0,reads:0,assess:0,writes:0,expandedNodes:0});
function evaluate([a,b],x,m){m.multiply++;m.add++;return a*x+b;}
function fit(rows,m){
  m.fits++;
  const candidates=new Map(), rejected=[];
  for(const [i,[x,y]] of rows.entries())for(const [u,v] of rows.slice(i+1)){
    if(x===u)continue;
    m.pairs++;m.subtract+=2;m.divide++;
    const a=(v-y)/(u-x);
    if(!Number.isSafeInteger(a)){rejected.push([[x,y],[u,v]]);continue;}
    m.multiply++;m.subtract++;
    const rule=[a,y-a*x];candidates.set(JSON.stringify(rule),rule);
  }
  const tested=[...candidates.values()].map(rule=>({rule,miss:rows.filter(([x,y])=>{
    m.checks++;return evaluate(rule,x,m)!==y;
  })}));
  const live=tested.filter(r=>!r.miss.length);
  return {rule:live.length===1?live[0].rule:null,tested,rejected};
}
function fromRoots(c,t,m){
  return fit(ids(t).map(id=>{m.reads++;const r=c.result(id);equal(r.path,[t]);return [r.input,r.output];}),m);
}
function read(c,id,m){m.reads++;return JSON.parse(c.fragment(id).content);}
function open(c,id,m){m.assess++;return c.assess(id).status==='available';}
function note(c,id,data,refs,m){
  m.writes++;return c.trace({id,content:JSON.stringify({version:1,...data}),refs,needs:[refs]});
}
function steps(order,input,rules,m){
  const middle=evaluate(rules[0],input,m), output=evaluate(rules[1],middle,m);
  return {order,input,middle,output};
}
function use(c,method,order,x,m){
  const refs=[...order].map(version);
  if(method==='recall'){
    if(!old.includes(x))return null;
    const id=point(order,x);if(!open(c,id,m))return null;
    const {middle,output}=read(c,id,m);return {middle,output,basis:[id]};
  }
  if(method==='derived'){
    const id=version(order);if(!open(c,id,m))return null;
    const {rule}=read(c,id,m);return rule?{output:evaluate(rule,x,m),basis:[id]}:null;
  }
  if(!refs.every(id=>open(c,id,m)))return null;
  const refit=method==='refit';
  const rules=refit?[...order].map(t=>fromRoots(c,t,m).rule):refs.map(id=>read(c,id,m).rule);
  if(rules.includes(null))return null;
  const {middle,output}=steps(order,x,rules,m);
  return {middle,output,basis:refit?[...order].flatMap(ids):refs};
}
function build(seed){
  const cost={},storage={roots:bytes(seed)};
  let c=restore(seed);
  function stage(name,run){
    run(cost[name]=meter());const s=c.snapshot();storage[name]=bytes(s);c=restore(s);
  }
  stage('direct',m=>{for(const t of branches)note(c,version(t),{branch:t,...fromRoots(c,t,m)},ids(t),m);});
  stage('recall',m=>{for(const o of orders)for(const x of old){
    const q=use(c,'direct',o,x,m);assert.ok(q,'ambiguous premise: cannot construct protocol');
    note(c,point(o,x),{order:o,input:x,middle:q.middle,output:q.output},q.basis,m);
  }});
  stage('derived',m=>{for(const o of orders){
    const refs=old.map(x=>point(o,x));
    const rows=refs.map(id=>{const {input,output}=read(c,id,m);return [input,output];});
    note(c,version(o),{order:o,...fit(rows,m)},refs,m);
  }});
  return {snapshot:c.snapshot(),cost,storage};
}
function closure(c,id,m){
  const found=[];
  for(const n of c.connections(id)){
    m.expandedNodes++;m.reads++;
    if(n.kind==='outcome'){
      const r=c.result(n.id);assert.equal(r.id,n.id);found.push(n.id);
    }else{
      const f=c.fragment(n.id);equal(f.needs,[n.refs]);
    }
  }
  found.sort();equal(found,branches.map(version).includes(id)?ids(id[0]):roots);return found;
}
function predict(snapshot){
  const c=restore(snapshot),cost={},expansion={},results=[];
  for(const [group,xs] of Object.entries({old,fresh})){
    cost[group]=obj(methods,meter);expansion[group]=obj(methods,meter);
    for(const x of xs)for(const o of orders){
      const predictions=obj(methods,k=>use(c,k,o,x,cost[group][k]));
      const direct=predictions.direct;
      equal(direct.output,predictions.derived.output);equal(direct.output,predictions.refit.output);
      equal(direct.middle,predictions.refit.middle);
      if(group==='old'){equal(direct.output,predictions.recall.output);equal(direct.middle,predictions.recall.middle);}
      else equal(predictions.recall,null);
      for(const [k,p] of Object.entries(predictions))if(p){
        const m=expansion[group][k];
        if(k==='refit'){
          equal([...p.basis].sort(),roots);for(const id of p.basis){m.reads++;m.expandedNodes++;assert.ok(c.result(id));}
        }else if(k==='direct')equal(p.basis.flatMap(id=>closure(c,id,m)).sort(),roots);
        else closure(c,p.basis[0],m);
        if(k==='derived'){
          m.reads++;
          const refs=c.fragment(p.basis[0]).refs;
          equal(refs,old.map(i=>point(o,i)));
          const paths=refs.map(id=>{m.reads++;return c.fragment(id).refs;});
          for(const path of paths)equal(path,paths[0]);
          const expanded=steps(o,x,paths[0].map(id=>read(c,id,m).rule),m);
          equal([expanded.middle,expanded.output],[direct.middle,p.output]);
        }
      }
      results.push({group,x,o,predictions});
    }
  }
  equal(c.snapshot(),snapshot);return freeze({cost,expansion,results});
}
function audit(seed,snapshot){
  const c=restore(snapshot),checks={},cost=meter(),repeat=meter(),source=point(orders[0],old[0]);
  for(const f of c.traces())checks[f.id]=closure(c,f.id,cost);
  for(const kind of ['quote','redo'])for(let i=0;i<10;i++){
    const id=kind+i,prior=read(c,source,repeat);
    if(kind==='quote')note(c,id,{...prior,kind},[source],repeat);
    else{
      const {order,input}=prior,q=use(c,'direct',order,input,repeat);
      equal([q.middle,q.output],[prior.middle,prior.output]);
      note(c,id,{kind,order,input,middle:q.middle,output:q.output},q.basis,repeat);
    }
    checks[id]=closure(c,id,cost);
  }
  const repeated=c.snapshot(),copy=restore(repeated);
  for(const [id,set] of Object.entries(checks))equal(closure(copy,id,meter()),set);
  equal([...copy.associate()].map(r=>r.id).sort(),roots);
  const rebuilt=build(seed);equal(rebuilt.snapshot,snapshot);
  const holds=obj(branches,t=>{
    let branch=restore(repeated);
    function probe(){
      const m=meter(),s=branch.snapshot();branch=restore(s);
      equal(branch.traces().slice(0,copy.traces().length),copy.traces());
      for(const id of roots)equal(branch.result(id),copy.result(id));
      const singles=obj(branches,b=>open(branch,version(b),m)?evaluate(read(branch,version(b),m).rule,1,m):null);
      const pairs=obj(orders,o=>obj(methods,k=>use(branch,k,o,1,m)?.output??null));
      const unresolved=copy.traces().filter(f=>!open(branch,f.id,m)).map(f=>f.id);
      equal(branch.snapshot(),s);return {singles,pairs,unresolved,cost:m,bytes:bytes(s)};
    }
    const before=probe(),other=branches.find(b=>b!==t),target=version(t);
    const hold=branch.trace({id:'h',content:'hold',refs:[target],hold:target});
    const during=probe();equal(during.singles[t],null);equal(during.singles[other],before.singles[other]);
    assert.notEqual(during.singles[other],null);
    for(const o of orders)for(const k of methods){equal(during.pairs[o][k],null);assert.notEqual(before.pairs[o][k],null);}
    equal(during.unresolved,copy.traces().map(f=>f.id).filter(id=>id!==version(other)));
    const release=branch.trace({id:'r',content:'release',refs:['h'],release:'h'});
    const after=probe();equal(after.pairs,before.pairs);equal(after.singles,before.singles);equal(after.unresolved,[]);
    return {before,hold,during,release,after};
  });
  return {checks,cost,repeat,extraTraces:copy.traces().slice(restore(snapshot).traces().length),bytes:bytes(repeated),holds,rebuild:rebuilt.cost};
}
function grade(predictions,actual){
  return obj(orders,o=>obj(['old','fresh'],group=>obj(methods,k=>{
    let correct=0,wrong=0,wait=0;const failures=[];
    for(const [i,q] of predictions.entries())if(q.o===o&&q.group===group){
      const p=q.predictions[k],r=actual[i];
      if(!p){wait++;continue;}
      if(p.output===r.output)correct++;else wrong++;
      const first=p.middle!==undefined&&p.middle!==r.steps[1]?1:p.output!==r.output?(p.middle===undefined?'formula':2):null;
      if(first!==null)failures.push({x:q.x,id:r.id,first,expected:p,actual:r.steps.slice(1)});
    }
    return {correct,wrong,wait,failures};
  })));
}
// Environment capabilities stay inside the driver. Readers receive serialized histories only.
function run(shift){
  const worlds=['ordinary','capped'];
  function kit(w){return {A:x=>x+shift,B:w==='ordinary'?x=>2*x:x=>Math.min(2*x,10)};}
  const seeds=obj(worlds,w=>{
    const c=createCore({id:'C3b',skills:branches,maxDepth:2});
    for(const t of branches)for(const input of old)c.act({id:t+input,context:'integer',input,path:[t]},kit(w));
    return c.snapshot();
  });
  const seed=seeds.ordinary;equal(seed,seeds.capped);
  const main=build(seed),plan=predict(main.snapshot);
  if(shift!==1)return plan.results;
  const twin=build(seed);equal(twin.snapshot,main.snapshot);equal(predict(twin.snapshot),plan);
  const provenance=audit(seed,main.snapshot);
  const report=obj(worlds,w=>{
    const actual=plan.results.map(({x,o})=>{
      const c=restore(main.snapshot),path=[...o];
      const r=c.act({id:`${w}:${o}:${x}`,context:'integer',input:x,path},kit(w));
      equal(r.path,path);equal(r.steps.length,3);equal(r.steps.at(-1),r.output);
      equal(restore(c.snapshot()).result(r.id),r);return r;
    });
    return {actual,calls:actual.reduce((n,r)=>n+r.path.length,0),scores:grade(plan.results,actual)};
  });
  for(const [o,x,step] of [['AB',5,2],['BA',6,1]]){
    const f=report.capped.scores[o].fresh.direct.failures[0];equal([f.x,f.first],[x,step]);
  }
  const history=JSON.parse(main.snapshot);
  return {protocol:'GL-D02 C3b @6b0fa07',history,identicalOldSnapshots:seeds.ordinary===seeds.capped,
    trainingCallsPerCopy:[...restore(seed).associate()].reduce((n,r)=>n+r.path.length,0),
    storage:main.storage,build:main.cost,plan,provenance,report};
}
for(const {x,o,predictions} of run(2))for(const [k,p] of Object.entries(predictions)){
  if(k==='recall'&&!old.includes(x))equal(p,null);else equal(p.output,2*x+(o==='AB'?4:2));
}
for(const rows of [[[0,0],[1,1],[2,5]],[[0,0],[2,1]],[[1,1]]])equal(fit(rows,meter()).rule,null);
console.log(JSON.stringify(run(1),null,2));
