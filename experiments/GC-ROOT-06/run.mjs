import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean)throw Error('expected isolated empty cwd');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'ROOT06');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base));
  assert.match(root.slice(base.length),/^home-[A-Za-z0-9]{6}$/);
  for(const p of [root+'/ROOT06-inner',root+'/ROOT06-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/ROOT06-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

function selector(policy){
  const groups=Array.from({length:3},()=>[0,1,2].map(()=>({wins:1,total:2})));
  const window=[];
  function update({c,k,hit},sign){
    const entry=groups[policy==='pool'?0:c][k];
    entry.wins+=sign*hit;
    entry.total+=sign;
  }
  return (c,j,e,receipt)=>{
    if(receipt){
      update(receipt,1);
      if(policy==='recent'){
        window.push(receipt);
        // Inclusive original rounds [t-64,t-4] span 61 receipts.
        if(window.length>61)update(window.shift(),-1);
      }
    }
    if(policy==='random'||e<48)return j;
    const scores=groups[policy==='pool'?0:c].map(a=>a.wins/a.total);
    return scores.indexOf(Math.max(...scores));
  };
}

function simulate(seed,shift,world,policy){
  let s=seed,pick='',ok='';
  const draw=()=>{s=(1664525*s+1013904223)>>>0;return s>>>24;};
  const choose=selector(policy),pending=[];
  for(let t=1;t<=384;t++){
    const u=draw(),v=draw(),w=draw(),r=[draw(),draw(),draw()],e=draw();
    const c=u%3,k=choose(c,w%3,e,t>4?pending.shift():null);
    const delta=+(world==='switch'&&t>=193&&t<=320);
    const g=(c+shift+delta)%3,y=v>>7;
    const threshold=world!=='blind'&&k===g?240:128;
    const answer=y ^ +(r[k]>=threshold),hit=+(answer===y);
    pending.push({c,k,hit});
    pick+=k;ok+=hit;
  }
  return {seed,shift,world,policy,pick,ok};
}

function check({seed,shift,world,policy,pick,ok}){
  assert.match(pick,/^[012]{384}$/);assert.match(ok,/^[01]{384}$/);
  let s=seed,success=0;
  const contexts=[];
  for(let i=0;i<384;i++){
    const a=[];
    for(let n=0;n<7;n++){
      s=(Math.imul(1664525,s)+1013904223)>>>0;
      a.push(Math.floor(s/16777216));
    }
    const c=a[0]%3;
    contexts.push(c);
    let best=a[2]%3;
    if(policy!=='random'&&a[6]>=48){
      const wins=[1,1,1],counts=[2,2,2];
      for(let h=policy==='recent'?Math.max(0,i-64):0;h<=i-4;h++){
        if(policy!=='pool'&&contexts[h]!==c)continue;
        counts[pick[h]]++;wins[pick[h]]+=Number(ok[h]);
      }
      best=0;
      for(let k=1;k<3;k++)if(wins[k]*counts[best]>wins[best]*counts[k])best=k;
    }
    assert.equal(+pick[i],best);
    const offset=world==='switch'&&i>=192&&i<320?1:0;
    const good=world!=='blind'&&(best+6-c-shift-offset)%3===0;
    const hit=Number(a[3+best]<(good?240:128));
    assert.equal(+ok[i],hit);success+=hit;
  }
  return success;
}

const rows=[],seen=new Set(),totals={};
for(let seed=1;seed<=32;seed++)for(let shift=0;shift<3;shift++)
for(const world of ['stable','switch','blind'])for(const policy of ['random','pool','local','recent']){
  const row=simulate(seed,shift,world,policy);
  const group=totals[world]??={};
  group[policy]=(group[policy]??0)+check(row);
  seen.add([seed,shift,world,policy].join(':'));rows.push(row);
}
assert.equal(rows.length,1152);assert.equal(seen.size,rows.length);
console.error('envPaths=6 cwdEmpty=true trajectories=1152 checks='+384*rows.length,totals);
console.log(JSON.stringify(rows));
