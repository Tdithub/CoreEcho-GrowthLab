import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean)throw Error('expected isolated empty cwd');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'ROOT01');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base));
  assert.match(root.slice(base.length),/^home-[A-Za-z0-9]{6}$/);
  for(const p of [root+'/ROOT01-inner',root+'/ROOT01-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/ROOT01-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

const train=['000','011','101','110'], test=['001','010','100','111'];
function permutations(xs){
  return xs.length?xs.flatMap(x=>permutations(xs.filter(y=>y!==x)).map(rest=>[x,...rest])):[[]];
}
function predict(memory,x,mode){
  const scores=[0,0,0];
  for(let i=0;i<memory.length;i++)for(let j=0;j<i;j++){
    const [u,a]=memory[i], [v,b]=memory[j];
    for(let k=0;k<3;k++)if(u[k]!==v[k])scores[k]+=a===b?-1:1;
  }
  const bit=mode==='exact'?-1:mode==='fixed'?0:scores.indexOf(Math.max(...scores));
  for(let i=memory.length-1;i>=0;i--){
    const [prev,a]=memory[i];
    if(bit===-1?prev===x:prev[bit]===x[bit])return [bit,a,true];
  }
  return [bit,0,false];
}
function simulate(d,b,order,mode){
  const truth=x=>Number(x[d])^b;
  const memory=[[order[0],truth(order[0])]];
  function step(x,practice){
    const [bit,a,match]=predict(memory,x,mode);
    const ok=a===truth(x);
    const write=practice && mode!=='blind' && (!ok||!match);
    if(write)memory.push([x,ok?a:1-a]);
    return [bit,a,+ok,+write];
  }
  const steps=order.slice(1).map(x=>step(x,true));
  Object.freeze(memory);
  for(const x of test)steps.push(step(x,false));
  return {d,b,order,mode,steps};
}
function check({d,b,order,mode,steps}){
  const label=x=>x[d]===String(b)?0:1;
  const seen=[order[0]], scores=[0,0,0];
  assert.equal(steps.length,7);
  for(const [i,x] of [...order.slice(1),...test].entries()){
    const k=mode==='exact'?-1:mode==='live'?[0,1,2].sort((a,b)=>scores[b]-scores[a]||a-b)[0]:0;
    const matches=seen.filter(y=>k<0?x===y:x[k]===y[k]);
    const a=matches.length?label(matches.at(-1)):0;
    const ok=+(a===label(x));
    const write=+(i<3 && mode!=='blind' && (!matches.length||!ok));
    assert.deepEqual(steps[i],[k,a,ok,write]);
    if(write){
      for(const y of seen)for(let j=0;j<3;j++)if(x[j]!==y[j])scores[j]+=x[d]===y[d]?-1:1;
      seen.push(x);
    }
  }
}
const out=[],orders=permutations(train);
assert.equal(orders.length,24);
for(const d of [0,1,2])for(const b of [0,1])for(const order of orders)
for(const mode of ['live','blind','fixed','exact']){
  const row=simulate(d,b,order,mode);
  check(row);out.push(row);
}
assert.equal(out.length,576);
assert.equal(new Set(out.map(({d,b,order,mode})=>[d,b,...order,mode].join(':'))).size,576);
console.error('ROOT01: envPaths=6 cwdEmpty=true rows=576 checked=4032');
console.log(JSON.stringify(out));
