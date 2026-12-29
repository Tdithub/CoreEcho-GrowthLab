import fs from 'node:fs';
import assert from 'node:assert/strict';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),['DSH_HOME','HOME','TEMP','TMP','TMPDIR','USERPROFILE']);
for(const value of Object.values(process.env))assert.equal(value,root);
isolate(root,'pause');
const {restoreCore}=await import('../../framework/core.mjs');
const saved=JSON.stringify(JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url),'utf8')).initial);
const mix=ink=>x=>[16,8,0].reduce((n,s)=>n*256+Math.round((((x>>s)&255)+((ink>>s)&255))/2),0);
const tools={a:mix(0x284dd2),b:mix(0xfff9e9)},x=0x908090;
const key=(ctx,input)=>JSON.stringify([ctx,input]);

// External reader: learn step transitions as they arrive. No timestamps, IDs or counts in the table.
function absorb(table,row){
  row.path.forEach((s,i)=>{
    const entry=table[key(row.context,row.steps[i])]??={};
    const values=entry[s]??=[];
    if(!values.includes(row.steps[i+1]))values.push(row.steps[i+1]);
  });
}
function read(table,states){
  return states.map(k=>Object.entries(table[k]??{}).map(([s,values])=>[s,values.length===1?values[0]:null]));
}
function fromRecords(c,refs){
  const records=new Map(),table={};
  for(const r of c.associate({ok:null})){records.set(r.id,r);absorb(table,r);}
  return read(table,refs.map(id=>{const r=records.get(id);return key(r.context,r.output);}));
}
function trial(pause,gap,swap=false,repeat=false){
  const c=restoreCore(saved),table={},refs=[],states=[];
  for(const r of c.associate({ok:null}))absorb(table,r);
  let n=0,last;
  function put(path,input=x,ops=tools){
    last=c.act({id:String(++n),context:'palette',input,path:[...path]},ops);
    absorb(table,last);
  }
  function notice(){refs.push(last.id);states.push(key(last.context,last.output));}
  put(swap?'aa':'ab');put(swap?'bb':'ba');
  put('a');if(pause.includes(1))notice();
  put(repeat?'a':'b');if(pause.includes(2))notice();
  for(let i=0;i<gap;i++)put('a',i);
  const snapshot=c.snapshot();
  const frozen=JSON.stringify({table,states});
  const detached=JSON.parse(frozen);
  const candidates=read(detached.table,detached.states);
  assert.deepEqual(candidates,fromRecords(restoreCore(snapshot),refs));
  assert.deepEqual(read(table,[key(last.context,last.output)]),[[]]);
  assert.equal(c.snapshot(),snapshot);
  const actions=candidates.map(group=>group.map(([s])=>s).join('')).join(',');
  console.log(JSON.stringify({gap,pause,swap,repeat,refs,actions}));
  return {snapshot,detached,actions,refs,candidates};
}
for(const gap of [1,32]){
  const runs=[[],[1],[2],[1,2]].map(p=>trial(p,gap));
  assert.equal(new Set(runs.map(r=>r.snapshot)).size,1);
  assert.deepEqual(runs.map(r=>r.actions),['','b','a','b,a']);
  const both=runs[3],other=trial([1,2],gap,true);
  assert.equal(other.actions,'a,b');
  assert.deepEqual(other.detached.states,both.detached.states);
  assert.deepEqual(read(other.detached.table,both.detached.states),other.candidates);
  assert.deepEqual(read({},both.detached.states),[[],[]]);
  assert.deepEqual(read(both.detached.table,[]),[]);
  const {states,table}=structuredClone(both.detached);
  const c=restoreCore(both.snapshot);
  const probe=c.act({id:'new',context:'palette',input:tools.a(x),path:['b']},{b:tools.a});
  absorb(table,probe);
  const after=read(table,states);
  assert.notEqual(both.candidates[0][0][1],null);
  assert.deepEqual(after,[[['b',null]],both.candidates[1]]);
  assert.deepEqual(after,fromRecords(c,both.refs));
  assert.deepEqual(read(both.detached.table,states),both.candidates);
  assert.equal(c.expect(probe).status,'known');
  console.log(JSON.stringify({gap,before:both.candidates,after,wholePath:c.expect(probe)}));
  const first=trial([1],gap,false,true),second=trial([2],gap,false,true);
  assert.equal(first.snapshot,second.snapshot);
  assert.deepEqual(first.detached,second.detached);
  assert.notDeepEqual(first.refs,second.refs);
  assert.equal(first.actions,'b');
}
