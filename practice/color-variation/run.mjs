import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'palette');
const {restoreCore}=await import('../../framework/core.mjs');
const rgb=n=>[n>>16,(n>>8)&255,n&255];
const pack=(r,g,b)=>65536*r+256*g+b;
const lerp=(a,b,w)=>pack(...rgb(a).map((v,i)=>Math.round(v+(rgb(b)[i]-v)*w)));
const saved=JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url))).continued;
const byId=Object.fromEntries(saved.memory.timeline.map(([,e])=>[e.id,e.output]));
const C0=byId.cool,C1=byId.shift;
assert.equal(typeof C0,'number');assert.equal(typeof C1,'number');
function color(world,d,x,y,z){
  const h=[x,y][d]/8, weight=world==='linear'?h:world==='curve'?h*h:z;
  return lerp(C0,C1,weight);
}
function choose(records){
  const ends=records.filter(e=>e.input===0||e.input===80);
  assert.equal(ends.length,2);
  const [p0,p1]=ends.sort((a,b)=>a.input-b.input).map(e=>e.output);
  let best=-1,at=null;
  for(let x=0;x<=8;x++)for(let y=0;y<=8;y++){
    const alongX=lerp(p0,p1,x/8), alongY=lerp(p0,p1,y/8);
    const gap=rgb(alongX).reduce((n,v,i)=>n+Math.abs(v-rgb(alongY)[i]),0);
    if(gap>best){best=gap;at=[x,y];}
  }
  return at;
}
const rows=[];
for(const world of ['linear','curve','hidden'])for(const d of [0,1]){
  const agent=restoreCore(JSON.stringify(saved));
  const seen=[],steps=[];
  for(const [id,x,y,z] of [['e0',0,0,0],['e1',8,8,1]]){
    const output=color(world,d,x,y,z);
    const r=agent.act({id,context:'dial',input:9*x+y,path:['a']},{a:()=>output});
    seen.push(r);steps.push([id,x,y,r.output,r.expected,r.different]);
  }
  const visible=[...agent.associate({context:'dial'})].filter(e=>e.id==='e0'||e.id==='e1');
  assert.equal(visible.length,2);
  const [x,y]=choose(visible);
  for(const [id,z] of [['e2',0],['e3',1]]){
    const output=color(world,d,x,y,z);
    const r=agent.act({id,context:'dial',input:9*x+y,path:['a']},{a:()=>output});
    steps.push([id,x,y,r.output,r.expected,r.different]);
  }
  const status=agent.expect({context:'dial',input:9*x+y,path:['a']}).status;
  rows.push([world,d,steps,status]);
}
assert.equal(rows.length,6);
console.log(JSON.stringify(rows));
