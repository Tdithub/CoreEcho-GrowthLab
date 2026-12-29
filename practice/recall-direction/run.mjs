import fs from 'node:fs';
import assert from 'node:assert/strict';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),['DSH_HOME','HOME','TEMP','TMP','TMPDIR','USERPROFILE']);
for(const value of Object.values(process.env))assert.equal(value,root);
isolate(root,'direction');
const {restoreCore}=await import('../../framework/core.mjs');
const histories=JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url),'utf8'));
const load=name=>restoreCore(JSON.stringify(histories[name]));
const mix=ink=>x=>[16,8,0].reduce((n,s)=>n+Math.round((((x>>s)&255)+((ink>>s)&255))/2)*2**s,0);
const tools={a:mix(0x284dd2),b:mix(0xfff9e9)};

// No task, test result, tool, or desired color is passed to the reader.
function read(c,mode){
  if(mode==='idle')return [];
  const [last]=c.associate({ok:null});
  const found=[];
  for(const r of c.associate({ok:null})){
    if(r.id===last.id)continue;
    if(mode==='recent')return [r.path.at(-1)];
    if(mode!=='any'&&r.context!==last.context)continue;
    for(let i=0;i<r.path.length;i++){
      if(mode==='whole'&&i>0)break;
      if(r.steps[i]===last.output)found.push(r.path[i]);
    }
  }
  return [...new Set(found)].sort();
}
function compare(c){
  const saved=c.snapshot();
  const result=Object.fromEntries(['idle','recent','whole','any','local'].map(m=>[m,read(c,m).join('')||'-']));
  assert.equal(c.snapshot(),saved);
  return result;
}
for(const name of ['initial','continued']){
  const c=load(name);
  assert.equal(compare(c).local,'-');
  console.log(name,JSON.stringify(compare(c)));
}
const input=0x306050;
function build(paths,extra){
  const c=load('initial');
  const record=(id,path,context='palette')=>c.act({id,context,input,path:[...path]},tools);
  paths.forEach((p,i)=>record(`pair${i}`,p));
  if(extra)record('extra','ab',extra);
  const last=record('end','a');
  assert.equal(last.met,null);
  return {c,last};
}
let previous;
for(const [label,paths,extra,expected] of [
  ['same',['aa','bb'],null,'a'],['cross',['ba','ab'],null,'b'],
  ['reverse-same',['bb','aa'],null,'a'],['reverse-cross',['ab','ba'],null,'b'],
  ['missing',['ba','bb'],null,'-'],['other',['aa','bb'],'other','a'],
  ['ambiguous',['aa','bb'],'palette','ab']
]){
  const {c,last}=build(paths,extra);
  if(previous)assert.deepEqual(last,previous);
  previous=last;
  const r=compare(c);
  assert.equal(r.local,expected);
  assert.equal(r.whole,'-');
  if(extra)assert.equal(r.any,'ab');
  console.log(label,JSON.stringify(r));
}
// Identical older archive, different final action; then interrupt with an unrelated result.
for(const end of ['a','b']){
  const d=load('initial');
  const put=(id,path,x=input)=>d.act({id,context:'palette',input:x,path:[...path]},tools);
  put('p','ab');put('q','ba');put('last',end);
  const active=compare(d);
  put('break','a',0);
  const interrupted=compare(d);
  assert.equal(active.local,end==='a'?'b':'a');
  assert.equal(interrupted.local,'-');
  console.log('cue',JSON.stringify({end,active:active.local,interrupted:interrupted.local}));
}
// Same visible history; a subsequent switch is invisible at recall time.
const {c,last}=build(['aa','bb']);
const saved=c.snapshot(),[skill]=read(c,'local');
const [source]=[...c.associate({ok:null})].filter(r=>r.steps[1]===last.output&&r.path[1]===skill);
const observed=source.steps[2];
for(const switched of [false,true]){
  const probe=restoreCore(saved).act({id:'probe',context:last.context,input:last.output,path:[skill]},switched?{a:tools.b,b:tools.a}:tools);
  assert.equal(probe.expected,null);
  assert.equal(probe.output===observed,!switched);
  console.log('probe',JSON.stringify({switched,skill,observed,actual:probe.output}));
}
