import assert from 'node:assert/strict';
import {openSync,readSync,closeSync,readdirSync} from 'node:fs';

const root=process.cwd();
assert.deepEqual(readdirSync(root),[]);
assert.deepEqual({...process.env},Object.fromEntries(
  ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'].map(k=>[k,root])));
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'C3c');
const {restoreCore}=await import('../../framework/core.mjs');

// Stop at the archived history's closing brace, before any validation sections.
function history(){
  const fd=openSync(new URL('../derived-methods/results.json',import.meta.url),'r');
  const byte=Buffer.alloc(1), bytes=[];
  try {
    while(readSync(fd,byte)===1){
      bytes.push(byte[0]);
      if(byte[0]!==125)continue;
      const s=Buffer.from(bytes).toString();
      if(s.endsWith('\n  }')){
        const marker='"history": ';
        assert(s.includes(marker));
        return JSON.stringify(JSON.parse(s.slice(s.indexOf(marker)+marker.length)));
      }
    }
    assert.fail('missing history');
  } finally {closeSync(fd);}
}
function freeze(value){
  if(value && typeof value==='object' && !Object.isFrozen(value)){
    Object.values(value).forEach(freeze); Object.freeze(value);
  }
  return value;
}
const mapKeys=(keys,fn)=>Object.fromEntries([...keys].map(k=>[k,fn(k)]));
const seed=history(), original=restoreCore(seed);
assert.equal(original.snapshot(),seed);
const timeline=s=>JSON.parse(s).memory.timeline;
const records=timeline(seed), orders=['AB','BA'];
const segments=freeze({revisit:[0,1,2],review:[3,4,5,6,7,8],fresh:[10,11,12,13]});
const queries=freeze(Object.values(segments).flat());
const get=id=>records.find(([,r])=>r.id===id)[1];
const content=id=>JSON.parse(get(id).content);
const rule=freeze(mapKeys('AB',t=>content(t+'@1').rule));
const linear=([a,b],x)=>a*x+b;
const old=(path,x)=>[...path].reduce((v,t)=>linear(rule[t],v),x);
assert.deepEqual(rule,{A:[1,1],B:[2,0]});
assert.equal(records.length,16);
for(const t of 'AB'){
  assert.deepEqual(get(t+'@1').refs,segments.revisit.map(x=>t+x));
  for(const x of segments.revisit){
    const r=get(t+x);
    assert.deepEqual([r.kind,r.path,r.steps,r.output],['outcome',[t],[x,old(t,x)],old(t,x)]);
  }
}
for(const p of orders){
  assert.deepEqual(get(p+'@1').refs,segments.revisit.map(x=>p+'@1:'+x));
  for(const x of segments.revisit){
    const id=p+'@1:'+x;
    assert.deepEqual(get(id).refs,[...p].map(t=>t+'@1'));
    assert.deepEqual(content(id),{version:1,order:p,input:x,middle:old(p[0],x),output:old(p,x)});
  }
  for(const x of queries)assert.equal(linear(content(p+'@1').rule,x),old(p,x));
}

// Readers have no environment parameter. Each table comes from one projected six-row view.
function table(points){
  const rows=[];
  for(const [x,y,id] of points){
    let row=rows.find(r=>r.x===x);
    if(!row)rows.push(row={x,y,refs:[]});
    if(row.y!==y)row.y=null;
    row.refs.push(id);
  }
  return rows.sort((a,b)=>a.x-b.x);
}
function fit(rows){
  const [l,r]=rows.slice(-2);
  if(!r || l.y===null || r.y===null)return null;
  return {x:r.x,y:r.y,dx:r.x-l.x,dy:r.y-l.y,refs:[...new Set([...l.refs,...r.refs])]};
}
function lookup(rows,x,mode,derive){
  const hit=rows.find(r=>r.x===x);
  if(hit)return {x,y:hit.y,via:hit.y===null?'conflict':'exact',refs:hit.refs};
  if(mode==='exact'||!rows.length||x<=rows.at(-1).x)return {x,y:null,via:'missing'};
  const line=derive();
  if(!line)return {x,y:null,via:'noLine'};
  const y=line.y+(x-line.x)*line.dy/line.dx;
  return Number.isSafeInteger(y)?{x,y,via:'tail',line}:{x,y:null,via:'fraction',line};
}
function predict(tables,target,mode,cache=null){
  const fits=mapKeys(Object.keys(tables),()=>0);
  const answers=mapKeys(queries,x=>{
    const basis=[];
    let y=x;
    for(const t of tables.delta?['delta']:[...target]){
      const step=lookup(tables[t],y,mode,()=>{
        if(cache)return cache[t];
        fits[t]++;return fit(tables[t]);
      });
      basis.push({t,...step});
      y=step.y;
      if(y===null)break;
      if(t==='delta')y+=old(target,x);
    }
    const fallback=y===null && mode==='fallback';
    return {y:fallback?old(target,x):y,basis,fallback};
  });
  return {answers,fits};
}
function visible(rows,local){
  return freeze(rows.map(({input,steps,output})=>local?[...steps]:[input,output]));
}
const sourceId=x=>'s'+x;
function build(view,path,local){
  assert.equal(view.length,6);
  assert(view.every(row=>row.length===(local?3:2)));
  if(!local)return {delta:table(view.map(([x,y])=>[x,y-old(path,x),sourceId(x)]))};
  return mapKeys('AB',t=>{
    const i=path.indexOf(t);
    return table(view.map(row=>[row[i],row[i+1],sourceId(row[0])]));
  });
}
const modes=['exact','tail','fallback'];
function read(view,path,target,local){
  return mapKeys(modes,m=>predict(build(view,path,local),target,m));
}
function reuse(snapshot,path,target){
  const branch=restoreCore(snapshot);
  const six=timeline(branch.snapshot()).slice(records.length).map(([,r])=>r);
  const tables=build(visible(six,true),path,true), fits={A:0,B:0};
  for(const t of 'AB'){
    const line=fit(tables[t]); fits[t]++;
    const refs=line.refs;
    assert(refs.every(id=>six.some(r=>r.id===id)));
    branch.trace({id:'tail:'+t,content:JSON.stringify({tool:t,line}),refs,needs:[refs]});
  }
  const restored=restoreCore(branch.snapshot());
  const traces=timeline(restored.snapshot()).slice(-2).map(([,r])=>r);
  const cache=mapKeys('AB',t=>{
    const r=traces.find(r=>r.id==='tail:'+t), {tool,line}=JSON.parse(r.content);
    assert.equal(tool,t);assert.deepEqual(r.refs,line.refs);
    return line;
  });
  return {fits,traces,runs:mapKeys(modes,m=>predict(tables,target,m,cache))};
}

// Only the experiment driver constructs or executes tools.
function environment(name){
  const inc=x=>x+1, twice=x=>2*x, capped=x=>Math.min(2*x,10);
  return ({plain:{A:inc,B:twice},cap:{A:inc,B:capped},
    recover:{A:inc,B:x=>x<=9?capped(x):twice(x)},
    mirror5:{A:x=>Math.min(x+1,5),B:twice},mirror11:{A:x=>Math.min(x+1,11),B:twice}})[name];
}
function execute(name,path,xs,prefix){
  const core=restoreCore(seed), kit=environment(name), calls={A:0,B:0};
  const rows=xs.map(input=>core.act({id:prefix+input,context:'integer',path:[...path],input},kit));
  assert.equal(new Set(rows.map(r=>r.id)).size,xs.length);
  for(const r of rows){
    assert.deepEqual(r.path,[...path]);
    assert.equal(r.steps.length,r.path.length+1);
    assert.equal(r.steps.at(-1),r.output);
    for(const t of r.path)calls[t]++;
  }
  assert.deepEqual(calls,{A:xs.length,B:xs.length});
  assert(rows.every(r=>r.desired===null && r.ok===null));
  return {rows:freeze(rows),snapshot:core.snapshot(),budget:{acts:rows.length,calls}};
}
function sourceLog({rows,budget},path){
  return {path,budget,observations:rows.map(({id,input,steps,output})=>({id,steps,
    expected:old(path,input),counterexample:output!==old(path,input),
    changedTools:[...path].filter((t,i)=>old(t,steps[i])!==steps[i+1])}))};
}
function prepare(name,path){
  const target=[...path].reverse().join(''), kit=environment(name);
  for(const t of 'AB')for(const x of segments.revisit)assert.equal(kit[t](x),get(t+x).output);
  const cross=execute(name,path,segments.review,'s');
  const self=execute(name,target,segments.review,'s');
  const readers={A:read(visible(self.rows,false),target,target,false),
    B:read(visible(self.rows,true),target,target,true),
    C:read(visible(cross.rows,false),path,target,false),
    D:read(visible(cross.rows,true),path,target,true)};
  const {fits,traces,runs}=reuse(cross.snapshot,path,target);
  readers.E=runs;
  for(const m of modes)assert.deepEqual(readers.D[m].answers,runs[m].answers);
  const baseline=mapKeys(queries,x=>({y:old(target,x),middle:old(target[0],x)}));
  return freeze({name,path,target,rootChecks:6,self:sourceLog(self,target),cross:sourceLog(cross,path),
    stored:{fits,traces},baseline,readers});
}

function compare(group,truth,xs){
  const methods={old:group.baseline};
  for(const k of 'ABCDE')for(const m of modes)methods[k+'.'+m]=group.readers[k][m].answers;
  const labels=Object.keys(methods);
  const scores=mapKeys(labels,k=>{
    const r=methods[k], right=xs.filter(x=>r[x].y===truth[x]),held=xs.filter(x=>r[x].y===null);
    const wrong=xs.filter(x=>r[x].y!==null && r[x].y!==truth[x]);
    const fixed=right.filter(x=>methods.old[x].y!==truth[x]);
    const added=wrong.filter(x=>methods.old[x].y===truth[x]);
    return {right,wrong,held,coverage:xs.length-held.length,fixed,added,
      fallback:xs.filter(x=>r[x].fallback)};
  });
  const common=[];
  for(const [i,a] of labels.entries())for(const b of labels.slice(i+1)){
    const shared=xs.filter(x=>![methods[a][x].y,methods[b][x].y].includes(null));
    const correct=k=>shared.filter(x=>scores[k].right.includes(x)).length;
    common.push([a,b,shared,correct(a),correct(b)]);
  }
  return {scores,common};
}
function evaluate(g){
  const {rows,budget}=execute(g.name,g.target,queries,'t');
  const truth=Object.fromEntries(rows.map(r=>[r.input,r.output]));
  const audit=rows.map(({id,steps})=>({id,steps,local:[...g.target].map((t,i)=>{
    const seen=log=>log.observations.filter(r=>r.steps[log.path.indexOf(t)]===steps[i]).map(r=>r.id);
    return {t,input:steps[i],root:segments.revisit.includes(steps[i]),self:seen(g.self),cross:seen(g.cross)};
  })}));
  for(const r of g.self.observations)assert.deepEqual(r.steps,rows.find(v=>v.input===r.steps[0]).steps);
  return {budget,audit,bySegment:mapKeys(Object.keys(segments),s=>compare(g,truth,segments[s]))};
}
function equivalence(groups){
  const equalViews=[];
  for(const [i,a] of groups.entries())for(const b of groups.slice(i+1)){
    if(a.path!==b.path)continue;
    assert.deepEqual(a.baseline,b.baseline);
    for(const k of 'ABCDE'){
      const view=g=>(['A','B'].includes(k)?g.self:g.cross).observations.map(({steps})=>
        ['A','C'].includes(k)?[steps[0],steps[2]]:steps);
      if(JSON.stringify(view(a))!==JSON.stringify(view(b)))continue;
      assert.deepEqual(a.readers[k],b.readers[k]);
      equalViews.push([a.path,a.name,b.name,k]);
    }
  }
  for(const p of orders){
    const same=(name,k)=>equalViews.some(([path,a,b,r])=>path===p&&a==='cap'&&b===name&&r===k);
    const mirror=p==='AB'?'mirror5':'mirror11';
    assert(same(mirror,'C')&&!same(mirror,'D'));
    for(const k of 'CDE')assert(same('recover',k));
  }
  return equalViews;
}
function main(){
  const frozen=freeze(orders.flatMap(p=>['plain','cap','recover',p==='AB'?'mirror5':'mirror11'].map(n=>prepare(n,p))));
  const equalViews=equivalence(frozen);
  const groups=frozen.map(g=>({...g,test:evaluate(g)}));
  for(const g of groups){
    const scores=g.test.bySegment;
    for(const k of 'ABCDE'){
      assert.deepEqual(scores.revisit.scores[k+'.tail'].held,segments.revisit);
      assert.deepEqual(scores.revisit.scores[k+'.fallback'].right,segments.revisit);
      assert.deepEqual(scores.fresh.scores[k+'.exact'].held,segments.fresh);
    }
    if(g.name==='mirror11'){
      assert.deepEqual(scores.fresh.scores['D.tail'].held,[11,13]);
      assert.deepEqual(scores.fresh.scores['D.fallback'].wrong,[11,13]);
    }
  }
  const differences=orders.map(path=>{
    const [,cap,recover,mirror]=groups.filter(g=>g.path===path);
    function diff(other){
      return cap.test.audit.filter(({steps},i)=>steps[2]!==other.test.audit[i].steps[2]).map(r=>r.steps[0]);
    }
    const recovery=diff(recover),attribution=diff(mirror);
    assert.deepEqual(recovery,segments.fresh);
    assert(attribution.some(x=>segments.review.includes(x)));
    return {path,recovery,attribution};
  });
  assert.equal(original.snapshot(),seed);assert.equal(history(),seed);
  return {design:'GL-D02 C3c d9143e4',rule,segments,equalViews,differences,groups};
}
// One short record per line, including pairwise comparisons.
function print(value,indent=''){
  const compact=JSON.stringify(value);
  if(compact.length<=220)return compact;
  const array=Array.isArray(value), next=indent+'  ';
  const parts=Object.entries(value).map(([k,v])=>next+(array?'':JSON.stringify(k)+': ')+print(v,next));
  return (array?'[':'{')+'\n'+parts.join(',\n')+'\n'+indent+(array?']':'}');
}
console.log(print(main()));
