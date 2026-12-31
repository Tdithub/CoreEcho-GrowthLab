import assert from 'node:assert/strict';
import {openSync,readSync,closeSync,readdirSync} from 'node:fs';

const cwd=process.cwd(), eq=assert.deepEqual;
eq(readdirSync(cwd),[]);
eq({...process.env},Object.fromEntries(['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'].map(k=>[k,cwd])));
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(cwd,'D1');
const {restoreCore}=await import('../../framework/core.mjs');
const {freeze,keyed,meter,apply,tail,pooled,relearn,expect,choose,predict}=await import('./reader.mjs');

// Read only the prefix ending with the history object, not C3b's validation rows.
function history(){
  const fd=openSync(new URL('../derived-methods/results.json',import.meta.url),'r');
  const b=Buffer.alloc(1), bytes=[];
  try {
    while(readSync(fd,b)===1){
      bytes.push(b[0]);
      if(b[0]===125 && bytes.slice(-4).join() === '10,32,32,125'){
        const prefix=JSON.parse(Buffer.from(bytes).toString()+'}');
        eq(Object.keys(prefix),['protocol','history']);
        return JSON.stringify(prefix.history);
      }
    }
    assert.fail('history not found');
  } finally {closeSync(fd);}
}
function restore(s){const c=restoreCore(s);eq(c.snapshot(),s);return c;}
function note(c,id,value,refs){
  c.trace({id,content:JSON.stringify(value),refs,needs:[refs]});
  eq(read(c,id,refs),value);
}
function read(c,id,refs){
  const row=c.fragment(id);
  eq(c.assess(id).status,'available');eq(row.needs,[row.refs]);
  if(refs)eq(row.refs,refs);
  return JSON.parse(row.content);
}
const seed=history(), old=[0,1,2], source=[3,4,5,6,7,8], fresh=[18,19,20,21], orders=['AB','BA'];
function original(c,t){
  const id=t+'@1', refs=old.map(x=>t+x), {rule}=read(c,id,refs);
  const line=[...rule,1];
  const points=refs.map((ref,x)=>{
    const r=c.result(ref),y=apply(line,x);
    eq([r.kind,r.id,r.path,r.input,r.steps,r.output],['outcome',ref,[t],x,[x,y],y]);
    return {x,y,id:ref};
  });
  return {id,line,points};
}
function verify(){
  const c=restore(seed), A=original(c,'A'),B=original(c,'B');
  eq([A.line,B.line],[[1,1,1],[2,0,1]]);
  const composed=keyed(orders,path=>{
    const refs=old.map(x=>path+'@1:'+x), {rule}=read(c,path+'@1',refs);
    for(const x of old){
      const [,middle,output]=predict(A,B,path,x).steps;
      eq(read(c,refs[x],[...path].map(t=>t+'@1')),{version:1,order:path,input:x,middle,output});
      eq(apply([...rule,1],x),output);
    }
    return {rule,refs};
  });
  eq(c.snapshot(),seed);eq(JSON.parse(seed).memory.timeline.length,16);
  return freeze({A,B,composed});
}
const verified=verify();
function local(c,path){
  const i=path.indexOf('B');
  const points=source.map(x=>{
    const r=c.result('s'+x);eq(r.path,[...path]);eq(r.input,x);
    return {x:r.steps[i],y:r.steps[i+1],id:r.id};
  }).sort((p,q)=>p.x-q.x);
  eq(new Set(points.map(p=>p.x)).size,6);
  return freeze(points);
}
function readX(c,path){
  const points=local(c,path).slice(-2);
  const X=read(c,'X',points.map(p=>p.id));
  eq(X.points,points);eq(X.above,points.at(-1).x);
  for(const p of points)eq(apply(X.line,p.x),p.y);
  return {id:'X',...X};
}
const candidates=(c,path)=>freeze({O:original(c,'B'),X:readX(c,path)});
function invoke(c,path,k){
  const rule=k==='O'?original(c,'B'):readX(c,path);
  return {rule,at17:apply(rule.line,17)};
}
function stop(snapshot,path){
  const start=structuredClone(total);
  const c=restore(snapshot), before=keyed('OX',k=>invoke(c,path,k));
  const saved=c.snapshot();eq(saved,snapshot);
  for(const k of 'OX'){
    const copy=restore(saved);eq(invoke(copy,path,k),before[k]);eq(copy.snapshot(),snapshot);
  }
  eq(total,start);
  return before;
}

// Pure functions. The only execution gateway bills returned transitions, not function side effects.
const inc=x=>x+1, twice=x=>2*x, cap=x=>Math.min(2*x,10);
const worlds={plain:twice,capped:cap,from10:x=>x>=10?twice(x):cap(x),from18:x=>x>=18?twice(x):cap(x)};
const budget=()=>({acts:0,A:0,B:0});
const total=budget();
function act(c,kit,id,path,input,bill){
  const r=c.act({id,context:'integer',path:[...path],input},kit);
  eq(r.path,[...path]);eq(r.steps.length,path.length+1);eq(r.steps[0],input);
  eq([r.output,r.desired,r.ok],[r.steps.at(-1),null,null]);eq(c.result(id),r);
  for(const counter of [bill,total]){
    counter.acts++;
    for(let i=1;i<r.steps.length;i++)counter[r.path[i-1]]++;
  }
  return {id,steps:r.steps};
}
function probe(snapshot,path,x,kit,bill,before){
  const c=restore(snapshot), pair=candidates(c,path);
  const prior=expect(pair,x);
  note(c,'prior',prior,[pair.O.id,pair.X.id]);
  const {id,steps}=act(c,kit,'p'+x,'B',x,bill);
  const point=freeze({id,x,y:steps[1]});
  const checks=meter(), decision=freeze(choose(pair,prior,point.y,checks));
  note(c,'decision',decision,['prior',id]);
  const start=structuredClone(total), saved=c.snapshot(), restored=restore(saved);
  eq(read(restored,'decision',['prior',id]),decision);eq(read(restored,'prior'),prior);
  eq(restored.result(id).steps,steps);
  const unused=[...'OX'].filter(k=>decision.use!==k);
  const replay=keyed(unused,k=>invoke(restored,path,k));
  for(const k of unused)eq(replay[k],before[k]);
  eq(restored.snapshot(),saved);eq(total,start);
  return freeze({prior,point,decision,checks,replay});
}
function questions(path){
  const reverse=[...path].reverse().join('');
  return {fresh:keyed(['A','B',reverse],()=>fresh),old:keyed(['A','B',...orders],()=>old)};
}
function mapQuestions(q,f){
  return keyed(Object.keys(q),g=>keyed(Object.keys(q[g]),p=>q[g][p].map(x=>f(p,x))));
}
function prepare(path,kit){
  const c=restore(seed), bills={source:budget(),probe17:budget(),probe4:budget()};
  const rows=source.map(x=>act(c,kit,'s'+x,path,x,bills.source));
  const six=local(c,path), build=meter(), X=tail(six,build);
  note(c,'X',X,X.points.map(p=>p.id));
  const snapshot=c.snapshot(), before=stop(snapshot,path);
  eq(c.snapshot(),snapshot);
  const main=probe(snapshot,path,17,kit,bills.probe17,before);
  const weak=probe(snapshot,path,4,kit,bills.probe4,before);
  eq(c.snapshot(),snapshot);
  const pair=candidates(restore(snapshot),path), A=original(c,'A');
  assert([10,34].includes(main.point.y));
  const reading=main.point.y===10?34:10, checks=meter();
  const swapped=freeze({reading,checks,decision:choose(pair,main.prior,reading,checks)});
  const methods={};
  function add(id,rule,cost=meter(),extra=null,usesOldB=false){
    methods[id]=freeze({rule:{...rule,id},cost,extra,usesOldB});
  }
  add('O',pair.O,meter(),null,true);add('X',pair.X,build);
  for(const [label,p,extra] of [['select',main,17],['weak',weak,4],['swapped',swapped,17]]){
    const selected=pair[p.decision.use];
    const base={line:selected?.line??null,chosen:p.decision.use};
    const cost={...p.checks,fits:build.fits};
    add(label,{...base,max:X.above,guard:pair.O},cost,extra,true);
    add(label+'Global',base,cost,extra,true);
  }
  const rotated=six.map((p,i)=>{
    const q=six[(i+1)%six.length];return {x:p.x,y:q.y,inputRef:p.id,outputRef:q.id};
  });
  const shift=meter(), merge=meter();
  add('rotatedX',tail(rotated,shift),shift);
  add('pooled',pooled([...pair.O.points,...six],merge),merge,null,true);
  for(const mode of ['tail','origin','copy']){
    const cost=meter();add(mode,relearn(six,main.point,cost,mode),cost,17);
  }
  const answers=keyed(Object.keys(methods),id=>mapQuestions(questions(path),(p,x)=>predict(A,methods[id].rule,p,x)));
  const traces=keyed(['X'],id=>c.fragment(id));
  return freeze({rows,six,bills,traces,before,main,weak,swapped,methods,answers});
}

// First freeze every prediction across both directions and all worlds. Only then collect test observations.
const plans=freeze(keyed(orders,path=>keyed(Object.keys(worlds),name=>prepare(path,{A:inc,B:worlds[name]}))));
for(const path of orders){
  const {plain,capped,from10,from18}=plans[path];
  eq(capped,from18);eq(capped.before,from10.before);eq(capped.main.prior,from10.main.prior);
  eq(capped.weak,from10.weak);eq(plain.main.decision.why,'same');
  for(const p of [capped,from10,from18]){
    eq(p.weak.decision.use,null);assert.notEqual(p.swapped.decision.use,p.main.decision.use);
  }
}
function score(pred,baseline,actual,path){
  const n=actual.length;
  let correct=0,wrong=0,deferred=0,corrected=0,newErrors=0,lostCoverage=0;
  const cases=actual.map(({steps},i)=>{
    const guess=pred[i].steps, y=guess.at(-1), truth=steps.at(-1), was=baseline[i].steps.at(-1);
    if(y===null)deferred++;else if(y===truth)correct++;else wrong++;
    if(was!==truth && y===truth)corrected++;
    if(was===truth && y!==null && y!==truth)newErrors++;
    if(was!==null && y===null)lostCoverage++;
    const j=guess.findIndex((v,k)=>v!==steps[k]);
    return {steps:guess,via:pred[i].via,first:j<0?null:{tool:path[j-1],input:steps[j-1],predicted:guess[j],actual:steps[j]}};
  });
  return {correct,wrong,deferred,covered:n-deferred,n,corrected,newErrors,lostCoverage,cases};
}
function test(path,name){
  const {answers,...plan}=plans[path][name], c=restore(seed), bill=budget(),kit={A:inc,B:worlds[name]};
  const actual=mapQuestions(questions(path),(p,x)=>act(c,kit,'test:'+p+x,p,x,bill));
  const scores=keyed(Object.keys(answers),id=>keyed(['fresh','old'],group=>keyed(Object.keys(actual[group]),p=>
    score(answers[id][group][p],answers.O[group][p],actual[group][p],p))));
  eq(bill,{acts:24,A:17,B:17});
  for(const block of Object.values(scores.select.old))eq(block.correct,block.n);
  for(const p of ['B','AB','BA']){
    eq(scores.selectGlobal.old[p].newErrors,plan.main.decision.use==='X'?3:0);
    for(const k of ['tail','origin','X','rotatedX'])eq(scores[k].old[p].lostCoverage,3);
  }
  for(const [p,block] of Object.entries(scores.select.fresh)){
    if(name==='from18' && p!=='A')eq(block.wrong,block.n);else eq(block.correct,block.n);
  }
  return {...plan,testBill:bill,actual,scores};
}
const results=keyed(orders,path=>keyed(Object.keys(worlds),name=>test(path,name)));
eq(total,{acts:256,A:184,B:200});
const archive={protocol:'GL-D02 D1 @5deca8e',verified,total,results};
// One score block per line; keep the shared evidence together above each method table.
function render(obj,indent=''){
  if(!obj || typeof obj!=='object' || Array.isArray(obj) || obj.cases || indent.length>=12)return JSON.stringify(obj);
  const next=indent+'  ';
  return '{\n'+Object.entries(obj).map(([k,v])=>next+JSON.stringify(k)+': '+render(v,next)).join(',\n')+'\n'+indent+'}';
}
const text=render(archive);
eq(JSON.parse(text),JSON.parse(JSON.stringify(archive)));
console.log(text);
