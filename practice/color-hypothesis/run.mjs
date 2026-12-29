import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'palette');
const {restoreCore}=await import('../../framework/core.mjs');
const prior=JSON.parse(fs.readFileSync(new URL('../color-variation/results.json',import.meta.url)));
const ends=prior[0][2].slice(0,2).map(row=>row[3]);
const [C0,C1]=ends;
const saved=JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url))).continued;
const rgb=n=>[n>>16,(n>>8)&255,n&255], pack=(r,g,b)=>65536*r+256*g+b;
const envMix=(w)=>pack(...rgb(C0).map((v,i)=>Math.round(v+(rgb(C1)[i]-v)*w)));
const worlds={
  linear:t=>t, square:t=>t*t, cube:t=>t**3, bend:t=>(t+t*t)/2,
  step:t=>t<.5?0:1, alias:(t,k)=>k%2?t*t:t, hidden:(t,k,z)=>z
};
const rows=[];
let serial=0;
for(const [,weight] of Object.entries(worlds)){
  const agent=restoreCore(JSON.stringify(saved));
  const seen=[], ends=[];
  const ask=(k,z)=>{
    const output=envMix(weight(k/16,k,z));
    const r=agent.act({id:'q'+(serial++),context:'one-dial',input:k,path:['a']},{a:()=>output});
    if(ends.length<2)ends.push(r.output);
    seen.push([k,r.output]);
  };
  for(const [k,z] of [[0,0],[16,1],[8,0],[8,1]])ask(k,z);
  const paint=w=>pack(...rgb(ends[0]).map((v,i)=>Math.round(v+(rgb(ends[1])[i]-v)*w)));
  const valueOf=(expr,t)=>{
    if(expr==='t')return t;
    let depth=0, at=-1;
    for(let i=1;i<expr.length-1;i++){
      if(expr[i]==='(')depth++; else if(expr[i]===')')depth--;
      else if(!depth&&(expr[i]==='*'||expr[i]==='~'))at=i;
    }
    const left=valueOf(expr.slice(1,at),t), right=valueOf(expr.slice(at+1,-1),t);
    return expr[at]==='*'?left*right:(left+right)/2;
  };
  const colorOf=(expr,k)=>paint(valueOf(expr,k/16));
  const score=expr=>seen.reduce((n,[k,y])=>n+rgb(colorOf(expr,k)).reduce((s,v,i)=>s+Math.abs(v-rgb(y)[i]),0),0);
  const same=seen.filter(([k])=>k===8).map(([,y])=>y);
  let exprs=['t'], choices=[];
  if(new Set(same).size===1){
    if(seen.every(([k,y])=>colorOf('t',k)===y))choices=['t'];
    else {
      const local=(()=>{
        const all=['t'], used=new Set([Array.from({length:17},(_,k)=>colorOf('t',k)).join(',')]);
        for(let n=0;n<2;n++){
          const prev=all.slice();
          for(let i=0;i<prev.length;i++)for(let j=0;j<prev.length;j++){
            for(const expr of ['('+prev[i]+'*'+prev[j]+')','('+prev[i]+'~'+prev[j]+')']){
              const key=Array.from({length:17},(_,k)=>colorOf(expr,k)).join(',');
              if(used.has(key))continue; used.add(key); all.push(expr);
            }
          }
        }
        return all;
      })();
      exprs=local;
      const rank=()=>{let best=Infinity,tied=[]; for(const expr of exprs){const s=score(expr); if(s<best){best=s;tied=[];} if(s===best)tied.push(expr);} return tied;};
      choices=rank();
      for(let n=0;n<2;n++){
        let best=1, at=-1;
        for(let k=0;k<=16;k+=2){
          if(seen.some(([s])=>s===k))continue;
          const npred=new Set(choices.map(expr=>colorOf(expr,k))).size;
          if(npred>best){best=npred;at=k;}
        }
        if(at<0)break;
        ask(at,0); choices=rank();
      }
    }
  }
  rows.push([Object.keys(worlds)[rows.length],seen,exprs.length,choices]);
}
console.log(JSON.stringify(rows));
