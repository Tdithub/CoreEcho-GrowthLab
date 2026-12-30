import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMPDIR TEMP TMP'.split(' '))assert.equal(process.env[k],root);
isolate(root,'repeat');
const {createCore,restoreCore}=await import('../../framework/core.mjs');

function replay(core,rows){
  const saved=core.snapshot(), restored=restoreCore(saved);
  assert.equal(restored.snapshot(),saved);
  for(const row of rows)assert.deepEqual(restored.result(row.id),row);
  return restored;
}

function history(){
  const core=createCore({id:'history',skills:['one','two']});
  const tools={one:x=>x+1,two:x=>x+2};
  const q={id:'a',context:'X',input:9,path:['one']};
  const first=core.act(q,tools), saved=core.snapshot();
  assert.deepEqual(core.act(q,{one:()=>{throw Error('re-executed');}}),first);
  assert.equal(core.snapshot(),saved);
  const rows=[first,core.act({...q,id:'b',desired:10},tools),core.act({...q,id:'c',desired:11},tools),
    core.act({...q,id:'d',input:8,path:['two']},tools),core.act({...q,id:'e',context:'Y'},tools)];
  assert.deepEqual(rows.map(r=>r.met),[null,true,false,null,null]);
  const restored=replay(core,rows);
  const all=[...restored.sameResult(10)].reverse();
  assert.deepEqual(all,rows);
  const operation=r=>[r.input,r.path,r.steps];
  const views=[r=>r.output,operation,r=>[r.context,...operation(r)]].map(key=>{
    const groups=Object.values(Object.groupBy(all,r=>JSON.stringify(key(r)))).map(g=>g.map(r=>r.id));
    assert.deepEqual(groups.flat().map(id=>restored.result(id)).sort((a,b)=>a.id.localeCompare(b.id)),rows);
    return groups;
  });
  assert.deepEqual(views.map(groups=>groups.map(g=>g.length)),[[5],[4,1],[3,1,1]]);
  return {calls:rows.length,replayCalls:0,views,rows};
}

function sources(){
  const core=createCore({id:'sources',skills:['one']});
  const demo={source:'s',goal:'ten',context:'X',input:9,output:10};
  const demos=['original','retold'].map(id=>core.observe({...demo,id}));
  const accepted=demos.map(d=>core.ingest(d.id));
  assert.deepEqual(accepted,[true,false]);
  const action=core.act({id:'direct',context:'X',input:9,path:['one']},{one:x=>x+1});
  const trace=(id,content,refs=[])=>core.trace({id,content,refs});
  const notes=[trace('recall',10,['direct']),trace('imagined',10),trace('unknown',10),
    trace('quote','9+1=10',['original']),trace('copy','9+1=10'),trace('rewrite','十')];
  const restored=replay(core,[action]);
  for(const n of notes)assert.deepEqual(restored.fragment(n.id),n);
  assert.equal(restored.ingest('retold'),false);
  assert.deepEqual(restored.evidence(demo).map(e=>e.refs),[[{kind:'observation',id:'original',source:'s'}]]);
  assert.deepEqual([...restored.sameResult(10)],[action]);
  assert.equal(notes[3].content,notes[4].content);
  assert.notEqual(notes[4].content,notes[5].content);
  return {calls:1,demos,accepted,action,notes};
}

function propose(columns){
  const links=[];
  for(let i=0;i<columns.length;i++)for(let j=i+1;j<columns.length;j++){
    const diffs=columns[i].map((y,k)=>columns[j][k]-y);
    if(diffs.every(d=>d===diffs[0]))links.push(Object.freeze({i,j,delta:diffs[0]}));
  }
  return Object.freeze(links);
}

function effects(){
  const worlds=[{a:x=>x+1,b:x=>1+x,c:x=>x+2},{a:x=>(x+1)%12,b:x=>(1+x)%12,c:x=>(x+2)%12}];
  const cores=worlds.map((tools,w)=>createCore({id:`w${w}`,skills:Object.keys(tools)}));
  const objects=worlds.flatMap((tools,w)=>Object.keys(tools).map(skill=>({w,skill})));
  const rows=[[],[]];
  function measure(inputs){
    return objects.map(({w,skill})=>inputs.map(input=>{
      const context=`w${w}`,id=`${context}:${skill}:${input}`;
      const row=cores[w].act({id,context,input,path:[skill]},worlds[w]);
      rows[w].push(row);
      return row.output;
    }));
  }
  const seen=[8,9,7], observed=measure(seen), links=propose(observed);
  assert.equal(links.length,15);
  const rest=Array.from({length:12},(_,x)=>x).filter(x=>!seen.includes(x));
  const tested=measure(rest);
  cores.forEach((c,w)=>replay(c,rows[w]));
  const pairs=links.map(({i,j,delta})=>{
    const scope=objects[i].w!==objects[j].w?'cross':objects[i].w?'wrap':'ordinary';
    const misses=rest.filter((x,k)=>tested[j][k]-tested[i][k]!==delta);
    return {i,j,delta,scope,misses};
  });
  const summary=[];
  for(const scope of ['ordinary','wrap','cross'])for(const zero of [true,false]){
    const group=pairs.filter(p=>p.scope===scope&&(p.delta===0)===zero);
    summary.push({scope,zero,pairs:group.length,intact:group.filter(p=>!p.misses.length).length,
      misses:group.flatMap(p=>p.misses).length});
  }
  return {objects,seen,observed,rest,tested,calls:[observed.flat().length,tested.flat().length],pairs,summary};
}

const report={history:history(),sources:sources(),effects:effects()};
console.log(JSON.stringify(report,null,2));
