import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean) throw Error('Expected isolated empty launch directory');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'H9');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base) && /^home-[A-Za-z0-9]{6}$/.test(root.slice(base.length)));
  for(const p of [root+'/H9-inner',root+'/H9-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/H9-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

function* selector(policy){
  const recent=[[],[],[],[]],last=[];
  for(let t=0;t<32;t++){
    let a=t;
    if(t>=4){
      const oldest=last.indexOf(Math.min(...last));
      if(policy==='probe' && t%4===0 && t-last[oldest]>=8) a=oldest;
      else {
        const scores=recent.map(xs=>xs.reduce((x,y)=>x+y)/xs.length);
        const best=Math.max(...scores);
        a=best>0?scores.indexOf(best):-1;
      }
    }
    const net=yield a;
    if(a===-1) continue;
    last[a]=t;
    recent[a].push(net);
    if(recent[a].length>2) recent[a].shift();
  }
}
function simulate(history,world,policy,cost){
  const actions=[],feedback=[],agent=selector(policy);
  let step=agent.next();
  for(let t=0;t<32;t++){
    const a=step.value;
    let gross=2;
    if(t>=16 && world!=='flat') gross=a===1?5:world==='switch'?0:2;
    const net=a===-1?null:t<4?(history===a?2:-1):gross-cost;
    actions.push(a); feedback.push(net);
    step=a===-1?agent.next():agent.next(net);
  }
  assert(step.done);
  return {history,world,policy,cost,actions,feedback};
}
function check({history,world,policy,cost,actions,feedback}){
  assert.equal(actions.length,32); assert.equal(feedback.length,32);
  for(let t=0;t<32;t++){
    let expected=t;
    if(t>=4){
      const prefix=actions.slice(0,t);
      const ranked=[0,1,2,3].map(a=>{
        const i=prefix.lastIndexOf(a),j=prefix.slice(0,i).lastIndexOf(a);
        return {a,i,score:feedback[i]+feedback[j<0?i:j]};
      });
      const stale=ranked.filter(r=>r.i<=t-8).sort((a,b)=>a.i-b.i);
      const top=ranked.sort((a,b)=>b.score-a.score||a.a-b.a)[0];
      expected=policy==='probe' && [4,8,12,16,20,24,28].includes(t) && stale.length?stale[0].a:top.score>0?top.a:-1;
    }
    assert.equal(actions[t],expected);
    const gains=t<16?[2,2,2,2]:{flat:[2,2,2,2],switch:[0,5,0,0],hidden:[2,5,2,2]}[world];
    assert.equal(feedback[t],t<4?(t===history?2:-1):expected<0?null:gains[expected]-cost);
  }
}
const rows=[];
for(const h of [0,1,2,3]) for(const w of ['flat','switch','hidden'])
for(const p of ['greedy','probe']) for(const c of [1,3]) rows.push(simulate(h,w,p,c));
assert.equal(rows.length,48);
assert.equal(new Set(rows.map(r=>JSON.stringify(Object.values(r).slice(0,4)))).size,48);
rows.forEach(check);
console.error('H9: envPaths=6 cwdEmpty=true unique=48 checked=1536');
console.log('[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]');
