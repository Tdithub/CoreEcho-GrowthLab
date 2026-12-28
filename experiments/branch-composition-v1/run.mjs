import {isolate} from '../GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);isolate(root,'grow1');
const {records}=JSON.parse(fs.readFileSync(new URL('../branch-composition-v0/results.json',import.meta.url)));
const paths=new Map(),ops=new Map();
for(const {id,path,steps} of records){
  if(!paths.has(path))paths.set(path,[]);
  paths.get(path)[steps[0]]={id,mid:steps[2],end:steps[3]};
  for(let j=0;j<3;j++)ops.set(path[j]+':'+steps[j],steps[j+1]);
}
assert.equal(ops.size,256);
const keys=[...paths.keys()].sort(),all=[],first=[],known=new Set();
for(const p of keys){
  const history=paths.get(p),tag=history.map(r=>r.end).join(',');
  for(let i=0;i<4;i++){
    const c={name:p+i,values:history.map(r=>64*r.end+ops.get(i+':'+r.mid))};
    all.push(c);if(!known.has(tag))first.push(c);
  }
  known.add(tag);
}
function learn(library,x,y,mode,attempt){
  let pool=library.filter(c=>c.values[x]===y),log=[];
  for(let j=1;j<=2&&mode!=='one'&&pool.length>1;j++){
    let at=(x+j)%64,best=0;
    if(mode==='split')for(let u=0;u<64;u++){
      const n=pool.filter(c=>c.values[u]===pool[0].values[u]).length;
      const score=Math.min(n,pool.length-n);
      if(score>best){best=score;at=u;}
    }
    if(mode==='split'&&!best)break;
    const c=pool[0],value=c.values[at],ok=attempt(at,value);
    log.push([at,c.name,value,ok]);
    pool=pool.filter(r=>(r.values[at]===value)===ok);
  }
  return [log,pool[0]?.name??null];
}
const cases=[],targets=new Set();
for(const target of all){
  const tag=target.values.join(',');if(targets.has(tag))continue;targets.add(tag);
  for(let x=0;x<8;x++)for(const mode of ['one','fixed','split','limited']){
    const [log,choice]=learn(mode==='limited'?first:all,x,target.values[x],mode==='limited'?'split':mode,(u,v)=>target.values[u]===v);
    cases.push([target.name,x,mode,log,choice]);
  }
}
console.log(JSON.stringify(cases));
