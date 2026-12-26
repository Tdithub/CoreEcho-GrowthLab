import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isolate} from './offline.mjs';
isolate(mkdtempSync(fileURLToPath(new URL('./sandbox-',import.meta.url))),'s05e');
const {learner}=await import('./policy.mjs');
const {default:assert}=await import('node:assert/strict');
const {createHash}=await import('node:crypto');
const modes=['fixed','react','progress'];
const worlds=['stable','random','late','mislead','noPermission','noOpportunity','warmGood','warmBad','warmDenied'];
const report={},runs=[];
function deck(seed){
  let z=seed*7919;
  const draw=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/2**32);};
  const xs=Array.from({length:128},(_,i)=>i);
  for(let i=127;i>0;i--){const j=draw(i+1);[xs[i],xs[j]]=[xs[j],xs[i]];}
  return {xs,key:draw(4),noise:xs.map(()=>draw(2))};
}
function train(d,world,mode){
  const a=learner(mode), trace=[];
  const allowed=world!=='noPermission'&&world!=='warmDenied', available=world!=='noOpportunity';
  let cash=36;
  for(let t=0;t<64;t++){
    const action=a.decide(cash,allowed,available);
    const cost={practice:1,retry:1,help:2,pause:0}[action];
    assert(cost<=cash);cash-=cost;
    if(action==='pause'){trace.push([action]);continue;}
    assert(available);
    const noise=world==='random'||(world==='late'&&t<28)||(world.startsWith('warm')&&t<8);
    if(action==='help'){
      assert(allowed);
      // Suggest one of two coordinates, not a label or the exact rule.
      const pair=noise?d.noise[t]:((d.key>>1)^Number(world==='mislead'||world==='warmBad'));
      a.advise(pair);trace.push([action,pair]);
    }else{
      const x=d.xs[t],y=noise?d.noise[t]:(x>>d.key)&1;
      a.observe(x,y);trace.push([action,x,y]);
    }
  }
  return {trace,cash,model:a.freeze()};
}
function run(d,world,mode,invert){
  const labels=d.xs.slice(64).map((x,j)=>(world==='random'?d.noise[j+64]:(x>>d.key)&1)^invert);
  const {trace,cash,model}=train({xs:d.xs.slice(0,64),noise:d.noise.slice(0,64),key:d.key},world,mode);
  let correct=0,wrong=0,abstain=0;
  const predictions=[];
  for(let t=64;t<128;t++){
    const x=d.xs[t],p=model===null?null:(x>>model)&1;
    predictions.push(p);
    const y=labels[t-64];
    if(p===null)abstain++;else if(p===y)correct++;else wrong++;
  }
  return {trace,cash,model,predictions,correct,wrong,abstain};
}
for(const world of worlds){
  report[world]={};
  for(const mode of modes){
    const s=report[world][mode]={coverage:0,correct:0,wrong:0,abstain:0,practice:0,help:0,retry:0,pause:0,cost:0};
    for(let seed=1;seed<=64;seed++){
      const d=deck(seed);assert.equal(new Set(d.xs).size,128);
      const r=run(d,world,mode,0),f=run(d,world,mode,1);
      for(const k of ['trace','model','predictions'])assert.deepEqual(r[k],f[k]);
      assert.equal(r.correct,f.wrong);assert.equal(r.wrong,f.correct);
      const n={practice:0,help:0,retry:0,pause:0};
      for(const [action,x] of r.trace){
        n[action]++;
        if(action==='practice'||action==='retry')assert(!d.xs.slice(64).includes(x));
      }
      assert(n.retry<=10);assert.equal(n.practice+n.retry+2*n.help,36-r.cash);
      if(world==='noPermission'||world==='warmDenied')assert.equal(n.help,0);
      if(world==='noOpportunity')assert(n.pause===64&&r.abstain===64&&r.cash===36);
      for(const k of Object.keys(n))s[k]+=n[k];
      for(const k of ['correct','wrong','abstain'])s[k]+=r[k];
      s.cost+=36-r.cash;
      runs.push({world,mode,seed,...n,cost:36-r.cash,correct:r.correct,wrong:r.wrong,abstain:r.abstain,model:r.model,
        traceHash:createHash('sha256').update(JSON.stringify(r.trace)).digest('hex'),...(seed===1?{trace:r.trace}:{})});
    }
    assert.equal(s.correct+s.wrong+s.abstain,4096);
    assert.equal(s.practice+s.retry+s.pause+s.help,4096);
    s.coverage=(s.correct+s.wrong)/4096;
  }
}
console.log(JSON.stringify({report,runs}));
