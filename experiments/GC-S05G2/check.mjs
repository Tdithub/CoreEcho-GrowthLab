import {isolate} from './offline.mjs';
import {mkdtempSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./audit-',import.meta.url))),'audit');
const {default:A}=await import('node:assert/strict');
const {runs,report}=JSON.parse(readFileSync(new URL('./results.json',import.meta.url)));
const groups=['direct','shared','unrelated','conflict','none'];
const masks=[];for(let i=1;i<256;i*=2)for(let j=i*2;j<256;j*=2)masks.push(i+j);
const bit=(x,k)=>(x&k).toString(2).split('1').length%2^1;
const sums={},seen=new Set();A.equal(runs.length,1280);
for(const r of runs){
  const {group:g,seed}=r;A(groups.includes(g)&&seed>=1&&seed<=256);
  const id=g+seed;A(!seen.has(id));seen.add(id);
  let z=BigInt(seed)*7919n;
  function draw(n){z=(1664525n*z+1013904223n)%4294967296n;return Number(z*BigInt(n)>>32n);}
  const x=Array.from({length:256},(_,i)=>i);
  for(let n=256;n>=2;n--){const j=draw(n);[x[j],x[n-1]]=[x[n-1],x[j]];}
  A.equal(new Set(x.slice(0,73)).size,73);
  const a=masks[draw(28)],u=masks.filter(k=>(k&a)===0)[draw(15)],d=masks.filter(k=>bit(k,a))[draw(12)];
  const [da,db,dc]=[draw(2),draw(2),draw(2)];
  const b={shared:a,unrelated:u,conflict:d}[g];
  // Taking differences to the first example cancels the task-specific sign.
  function candidates(start,end,k){return masks.filter(m=>x.slice(start,end).every(v=>bit(v^x[start],m)===bit(v^x[start],k)));}
  const pre=candidates(0,4,a),aa=candidates(0,g==='direct'?8:4,a),bb=b?candidates(4,8,b):[];
  const overlap=aa.filter(m=>bb.includes(m));
  function head(m,k,dir,t){return [m,dir^bit(x[t],m)^bit(x[t],k)];}
  function grade(m){
    function tally(start,dir,anchor){
      const sign=head(m,a,dir,anchor)[1];let good=0;
      for(const v of x.slice(start,start+32))good+=Number((bit(v,m)^sign)===(bit(v,a)^dir));
      return [good,32-good,0];
    }
    return {A:tally(9,da,0),C0:[0,0,32],C1:tally(41,dc,8)};
  }
  A.deepEqual(r.pre,head(pre[0],a,da,0));A.deepEqual(r.before,grade(pre[0]));A.equal(r.cost,g==='none'?0:4);
  const s=sums[g]??={cost:0,joined:0,falseJoin:0,missJoin:0,mastered:0,retained:0,harm:[],gain:[],C_harm:[],C_gain:[]};
  for(const method of ['before','separate','pool']){
    const join=method==='pool'&&overlap.length>0, m=join?overlap[0]:aa[0];
    if(method!=='before'){
      A.deepEqual(r[method].m,{a:head(m,a,da,0),b:b?head(join?m:bb[0],b,db,4):null,join,overlap:overlap.length});
      A.deepEqual(r[method].after,grade(m));
    }
    const t=s[method]??={A:[0,0,0],C0:[0,0,0],C1:[0,0,0]};
    for(const [k,v] of Object.entries(grade(method==='before'?pre[0]:m)))v.forEach((n,i)=>t[k][i]+=n);
  }
  s.cost+=r.cost;s.joined+=Number(overlap.length>0);
  if(overlap.length&&b!==a)s.falseJoin++;
  if(!overlap.length&&b===a)s.missJoin++;
  if(a===pre[0]){s.mastered++;if((overlap[0]??aa[0])===a)s.retained++;}
  for(const [k,prefix] of [['A',''],['C1','C_']]){
    const delta=r.pool.after[k][1]-r.separate.after[k][1];
    if(delta)s[prefix+(delta>0?'harm':'gain')].push(seed);
  }
}
A.deepEqual(sums,report);console.log('PASS: 1280 paired trials, 5 summaries, signs, retention and harm lists');
