import {isolate} from './offline.mjs';
import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'s05f2');
const {learner}=await import('./policy.mjs');
const {default:assert}=await import('node:assert/strict');
const modes=['ignore','burst','verify','floor'];
const records=[],report={};
function deck(seed){
  let z=seed*7919;
  const draw=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/2**32);};
  const xs=Array.from({length:128},(_,i)=>i);
  for(let i=127;i;i--){const j=draw(i+1);[xs[i],xs[j]]=[xs[j],xs[i]];}
  assert.equal(new Set(xs).size,128);
  return {xs,key:draw(4),noise:xs.map(()=>draw(2)),jitter:draw(4),falseAt:10+draw(10)};
}
function train(mode,budget,cue,access,slots){
  const a=learner(mode),models=[];let cash=budget,actions='';
  for(let t=0;t<64;t++){
    const action=a.choose(t,cash,cue===t,access!=='deny',access==='quit'&&t===10);
    if(access==='deny'||(access==='quit'&&t>=10))assert.equal(action,'-');
    if(action!=='-'){
      assert(--cash>=0);a.observe(action,...slots[t]);
    }
    if((mode==='floor'||mode==='ignore')&&t<48)assert(cash>=8);
    actions+=action;models.push(a.model());
  }
  return {actions,models,verdict:a.verdict()};
}
function trial(d,change,cue,mode,budget,access,flip){
  const rows=d.xs.map((x,t)=>[x,(t<change?d.noise[t]:(x>>d.key)&1)^(t>=64?flip:0)]);
  const {actions,models,verdict}=train(mode,budget,cue,access,rows.slice(0,64));
  const model=models.at(-1);let correct=0,wrong=0,abstain=0;
  for(const [x,y] of rows.slice(64)){
    if(model===null)abstain++;else if(((x>>model)&1)===y)correct++;else wrong++;
  }
  const count=k=>actions.split(k).length-1;
  const metrics={correct,wrong,abstain,cost:64-count('-'),pause:count('-'),practice:count('P'),retry:count('R'),
    burst:count('B'),validate:count('V'),append:count('A'),last16:actions.slice(48).replaceAll('-','').length,
    passed:+(verdict==='pass'),rejected:+(verdict==='reject'),blocked:+(verdict==='blocked'),partial:+(verdict==='partial'),
    appended:+actions.includes('A')};
  if(change>0&&change<64&&!access){
    const paid=Array.from(actions,(a,t)=>a!=='-'&&t>=change?t:-1).filter(t=>t>=0);
    const start=paid.slice(5).find(t=>models.slice(t).every(m=>m===d.key));
    metrics.unrecovered=+(start===undefined);metrics.delaySum=start===undefined?0:start-change+1;
  }
  return {actions,model,verdict,metrics};
}
for(const budget of [16,24])for(let seed=1;seed<=64;seed++){
  const d=deck(seed);
  for(const change of [0,Infinity,12,32,46,56]){
    const name=change===0?'stable':change===Infinity?'random':`late${change}`;
    const signals={miss:-1,false:change===12?4+d.jitter:d.falseAt};
    if(change>0&&change<64)signals.timely=change+d.jitter;
    if(change===46)Object.assign(signals,{deny:d.falseAt,quit:d.falseAt});
    const baseline={};
    for(const [kind,cue] of Object.entries(signals))for(const mode of modes){
      const access=['deny','quit'].includes(kind)?kind:null;
      const args=[d,change,cue,mode,budget,access];
      const r=trial(...args,0),f=trial(...args,1);
      assert.equal(r.actions,f.actions);assert.equal(r.model,f.model);assert.equal(r.verdict,f.verdict);
      assert.equal(r.metrics.correct,f.metrics.wrong);assert.equal(r.metrics.wrong,f.metrics.correct);
      if(kind==='miss'&&mode==='ignore')baseline.actions=r.actions;
      if(!access&&(mode==='ignore'||kind==='miss'))assert.equal(r.actions,baseline.actions);
      const group=`${budget}/${name}/${kind}`;
      const s=(report[group]??={})[mode]??={};
      for(const [k,v] of Object.entries(r.metrics))s[k]=(s[k]??0)+v;
      records.push({group,mode,seed,cue,actions:r.actions,model:r.model,verdict:r.verdict});
    }
  }
}
for(const ms of Object.values(report))for(const s of Object.values(ms)){
  s.coverage=(s.correct+s.wrong)/4096;
  if('unrecovered'in s)s.meanDelay=s.unrecovered===64?null:s.delaySum/(64-s.unrecovered);
}
console.log(JSON.stringify({report,records}));
