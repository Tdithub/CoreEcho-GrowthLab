import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const paths=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const empty=Object.keys(process.env).length===6 && paths.every(k=>process.env[k]===process.cwd()) && fs.readdirSync('.').length===0;
const root=fs.mkdtempSync(base+'home-');
isolate(root,'H7');
process.on('exit',()=>{
  process.chdir(base);
  for(const p of [root+'/H7-inner',root+'/H7-outer',root]) fs.rmdirSync(p);
});
const {default:assert}=await import('node:assert/strict');
assert(empty);
assert.equal(process.cwd(),root+'/H7-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
for(const k of ['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR']) assert.equal(process.env[k],process.cwd());

function* decide(seed,first,interest,budget,policy){
  let value=seed==='weak'||seed==='strong'?0:null;
  const seek=seed!=='strong'||first!==value;
  const search=policy==='gap'?value===null:policy==='always'||seek||(policy==='explore'&&interest===1);
  if(!search) return value;
  let result=yield 'Q';
  budget--;
  if(result==='empty'&&budget>0){
    result=yield 'Q';
    budget--;
  }
  if(result===0||result===1) value=result;
  if((policy==='check'||policy==='explore')&&budget>=2&&value!==first){
    const second=yield 'P';
    const third=yield 'P';
    return Number(first+second+third>=2);
  }
  return value;
}

function simulate(seed,truth,feedback,book,interest,budget,policy){
  const agent=decide(seed,Number(feedback[0]),interest,budget,policy);
  let step=agent.next(),actions='',index=1;
  while(!step.done){
    assert(actions.length<budget);
    actions+=step.value;
    if(step.value==='P') step=agent.next(Number(feedback[index++]));
    else if(book==='miss') step=agent.next(actions==='Q'?'empty':truth);
    else step=agent.next(book==='same'?'duplicate':Number(book==='one'));
  }
  return {seed,truth,feedback,book,interest,budget,policy,actions,final:step.value};
}

const rows=[],keys=new Set(),counts={};
for(const seed of ['none','weak','strong','split']) for(const truth of [0,1])
for(let n=0;n<8;n++) for(const book of ['same','miss','zero','one'])
for(const interest of [0,1]) for(const budget of [1,3])
for(const policy of ['gap','seek','check','explore','always']){
  const feedback=n.toString(2).padStart(3,'0');
  const row=simulate(seed,truth,feedback,book,interest,budget,policy);
  const {actions,final}=row;
  const initial=['none','split'].includes(seed)?null:0;
  assert.match(actions,/^(?:Q|QQ|QPP)?$/);
  assert.equal(actions==='QQ',!!actions&&book==='miss'&&budget===3);
  if(actions==='QQ') assert.equal(final,truth);
  else if(actions==='QPP') assert.equal(final,Number(feedback.split('1').length>=3));
  else if(!actions||book==='same'||book==='miss') assert.equal(final,initial);
  else assert.equal(final,Number(book==='one'));
  counts[policy]=(counts[policy]??0)+Number(!!actions);
  keys.add(JSON.stringify(Object.values(row).slice(0,7)));
  rows.push(row);
}
assert.deepEqual(counts,{gap:512,seek:896,check:896,explore:960,always:1024});
assert.equal(rows.length,5120);
assert.equal(keys.size,5120);
console.error('H7: onlyIsolationPaths=true cwdEmpty=true envPaths=6 unique='+keys.size,counts);
console.log('[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]');
