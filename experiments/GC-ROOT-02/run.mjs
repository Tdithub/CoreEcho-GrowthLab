import {isolate} from './offline.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const keys=['HOME','USERPROFILE','DSH_HOME','TMP','TEMP','TMPDIR'];
const clean=Object.keys(process.env).length===6 && keys.every(k=>process.env[k]===process.cwd()) && !fs.readdirSync('.').length;
if(!clean)throw Error('expected isolated empty cwd');
const root=fs.mkdtempSync(base+'home-');
isolate(root,'ROOT02');
const {default:assert}=await import('node:assert/strict');
process.on('exit',()=>{
  process.chdir(base);
  assert(root.startsWith(base));
  assert.match(root.slice(base.length),/^home-[A-Za-z0-9]{6}$/);
  for(const p of [root+'/ROOT02-inner',root+'/ROOT02-outer',root]){
    assert.equal(fs.realpathSync(p),p); fs.rmdirSync(p);
  }
});
assert(clean);
assert.equal(process.cwd(),root+'/ROOT02-inner');
assert.deepEqual(fs.readdirSync('.'),[]);
assert(keys.every(k=>process.env[k]===process.cwd()));

function predict(h,x){
  return h<0?0:((x>>>(2-Math.floor(h/2)))&1)^(h%2);
}
function choose(mode,[o,i,r,p],slot,memory,dirty,h){
  const missed=([x,y])=>predict(h,x)!==y;
  if(mode!=='flat'){
    if(slot)i+=missed(slot)?5:1;
    if(dirty)r+=memory.some(missed)?5:1;
    if(h>=0)p+=2;
  }
  const scores=[o,slot?i:-1,dirty?r:-1,p];
  return 'OIRP'[scores.indexOf(Math.max(...scores))];
}
function simulate(d,b,seed,mode){
  let s=seed,slot=null,dirty=false,h=-1;
  const draw=()=>((s=(1664525*s+1013904223)>>>0)>>>29);
  const memory=[],steps=[];
  for(let t=0;t<96;t++){
    const x=draw(),op=choose(mode,[draw(),draw(),draw(),draw()],slot,memory,dirty,h);
    const truth=()=>((x>>>(2-(d+Math.floor(t/32))%3))&1)^b;
    let action=-1,ok=-1;
    switch(op){
      case 'O': slot=[x,truth()];break;
      case 'P':
        action=predict(h,x);ok=+(action===truth());
        slot=mode==='blind'?null:[x,ok?action:1-action];break;
      case 'I':
        memory.push(slot);if(memory.length>6)memory.shift();
        slot=null;dirty=true;break;
      case 'R': {
        const hits=[0,1,2,3,4,5].map(k=>memory.filter(([u,y])=>predict(k,u)===y).length);
        h=hits.indexOf(Math.max(...hits));dirty=false;break;
      }
    }
    steps.push([x,op,action,ok,h]);
  }
  return {d,b,seed,mode,steps};
}

function check({d,b,seed,mode,steps}){
  let s=seed,h=-1,pending=null,lastI=-1,lastR=-1;
  const history=[];
  const value=(k,x)=>k<0?0:Number(x.toString(2).padStart(3,'0')[k>>1])^(k&1);
  const wrong=([u,y])=>value(h,u)!==y;
  assert.equal(steps.length,96);
  for(const [t,step] of steps.entries()){
    const [x,...raw]=Array.from({length:5},()=>{
      s=(Math.imul(s,1664525)+1013904223)>>>0;return Math.floor(s/2**29);
    });
    const recent=history.slice(-6);
    const bonuses=[0,pending&&wrong(pending)?5:1,recent.some(wrong)?5:1,h<0?0:2];
    let best=-1,op;
    for(const [j,key] of [...'OIRP'].entries()){
      if((key==='I'&&!pending)||(key==='R'&&lastI<=lastR))continue;
      const score=raw[j]+(mode==='flat'?0:bonuses[j]);
      if(score>best){best=score;op=key;}
    }
    const y=value(2*((d+(t<32?0:t<64?1:2))%3)+b,x);
    const a=op==='P'?value(h,x):-1;
    if(op==='I'){history.push(pending);pending=null;lastI=t;}
    else if(op==='R'){
      let loss=Infinity;
      for(let k=0;k<6;k++){
        const n=recent.reduce((sum,[u,v])=>sum+(value(k,u)!==v),0);
        if(n<loss){loss=n;h=k;}
      }
      lastR=t;
    }else pending=op==='P'&&mode==='blind'?null:[x,y];
    assert.deepEqual(step,[x,op,a,a<0?-1:+(a===y),h]);
  }
}
const out=[];
for(const d of [0,1,2])for(const b of [0,1])for(let seed=1;seed<=32;seed++)
for(const mode of ['live','flat','blind']){
  const row=simulate(d,b,seed,mode);check(row);out.push(row);
}
assert.equal(out.length,576);
assert.equal(new Set(out.map(({d,b,seed,mode})=>[d,b,seed,mode].join(':'))).size,576);
console.error('ROOT02: envPaths=6 cwdEmpty=true rows=576 checked=55296');
console.log(JSON.stringify(out));
