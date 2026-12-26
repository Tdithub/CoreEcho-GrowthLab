import {isolate} from './offline.mjs';
import {mkdtempSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./audit-',import.meta.url))),'audit');
const {default:A}=await import('node:assert/strict');
const {report,records,traces}=JSON.parse(readFileSync(new URL('results.json',import.meta.url)));
const sums={},seen=new Set();
A.equal(records.length,44*64);A.equal(traces.length,44);
for(const r of records){
  const {group:g,mode:m,seed,paid,hash,...counts}=r;
  const id=`${g}/${m}/${seed}`;A(!seen.has(id)&&seed>=1&&seed<=64);seen.add(id);
  const total=(sums[g]??={})[m]??={};
  for(const [k,v] of Object.entries(counts))total[k]=(total[k]??0)+v;
  if(!paid){
    A.equal(r.oldCost+r.newCost,12);A.equal(r.cost,12);
    for(const p of ['old','new'])A.equal(r[p+'Correct']+r[p+'Wrong']+r[p+'Abstain'],64);
    continue;
  }
  A.equal(paid.length,r.cost);A(r.cost<=24);A.equal(r.cost+r.pause,64);
  A(paid.every((t,i)=>t>=0&&t<64&&(!i||t>paid[i-1])));
  if(g==='deny')A.equal(r.cost,0);
  if(g==='quit')A(paid.every(t=>t<10));
  if(g!=='interrupt'){
    A.equal(r.practice+r.probe+r.cuePractice,r.cost);
    A.equal(r.last16,paid.filter(t=>t>=48).length);
  }
  // Rebuild the deck with BigInt and infer consistent hypotheses by elimination.
  let z=BigInt(seed)*7919n;
  function draw(n){z=(1664525n*z+1013904223n)%4294967296n;return Number(z*BigInt(n)/4294967296n);}
  const xs=Array.from({length:128},(_,i)=>i);
  for(let n=128;n>1;n--){const j=draw(n);[xs[n-1],xs[j]]=[xs[j],xs[n-1]];}
  const key=draw(4),noise=xs.map(()=>draw(2));
  const c=g.startsWith('late')?Number(g.slice(4)):g==='random'?Infinity:['quit','deny','decoy'].includes(g)?46:0;
  const y=t=>t<c?noise[t]:(xs[t]>>key)&1;
  let model=null,history=[],post=0,start=null;
  for(const t of paid){
    if(m==='clear'&&t===60)history=[];
    history.push(t);if(history.length>8)history.shift();
    const fits=[0,1,2,3].filter(k=>history.every(j=>((xs[j]>>k)&1)===y(j)));
    model=history.length>=6&&fits.length===1?fits[0]:null;
    if(t>=c)post++;
    if(model!==key)start=null;else if(post>=6&&start===null)start=t;
  }
  if('unrecovered' in r){A.equal(r.unrecovered,Number(start===null));A.equal(r.delaySum,start===null?0:start-c+1);}
  let correct=0;
  for(let t=64;t<128;t++)if(model!==null&&((xs[t]>>model)&1)===y(t))correct++;
  A.equal(correct,r.correct);A.equal(r.abstain,model===null?64:0);A.equal(r.wrong,64-r.abstain-correct);
}
for(const rows of Object.values(sums))for(const s of Object.values(rows)){
  if('correct'in s)s.coverage=1-s.abstain/4096;
  if('unrecovered'in s)s.meanDelay=s.unrecovered===64?null:s.delaySum/(64-s.unrecovered);
}
A.deepEqual(sums,report);console.log('PASS 2816 records; 2432 paid-slot reconstructions; 44 summaries');
