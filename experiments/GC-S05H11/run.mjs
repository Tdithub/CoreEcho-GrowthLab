import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean)throw Error('expected six isolated paths and empty cwd');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'H11');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert.equal(root.slice(0,-6),base+'home-');
  assert.match(root.slice(-6),/^[A-Za-z0-9]{6}$/);
  for(const p of [root+'/H11-inner',root+'/H11-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/H11-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

const tools=[0,1,2,3], points=[[0,0],[0,1],[1,0],[1,1]];
function experiences(k,b,phase,view){
  const rows=[];
  function add(x,z,a,id){
    const ok=a===(k+(x===b?0:1))%4;
    rows.push(view==='erase'&&!ok?[null,null,a,ok,id]:[x,z,a,ok,id]);
  }
  for(const a of tools)add(b,b,a,a);
  for(let i=0;i<6;i++)add(1-b,1-b,k,4);
  if(phase>=1)add(1-b,b,k,5);
  if(phase===2)add(1-b,b,(k+1)%4,6);
  return rows;
}
function learn(rows){
  const models=tools.map(a=>()=>a);
  for(const axis of [0,1])for(const lo of tools)for(const hi of tools)
    models.push(p=>p[axis]===0?lo:hi);
  assert.equal(models.length,36);
  const errors=models.map(f=>rows.filter(([x,z,a,ok])=>x!==null&&z!==null&&(f([x,z])===a)!==ok).length);
  const min=Math.min(...errors),best=models.filter((_,i)=>errors[i]===min);
  const pred=[],act=[];
  for(const p of points){
    const votes=[0,0,0,0];
    for(const f of best)votes[f(p)]++;
    pred.push(votes.indexOf(best.length));
    act.push(votes.indexOf(Math.max(...votes)));
  }
  return {fit:[min,best.length],pred,act,transfer:act.map(a=>3-a)};
}
function check({k,b,phase,view,fit,pred,act,transfer}){
  const erased=view==='erase';
  assert.deepEqual(fit,[0,(erased?[9,9,1]:[6,3,1])[phase]]);
  for(const [i,[x,z]] of points.entries()){
    const next=(k+1)%4, other=k===0?1:0;
    let consensus=-1,choice=k;
    if(phase===2)choice=consensus=x===b?k:next;
    else if(!erased&&phase===1){if(x===b)consensus=k;else choice=other;}
    else if(x===b&&z===b)consensus=k;
    else if(x!==b&&z!==b)choice=erased?k:other;
    assert.deepEqual([pred[i],act[i],3-transfer[i]],[consensus,choice,choice]);
  }
}
const out=[];
for(const k of tools)for(const b of [0,1])for(const mode of ['source','raw'])
for(const view of ['full','erase'])for(const phase of [0,1,2]){
  const raw=experiences(k,b,phase,view);
  const rows=mode==='source'?[...new Map(raw.map(r=>[r[4],r])).values()]:raw;
  assert.equal(rows.length,(mode==='source'?5:10)+phase);
  assert.equal(rows.filter(r=>r[0]!==null).length,view==='full'?rows.length:1+Number(phase===2));
  const row={k,b,mode,view,phase,...learn(rows)};
  check(row);out.push(row);
}
assert.equal(out.length,96);
assert.equal(new Set(out.map(r=>JSON.stringify(Object.values(r).slice(0,5)))).size,96);
console.error('H11: envPaths=6 cwdEmpty=true rows=96 points=384 passed');
console.log(JSON.stringify(out));
