import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);assert.deepEqual(fs.readdirSync(root),[]);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'midpoint');
const {restoreCore}=await import('../../framework/core.mjs');
const load=f=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url)));
const data=load('./results.json'),base=load('../color-outcome/results.json').continued;
const channels=v=>[v>>16,(v>>8)&255,v&255];
const distance=(x,y)=>channels(x).reduce((sum,v,i)=>sum+Math.abs(v-channels(y)[i]),0);
function mix(a,b,t){
  return channels(a).reduce((v,z,i)=>v*256+Math.round((1-t)*z+t*channels(b)[i]),0);
}
// Both predictions use only observed colors. No exponent or environment label is passed in.
function fit(history){
  const [a,b,c,d,mid]=history;
  if(c.output!==d.output)return null;
  const axis=c.output===a.output?0:1;
  return (x,y)=>{
    const v=[x,y][axis];
    if(!mid)return mix(a.output,b.output,v/8);
    return v<=4?mix(a.output,mid.output,v/4):mix(mid.output,b.output,(v-4)/4);
  };
}
for(const [world,d,steps] of data){
  const agent=restoreCore(JSON.stringify(base));
  const act=(id,x,y,v)=>agent.act({id,context:'dial',input:9*x+y,path:['a']},{a:()=>v});
  const history=steps.map(([id,x,y,v])=>act(id,x,y,v));
  const initial=fit(history);
  if(!initial){console.log(world,d,'unresolved');continue;}
  const target=(x,y)=>{
    const t=[x,y][d]/8;
    return mix(steps[0][3],steps[1][3],world==='linear'?t:t*t);
  };
  const observed=act('mid',4,4,target(4,4));
  const refined=fit([...history,observed]);
  const errors=[0,0],exact=[0,0];let n=0;
  for(let x=1;x<8;x++)for(let y=1;y<8;y++){
    if(x===4||y===4)continue;
    n++;
    for(const [i,predict] of [initial,refined].entries()){
      const error=distance(predict(x,y),target(x,y));errors[i]+=error;exact[i]+=Number(error===0);
    }
  }
  console.log(world,d,'midpoint',observed.output.toString(16),'tests',n,'errors',...errors,'exact',...exact);
}
