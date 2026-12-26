import os from 'node:os';import path from 'node:path';import fs from 'node:fs';import assert from 'node:assert/strict';
import {isolate} from './offline.mjs';
isolate(fs.mkdtempSync(path.join(os.tmpdir(),'gc05-')),'trial');
const {recall,act}=await import('./skill.mjs');
const train=[0,3,5,6,9,10,12,15],test=[1,2,4,7,8,11,13,14];
const label=(r,x)=>(Number(x.toString(2).padStart(4,'0')[3-Math.floor(r/2)])+r%2)%2;
const gates={opportunity:true,willing:true,permitted:true};
const tables={},lags={},schedule=[],example=[];
function shuffle(seed){
  let z=seed;return ()=>{const a=train.slice();for(let j=7;j>0;j--){z=(Math.imul(z,1664525)+1013904223)>>>0;const k=Math.floor((j+1)*z/4294967296);[a[k],a[j]]=[a[j],a[k]];}return a;};
}
function lesson(xs,r,context='a'){
  return xs.map((x,i)=>Object.freeze({context,x,action:i%2,feedback:label(r,x)===i%2}));
}
function evaluate(name,log,truth,opts={},permission=gates){
  const m=recall(log,opts);
  const s=tables[name]??={correct:0,wrong:0,unknown:0,withheld:0,latentCorrect:0};
  for(const x of test){
    const a=act(m.rule,x,permission);const target=label(truth,x);
    if(a.prediction===target)s.latentCorrect++;
    if(a.action===null)s[a.prediction===null?'unknown':'withheld']++;
    else s[a.action===target?'correct':'wrong']++;
  }
  return m;
}
function recover(name,log,truth,lessons,record){
  const trajectory=Array.from({length:9},(_,i)=>recall(log.concat(lessons.slice(0,i))).rule);
  // The evaluator, never the learner, checks sustained correctness through the end.
  const lag=trajectory.findIndex((_,i)=>trajectory.slice(i).every(r=>r===truth));
  assert.ok(lag>=0);(lags[name]??=Array(9).fill(0))[lag]++;
  if(record)example.push({name,truth,trajectory,lag});
  return lag;
}
const paired={};
function compare(name,lag,fresh){
 const s=paired[name]??={faster:0,equal:0,slower:0};s[lag<fresh?'faster':lag===fresh?'equal':'slower']++;
}
for(let seed=1;seed<=64;seed++){
 const draw=shuffle(seed*7919),xs=draw(),ys=draw(),zs=draw();schedule.push([xs,ys,zs]);
 for(const r of [0,1,2,3,4,5,6,7]){
  const a=lesson(xs,r),b=lesson(ys,r^1,'b'),before=JSON.stringify(a);
  const split=a.concat(b.slice(0,6)),full=a.concat(b);
  evaluate('repeat',lesson(Array(8).fill(xs[0]),r),r);
  const base=evaluate('varied',a,r);assert.equal(base.rule,r);
  // A date label is deliberately outside the learner. No intervening inputs are made.
  assert.deepEqual(evaluate('idle',JSON.parse(before),r),base);
  for(const k of [1,2,3,4,6,8])evaluate('scan'+k,a,r,{limit:k});
  evaluate('compete6',split,r);evaluate('compete8',full,r);
  evaluate('mixed',full,r,{filter:false});evaluate('mixedWide',full,r,{filter:false,limit:16});
  evaluate('indexed',full,r,{indexed:true});evaluate('wide',full,r,{limit:16});
  evaluate('changed',a,r^1);evaluate('newFeature',a,(r+2)%8);
  for(const k of Object.keys(gates))evaluate(k+'Off',a,r,{}, {...gates,[k]:false});
  assert.equal(JSON.stringify(a),before);
  const include=seed===1&&r===2;const lessons=lesson(zs,r);
  const fresh=recover('new',[],r,lessons,include);
  const warm=recover('retained2',split,r,lessons,include);
  compare('retained2',warm,fresh);
  // Follow-up: same last two A cases, at the back rather than the front of the scan window.
  const moved=a.slice(0,6).concat(b.slice(0,6),a.slice(6));
  assert.deepEqual(recall(moved),recall(split));
  compare('moved2',recover('moved2',moved,r,lessons,include),fresh);
  // A cue reads two archive records; charge this retrieval separately from new practice.
  const cued=full.filter(e=>e.context==='a').slice(-2);
  compare('cue2',recover('cue2',cued,r,lessons,include),fresh);
  compare('staleCue2',recover('staleCue2',cued,r^1,lesson(zs,r^1),include),fresh);
  assert.equal(recover('evicted',full,r,lessons,include),fresh);
  compare('stale',recover('stale',a,r^1,lesson(zs,r^1),include),fresh);
  recover('staleNewFeature',a,(r+2)%8,lesson(zs,(r+2)%8),include);
  for(const n of [0,1,2,4,8])evaluate('recheck'+n,a.concat(lesson(zs.slice(0,n),r^1)),r^1);
 }
}
for(const s of Object.values(tables))assert.equal(s.correct+s.wrong+s.unknown+s.withheld,4096);
for(const k of ['varied','idle','indexed','wide','recheck8'])assert.equal(tables[k].correct,4096);
for(const k of ['repeat','compete8'])assert.equal(tables[k].unknown,4096);
for(const k of ['mixed','changed'])assert.equal(tables[k].wrong,4096);
for(const k of Object.keys(gates)){assert.equal(tables[k+'Off'].withheld,4096);assert.equal(tables[k+'Off'].latentCorrect,4096);}
console.log(JSON.stringify({tables,lags,paired,example,schedule},null,2));
