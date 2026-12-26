import {isolate} from './offline.mjs';
import {mkdtempSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./audit-',import.meta.url))),'audit');
const {default:A}=await import('node:assert/strict');
const {report,records}=JSON.parse(readFileSync(new URL('results.json',import.meta.url)));
const totals={},seen=new Set(),decks=[];
for(let seed=1;seed<=64;seed++){
  let z=BigInt(seed)*7919n;
  function draw(n){z=(1664525n*z+1013904223n)%4294967296n;return Number(z*BigInt(n)/4294967296n);}
  const xs=Array.from({length:128},(_,i)=>i);
  for(let n=128;n>1;n--){const j=draw(n);[xs[j],xs[n-1]]=[xs[n-1],xs[j]];}
  decks[seed]={xs,key:draw(4),noise:xs.map(()=>draw(2)),j:draw(4),early:10+draw(10)};
}
A.equal(records.length,9216);
for(const {group,mode,seed,cue,actions,model,verdict} of records){
  const id=`${group}/${mode}/${seed}`;A(!seen.has(id));seen.add(id);
  const [b,w,k]=group.split('/'),budget=Number(b);
  const {xs,key,noise,j,early}=decks[seed];
  const c=w==='stable'?0:w==='random'?Infinity:Number(w.slice(4));
  A.equal(cue,k==='timely'?c+j:k==='miss'?-1:c===12?4+j:early);
  A.match(actions,/^[PRBVA-]{64}$/);
  if(k==='deny')A.equal(actions,'-'.repeat(64));
  if(k==='quit')A.equal(actions.slice(10),'-'.repeat(54));
  const y=t=>t<c?noise[t]:(xs[t]>>key)&1;
  const infer=ts=>{
    const ok=[0,1,2,3].filter(h=>ts.every(t=>((xs[t]>>h)&1)===y(t)));
    return ok.length===1?ok[0]:null;
  };
  const paid=[],v=[];let start=null,post=0,last=null;
  const s={correct:0,wrong:0,abstain:0,cost:0,pause:0,practice:0,retry:0,burst:0,validate:0,append:0,last16:0};
  for(let t=0;t<64;t++){
    const a=actions[t];
    if(a==='-'){s.pause++;continue;}
    if(a==='V'){A.equal(t,cue+v.length);v.push(t);}
    if(a==='A'){A.equal(t,cue+4+s.append);A.equal(v.length,4);A.notEqual(infer(v),null);}
    if(a==='B'){A.equal(mode,'burst');A.equal(t,cue+s.burst);}
    s[{P:'practice',R:'retry',B:'burst',V:'validate',A:'append'}[a]]++;
    paid.push(t);s.cost++;if(t>=48)s.last16++;
    if(t<48&&['floor','ignore'].includes(mode))A(s.cost<=budget-8);
    if(t>=c)post++;
    last=paid.length<6?null:infer(paid.slice(-8));
    if(last!==key)start=null;else if(post>=6&&start===null)start=t;
  }
  A(s.cost<=budget&&v.length<=4&&s.append<=4&&s.burst<=8);
  const validate=['verify','floor'].includes(mode)&&cue>=0&&!['deny','quit'].includes(k);
  const spare=budget-paid.filter(t=>t<cue).length-(mode==='floor'&&cue<48?8:0);
  const expected=!validate?'none':spare<4?'blocked':cue>60?'partial':infer(v)===null?'reject':'pass';
  A.equal(verdict,expected);A.equal(v.length,validate&&spare>=4?Math.min(4,64-cue):0);
  A.equal(model,last);
  for(let t=64;t<128;t++)s[last===null?'abstain':((xs[t]>>last)&1)===y(t)?'correct':'wrong']++;
  Object.assign(s,{passed:+(verdict==='pass'),rejected:+(verdict==='reject'),blocked:+(verdict==='blocked'),partial:+(verdict==='partial'),appended:+(s.append>0)});
  if(c>0&&c<64&&!['deny','quit'].includes(k))Object.assign(s,{unrecovered:+(start===null),delaySum:start===null?0:start-c+1});
  const row=(totals[group]??={})[mode]??={};
  for(const [name,value] of Object.entries(s))row[name]=(row[name]??0)+value;
}
for(const ms of Object.values(totals))for(const s of Object.values(ms)){
  s.coverage=1-s.abstain/4096;
  if('unrecovered'in s)s.meanDelay=s.unrecovered===64?null:s.delaySum/(64-s.unrecovered);
}
A.deepEqual(totals,report);console.log('PASS: 9216 traces / 144 summaries');
