import fs from 'node:fs';
import assert from 'node:assert/strict';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),['DSH_HOME','HOME','TEMP','TMP','TMPDIR','USERPROFILE']);
for(const value of Object.values(process.env))assert.equal(value,root);
isolate(root,'bridge');
const {restoreCore}=await import('../../framework/core.mjs');
const saved=JSON.stringify(JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url),'utf8')).initial);
const rgb=(f)=>[16,8,0].reduce((n,s)=>{
  const v=f(x=>(x>>s)&255);assert.ok(v>=0&&v<=255);return 256*n+v;
},0);
const blue=0x284dd2,white=0xfff9e9;
const mix=ink=>x=>rgb(ch=>Math.round((ch(x)+ch(ink))/2));
const tools={a:mix(blue),b:mix(white)};

// Only the final visible output seeds the search. IDs identify steps, never priorities.
function trace(c,deep){
  const [last,...past]=c.associate({ok:null});
  const edges=new Map();
  for(const r of past)if(r.context===last.context)r.path.forEach((_,i)=>{
    const start=r.steps[i];
    if(!edges.has(start))edges.set(start,[]);
    edges.get(start).push([r.id+':'+i,r.steps[i+1]]);
  });
  const frontier=new Set([last.output]),hits=new Set();
  for(const x of frontier)for(const [origin,y] of edges.get(x)??[]){
    hits.add(origin);
    if(deep)frontier.add(y);
  }
  return hits;
}
const x=0x908090;
const inverse=y=>rgb(ch=>2*ch(y)-ch(blue));
const alt={a:x-1,b:x+1};
for(const s of ['a','b'])assert.equal(tools[s](alt[s]),tools[s](x));
const project=hits=>['p:1','q:1'].filter(id=>hits.has(id)).map(id=>id[0]).join('')||'-';
function inspect(c){
  const before=c.snapshot(),direct=trace(c,false),deep=trace(c,true);
  assert.equal(c.snapshot(),before);
  return [project(direct),project(deep),deep.size];
}
for(const action of ['a','b'])for(const gap of [1,32]){
  const c=restoreCore(saved);
  const put=(agent,id,path,input)=>agent.act({id,context:'palette',input,path:[...path]},tools);
  put(c,'p','ab',x);put(c,'q','ba',x);
  put(c,'left','a',alt.a);put(c,'right','b',alt.b);
  put(c,'stop',action,x);
  const mark=inspect(c)[0];
  assert.equal(mark,action==='a'?'p':'q');
  for(let i=0;i<gap;i++)put(c,'break'+i,'a',i);
  const interrupted=inspect(c);
  assert.deepEqual(interrupted,['-','-',0]);
  const fork=c.snapshot();
  for(const [label,input,path,direct,deep] of [
    ['direct',x,action,mark,mark],['left',inverse(alt.a),'a','-','p'],
    ['right',inverse(alt.b),'a','-','q'],['shared',inverse(x),'a','-','pq'],
    ['unlinked',0x101010,'a','-','-']
  ]){
    const d=restoreCore(fork);put(d,'return',path,input);
    const result=inspect(d);
    assert.deepEqual(result.slice(0,2),[direct,deep]);
    console.log(JSON.stringify({mark,gap,label,direct:result[0],deep:result[1],steps:result[2]}));
  }
}
for(const s of ['a','b']){
  const d=restoreCore(saved);
  const put=(id,path,input)=>d.act({id,context:'palette',input,path:[...path]},tools);
  put('p','ab',x);put('q','ba',x);
  put('stop',s,x);put('break','a',0);put('return','a',inverse(alt[s]));
  assert.deepEqual(inspect(d),['-','-',0]);
  console.log('without bridge',s,'no match');
}
// Count independent recorded starts, not repeated reads. No marker or episode name is used to rank.
for(const s of ['a','b'])for(const extra of [0,1,2]){
  const d=restoreCore(saved),other=s==='a'?'b':'a';
  const put=(id,path,input)=>d.act({id,context:'palette',input,path:[...path]},tools);
  put('p','ab',x);put('q','ba',x);
  for(let i=0;i<extra;i++)put('prior'+i,other,x);
  put('stop',s,x);put('break','a',0);put('return','a',inverse(x));
  const before=d.snapshot();
  const [cue,...past]=d.associate({ok:null});
  const starts=past.filter(r=>r.context===cue.context&&r.input===cue.output);
  const counts=['a','b'].map(k=>starts.filter(r=>r.path[0]===k).length);
  const pick=counts[0]===counts[1]?'-':counts[0]>counts[1]?'a':'b';
  assert.equal(pick,[s,'-',other][extra]);
  assert.equal(inspect(d)[1],'pq');
  assert.equal(d.snapshot(),before);
  console.log(JSON.stringify({s,extra,counts,pick}));
}
const loop=restoreCore(saved);
for(const id of ['old','now'])loop.act({id,context:'palette',input:blue,path:['a']},tools);
assert.deepEqual([...trace(loop,true)],['old:0']);
console.log('cycle: one old step, no replay');
