import {isolate} from './offline.mjs';
import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'s05f');
const {skill,schedule}=await import('./policy.mjs');
const {default:assert}=await import('node:assert/strict');
const {createHash}=await import('node:crypto');
const digest=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const modes=['block','even','adapt','cue'];
const cases={stable:0,random:Infinity,late12:12,late32:32,late46:46,late56:56,decoy:46};
const seeds=64,report={},traces=[],records=[];
function deck(seed){
  let z=seed*7919;
  const draw=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/2**32);};
  const xs=Array.from({length:128},(_,i)=>i);
  for(let i=127;i;i--){const j=draw(i+1);[xs[i],xs[j]]=[xs[j],xs[i]];}
  assert.equal(new Set(xs).size,128);
  return {xs,key:draw(4),noise:xs.map(()=>draw(2)),jitter:draw(4),falseAt:10+draw(10)};
}
function score(model,test){
  const s={correct:0,wrong:0,abstain:0};
  for(const [x,y] of test)s[model===null?'abstain':((x>>model)&1)===y?'correct':'wrong']++;
  return s;
}
function train(mode,slots,stop){
  const choose=schedule(mode),a=skill(),log=[];
  let cash=24;
  for(let t=0;t<64;t++){
    const [x,y,signal]=slots[t];
    const act=choose(t,cash,a.state(),signal,stop!=='deny',stop==='quit'&&t===10);
    if(stop==='deny'||(stop==='quit'&&t>=10))assert.equal(act,'pause');
    if(act!=='pause'){assert(cash>0);cash--;a.observe(x,y);}
    log.push([act,a.state().model]);
  }
  return log;
}
function mainTrial(d,world,mode,stop,flip){
  const change=cases[world];
  const label=(x,t)=>t<change?d.noise[t]:(x>>d.key)&1;
  const test=d.xs.slice(64).map((x,i)=>[x,label(x,i+64)^flip]);
  const slots=d.xs.slice(0,64).map((x,t)=>[x,label(x,t),world==='decoy'||world==='random'||world==='stable'?
    t===d.falseAt:t===change+d.jitter]);
  const log=train(mode,slots,stop),model=log.at(-1)[1];
  const paid=log.map(([a],i)=>a==='pause'?-1:i).filter(t=>t>=0);
  const active=paid.filter(t=>t>=change);
  const recovery=change>0&&change<64&&!stop;
  // First point with six paid post-change observations and no later loss of the right rule.
  const first=recovery?active.slice(5).find(t=>log.slice(t).every(([,m])=>m===d.key)):undefined;
  const count=act=>log.filter(([a])=>a===act).length;
  return {log,metrics:{...score(model,test),practice:count('practice'),probe:count('probe'),cuePractice:count('cuePractice'),
    pause:count('pause'),cost:paid.length,last16:paid.filter(t=>t>=48).length,
    ...(recovery?{unrecovered:Number(first===undefined),delaySum:first===undefined?0:first-change+1}:{})},
    trace:{signals:slots.flatMap((r,t)=>r[2]?[t]:[]),paid,models:log.flatMap((r,t)=>!t||r[1]!==log[t-1][1]?[[t,r[1]]]:[])}};
}
function add(group,mode,seed,metrics,trace){
  const s=(report[group]??={})[mode]??={};
  for(const [k,v] of Object.entries(metrics))s[k]=(s[k]??0)+v;
  records.push({group,mode,seed,...metrics,hash:digest(trace),...(trace.paid?{paid:trace.paid}:{})});
  if(seed===1)traces.push({group,mode,...trace});
}
for(let seed=1;seed<=seeds;seed++){
  const d=deck(seed);
  for(const [group,world,stop] of [...Object.keys(cases).map(w=>[w,w,null]),['deny','decoy','deny'],['quit','decoy','quit']]){
    for(const mode of modes){
      const r=mainTrial(d,world,mode,stop,0),f=mainTrial(d,world,mode,stop,1);
      assert.deepEqual(r.log,f.log);assert.equal(r.metrics.correct,f.metrics.wrong);assert.equal(r.metrics.wrong,f.metrics.correct);
      add(group,mode,seed,r.metrics,r.trace);
    }
  }
  const test=k=>d.xs.slice(64).map(x=>[x,(x>>k)&1]);
  // Matched interruption, no training while interrupted, four new slots on return.
  for(const mode of ['save','clear']){
    let a=skill();const paid=[0,1,2,3,4,5,6,7,60,61,62,63];
    for(const t of paid){
      if(t===60){const snapshot=a.save();a=skill();if(mode==='save')a.load(snapshot);}
      const x=d.xs[t];a.observe(x,(x>>d.key)&1);
    }
    const model=a.state().model;
    add('interrupt',mode,seed,{...score(model,test(d.key)),cost:paid.length,pause:64-paid.length},{paid,model});
  }
  // Familiar prior is supplied; the competitor is a different rule on a separate task.
  for(const drift of [false,true])for(const mode of ['allNew','split','allOld']){
    const oldKey=(d.key+1)%4,actual=drift?(d.key+2)%4:oldKey;
    const old=skill(oldKey),fresh=skill(),which=[];
    for(let j=0;j<12;j++){
      const t=Math.floor((j+1)*64/12)-1,x=d.xs[t];
      const familiar=mode==='allOld'||(mode==='split'&&j%2===0);
      (familiar?old:fresh).observe(x,(x>>(familiar?actual:d.key))&1);
      which.push([t,familiar?'old':'new']);
    }
    const oldModel=old.state().model,newModel=fresh.state().model;
    const o=score(oldModel,test(actual)),n=score(newModel,test(d.key));
    const oldCost=which.filter(r=>r[1]==='old').length;
    add(drift?'competeDrift':'competeStable',mode,seed,{cost:12,oldCost,newCost:12-oldCost,
      oldCorrect:o.correct,oldWrong:o.wrong,oldAbstain:o.abstain,newCorrect:n.correct,newWrong:n.wrong,newAbstain:n.abstain},
      {which,oldModel,newModel});
  }
}
for(const mode of modes.slice(0,3))assert.deepEqual(report.late46[mode],report.decoy[mode]);
for(const rows of Object.values(report))for(const s of Object.values(rows)){
  if('correct' in s)s.coverage=(s.correct+s.wrong)/4096;
  if('unrecovered' in s)s.meanDelay=s.unrecovered===64?null:s.delaySum/(64-s.unrecovered);
}
console.log(JSON.stringify({report,traces,records}));
