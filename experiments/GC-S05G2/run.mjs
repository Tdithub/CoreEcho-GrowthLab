import {isolate} from './offline.mjs';
import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'G2');
const {default:A}=await import('node:assert/strict');
const {fit,predict,calibrate}=await import('./fit.mjs');
const pairs=[];
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)pairs.push(2**i+2**j);
function deck(seed){
  let z=seed*7919;
  function draw(n){z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/2**32);}
  const x=Array.from({length:256},(_,i)=>i);
  for(let i=255;i;i--){const j=draw(i+1);[x[i],x[j]]=[x[j],x[i]];}
  A.equal(new Set(x).size,256);
  const pick=xs=>xs[draw(xs.length)],a=pick(pairs);
  return {x,a,u:pick(pairs.filter(k=>!(k&a))),d:pick(pairs.filter(k=>k!==a&&(k&a))),dir:[draw(2),draw(2),draw(2)]};
}
function trial({x,a,u,d,dir},group,invert){
  const key={shared:a,unrelated:u,conflict:d}[group];
  const rows=(lo,hi,k,b,f=0)=>x.slice(lo,hi).map(v=>[v,predict([k,b],v)^f]);
  const old=rows(0,4,a,dir[0]),extra=group==='none'?[]:rows(4,8,key??a,key?dir[1]:dir[0]);
  const trainA=key?old:old.concat(extra),trainB=key?extra:[];
  const demo=rows(8,9,a,dir[2])[0];
  const tests=[rows(9,41,a,dir[0],invert),rows(41,73,a,dir[2],invert)];
  const score=(m,i)=>{
    const s=[0,0,0];for(const [v,y] of tests[i])s[m===null?2:Number(predict(m,v)!==y)]++;
    return s;
  };
  const pre=fit(old,[],false).a;
  const evaluate=m=>({A:score(m,0),C0:score(calibrate(m[0],null),1),C1:score(calibrate(m[0],demo),1)});
  const before=evaluate(pre),out={};
  for(const method of ['separate','pool']){
    const m=fit(trainA,trainB,method==='pool');
    for(const [v,y] of trainA)A.equal(predict(m.a,v),y);
    for(const [v,y] of trainB)A.equal(predict(m.b,v),y);
    const after=evaluate(m.a);
    A.deepEqual(fit(trainA,trainB,method==='pool'),m);
    out[method]={m,after};
  }
  if(group!=='direct')A.deepEqual(out.separate.after,before);
  if(!key)A.deepEqual(out.pool,out.separate);
  if(group==='shared')A(out.pool.m.join);
  return {pre,before,cost:extra.length,...out};
}
const runs=[],report={};
for(let seed=1;seed<=256;seed++){
  const data=deck(seed);
  for(const group of ['direct','shared','unrelated','conflict','none']){
    const r=trial(data,group,0),inv=trial(data,group,1);
    for(const method of ['pool','separate']){
      A.deepEqual(r[method].m,inv[method].m);
      for(const k of ['A','C0','C1']){
        const [c,w,n]=r[method].after[k];A.deepEqual(inv[method].after[k],[w,c,n]);
      }
    }
    runs.push({seed,group,...r});
    const s=report[group]??={cost:0,joined:0,falseJoin:0,missJoin:0,mastered:0,retained:0,harm:[],gain:[],C_harm:[],C_gain:[]};
    s.cost+=r.cost;s.joined+=+r.pool.m.join;
    s.falseJoin+=+(r.pool.m.join&&group!=='shared');s.missJoin+=+(!r.pool.m.join&&group==='shared');
    for(const [name,scores] of Object.entries({before:r.before,separate:r.separate.after,pool:r.pool.after})){
      const t=s[name]??={A:[0,0,0],C0:[0,0,0],C1:[0,0,0]};
      for(const k of Object.keys(t))scores[k].forEach((v,i)=>t[k][i]+=v);
    }
    if(r.pre[0]===data.a){s.mastered++;s.retained+=+(r.pool.m.a[0]===data.a);}
    for(const k of ['A','C1']){
      const diff=r.pool.after[k][0]-r.separate.after[k][0];
      if(diff)s[(k==='A'?'':'C_')+(diff>0?'gain':'harm')].push(seed);
    }
  }
}
console.log(JSON.stringify({report,runs}));
