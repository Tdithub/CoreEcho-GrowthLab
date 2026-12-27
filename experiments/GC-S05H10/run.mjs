import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean) throw Error('Expected isolated launch');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'H10');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base));
  assert.match(root.slice(base.length),/^home-[A-Za-z0-9]{6}$/);
  for(const p of [root+'/H10-inner',root+'/H10-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/H10-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

function selector(policy){
  let pending=-1, winner=-1, attempts=0, last=-1;
  const tried=new Set();
  return (t,cue,previousNet)=>{
    if(previousNet>0) winner=last;
    if(policy!=='clock' && cue>=0) pending=cue;
    if(t%3!==2) return -1;
    if(winner>=0) return winner;
    if(attempts===2) return -1;
    if(pending>=0){last=pending; pending=-1;}
    else if(policy!=='cue' && (t===5 || t===11)) last=[0,1,2,3].find(i=>!tried.has(i));
    else return -1;
    attempts++; tried.add(last);
    return last;
  };
}
function simulate(target,onset,cost,world,policy){
  const cues=[],actions=[],feedback=[],choose=selector(policy);
  for(let t=0;t<12;t++){
    const cue=t!==onset || world==='silent' ? -1 : world==='wrong' ? (target+1)%4 : target;
    const a=choose(t,cue,feedback.at(-1));
    const gross=world!=='sham' && t>=onset && a===target ? 5 : 0;
    cues.push(cue); actions.push(a); feedback.push(a<0 ? null : gross-cost);
  }
  return {target,onset,cost,world,policy,cues,actions,feedback};
}
function check({target,onset,cost,world,policy,cues,actions,feedback}){
  const signal={hit:target,wrong:[1,2,3,0][target],silent:-1,sham:target}[world];
  for(const xs of [cues,actions,feedback]) assert.equal(xs.length,12);
  for(let t=0;t<12;t++){
    assert.equal(cues[t],t===onset?signal:-1);
    const prior=actions.slice(0,t).filter(a=>a!==-1);
    const success=feedback.slice(0,t).findIndex(x=>x>0);
    let expected=-1;
    if([2,5,8,11].includes(t)){
      if(success>=0) expected=actions[success];
      else if(prior.length<2){
        if(policy!=='clock' && t===onset+1 && signal!==-1) expected=signal;
        else if(policy!=='cue' && [5,11].includes(t)) expected=prior.includes(0)?1:0;
      }
    }
    assert.equal(actions[t],expected);
    const win=expected===target && t>onset && ['hit','wrong','silent'].includes(world);
    assert.equal(feedback[t],expected===-1?null:win?5-cost:-cost);
  }
}
const rows=[];
for(const target of [0,1,2,3]) for(const onset of [1,4,7]) for(const cost of [1,3])
for(const world of ['hit','wrong','silent','sham']) for(const policy of ['clock','cue','mix'])
  rows.push(simulate(target,onset,cost,world,policy));
assert.equal(rows.length,288);
assert.equal(new Set(rows.map(r=>JSON.stringify(Object.values(r).slice(0,5)))).size,288);
rows.forEach(check);
console.error('H10: envPaths=6 cwdEmpty=true unique=288 checked=3456');
console.log('[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]');
