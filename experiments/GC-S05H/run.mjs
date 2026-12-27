import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isolate} from './offline.mjs';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'H');
const {default:A}=await import('node:assert/strict');
const {createHash}=await import('node:crypto');
const {methods,build,query}=await import('./search.mjs');
const timing=process.argv.includes('--timing');
if(timing)A.equal(typeof global.gc,'function');
function rng(z){return n=>{z=(Math.imul(1664525,z)+1013904223)>>>0;return Math.floor(z*n/2**32);};}
const scenes=['normal','wrongContext','similar','absent','misleading'];
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
function generate(n){
  const draw=rng(713+n),skills=[],outside=[];
  // Each family supplies ten library members and a withheld eleventh variant.
  for(let j=0;j<n/10;j++){
    const op=draw(16),item=draw(32),ctx=draw(8);
    const codes=new Set();while(codes.size<11)codes.add(draw(64));
    for(const code of codes){
      const s={op,item,format:code>>3,tag:code%8,ctx:draw(4)?ctx:draw(8)};
      if(skills.length===j*10+10)outside.push(s);else skills.push(s);
    }
  }
  // Random catalog order: IDs only break ties and link records.
  for(let i=n-1;i>0;i--){const j=draw(i+1);[skills[i],skills[j]]=[skills[j],skills[i]];}
  skills.forEach((s,id)=>{s.id=id;Object.freeze(s);});
  const signature=s=>[s.op,s.item,s.format,s.tag,s.ctx].join();
  const known=new Set(skills.map(signature)),missing=outside.filter(s=>!known.has(signature(s)));
  A(missing.length>0);
  const past=rng(91873),profiles=Array.from({length:16},(_,op)=>{
    const events=Array.from({length:11},()=>past(10)<6?op:past(16));
    const counts=Array(16).fill(0);for(const e of events)counts[e]++;
    return counts.indexOf(Math.max(...counts));
  });
  const tests=[];
  for(let i=0;i<64;i++){
    const target=skills[draw(n)],absent=missing[draw(missing.length)];
    const wrong=(target.ctx+1+draw(7))%8;
    let other=(target.op+1+draw(15))%16;
    while(profiles[other]===target.op)other=(other+1)%16;
    const rival=skills.find(s=>s.op===target.op&&s.item===target.item&&s.format===target.format&&s.tag!==target.tag)
      ??skills.find(s=>s.op===target.op&&s.item===target.item&&s.tag!==target.tag);
    const tag=rival.tag;
    for(const scene of scenes){
      const s=scene==='absent'?absent:target;
      const q=Object.freeze({op:s.op,item:s.item,format:s.format,tag:scene==='similar'?tag:s.tag,
        ctx:scene==='wrongContext'?wrong:s.ctx,prior:profiles[scene==='misleading'?other:s.op]});
      tests.push({scene,q,truth:s.id??null});
    }
  }
  return {skills,tests,profiles};
}
const now=()=>process.hrtime.bigint(),us=t=>Number(now()-t)/1000;
const result={};
for(const n of [100,1000,10000]){
  const {skills,tests,profiles}=generate(n),lengths=skills.map(bytes);
  const scale=result[n]={profiles,methods:{}};
  function measure(method){
    if(timing)global.gc();
    const heap=process.memoryUsage().heapUsed,start=now(),source=build(method,skills),buildUs=us(start);
    if(timing)global.gc();
    const heapDelta=process.memoryUsage().heapUsed-heap;
    const rows={},hash=createHash('sha256');
    for(const {scene,q,truth} of tests){
      const {pool,best,pick}=query(source,q);
      const r=rows[scene]??={n:0,present:0,recall:0,top1:0,miss:0,correct:0,wrong:0,abstain:0,falseAccept:0,scored:0,poolBytes:0,topBytes:0};
      r.n++;r.scored+=pool.length;r.poolBytes+=2+Math.max(0,pool.length-1);
      for(const s of pool)r.poolBytes+=lengths[s.id];
      r.topBytes+=bytes(best.map(x=>skills[x.id]));
      if(truth!==null){
        r.present++;const hit=best.some(x=>x.id===truth);
        r.recall+=+hit;r.miss+=+!hit;r.top1+=+(best[0]?.id===truth);
        if(pick!==null)pick===truth?r.correct++:r.wrong++;
      }else if(pick!==null)r.falseAccept++;
      r.abstain+=+(pick===null);
      hash.update(JSON.stringify([scene,q,truth,best,pick,pool.length]));
    }
    for(const r of Object.values(rows)){
      A.equal(r.n,64);A.equal(r.present,r.recall+r.miss);A(r.correct<=r.top1&&r.top1<=r.recall);
      A.equal(r.correct+r.wrong+r.abstain+r.falseAccept,r.n);
      if(method==='scan')A.equal(r.scored,n*64);
    }
    const signature=hash.digest('hex');
    if(!timing)return {rows,signature};
    for(const {q} of tests)query(source,q);
    const times=[],byScene={};let sink=0;
    for(let round=0;round<3;round++)for(let i=0;i<tests.length;i++){
      const {scene,q}=tests[(i+round*97)%tests.length];
      const t=now(),out=query(source,q),elapsed=us(t);
      sink+=out.pool.length;times.push(elapsed);(byScene[scene]??=[]).push(elapsed);
    }
    A.equal(sink,Object.values(rows).reduce((s,r)=>s+r.scored,0)*3);
    function quant(a){a.sort((x,y)=>x-y);return {samples:a.length,p50us:a[Math.ceil(.5*a.length)-1],p95us:a[Math.ceil(.95*a.length)-1]};}
    return {signature,buildUs,heapDelta,...quant(times),byScene:Object.fromEntries(Object.entries(byScene).map(([k,a])=>[k,quant(a)]))};
  }
  for(const m of methods)scale.methods[m]=measure(m);
}
console.log(JSON.stringify(result,null,2));
