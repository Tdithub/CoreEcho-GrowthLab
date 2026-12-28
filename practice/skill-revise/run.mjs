import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'skill-revise');

const digits='0123';
const ops=[x=>(x+1)%64,x=>63-x,x=>3*x%64,x=>8*(x%8)+Math.floor(x/8)];
function evaluate(path,x){
  for(const digit of path)x=ops[digit](x);
  return x;
}
const all=[];
for(let size=1;size<=4;size++){
  for(let n=0;n<4**size;n++)all.push(n.toString(4).padStart(size,'0'));
}

function neighbors(path){
  const edits=new Set();
  for(let i=0;i<=path.length;i++){
    const left=path.slice(0,i),right=path.slice(i);
    if(path.length<4)for(const d of digits)edits.add(left+d+right);
    if(!right)continue;
    if(path.length>1)edits.add(left+right.slice(1));
    for(const d of digits)if(d!==right[0])edits.add(left+d+right.slice(1));
  }
  return [...edits].sort((a,b)=>a.length-b.length||(a<b?-1:a>b?1:0));
}

function order(parents,edit){
  const candidates=new Set(digits);
  for(const parent of parents){
    if(edit){
      candidates.add(parent);
      for(const path of neighbors(parent))candidates.add(path);
    }else if(parent.length<4){
      for(const d of digits)candidates.add(parent+d);
    }
  }
  for(const path of all)candidates.add(path);
  assert.equal(candidates.size,340);
  return candidates;
}

function search(candidates,examples,input,feedback){
  const attempts=[];
  let checked=0,calls=0;
  function run(path,x){
    calls+=path.length;
    return evaluate(path,x);
  }
  for(const path of candidates){
    checked++;
    if(!examples.every(([x,y])=>run(path,x)===y))continue;
    const ok=feedback(run(path,input));
    attempts.push([path,ok]);
    if(ok||attempts.length===2)break;
  }
  assert.ok(attempts.length>=1&&attempts.length<=2);
  return [attempts,checked,calls];
}

function experiment(){
  const source=JSON.parse(fs.readFileSync(new URL('../skill-bud/results.json',import.meta.url)));
  assert.equal(source.length,512);
  return source.map(([p,s,first,again],i)=>{
    assert.equal(p,Math.floor(i/8).toString(4).padStart(3,'0'));
    assert.equal(s,i%8);
    const parents=new Set();
    for(const [attempts] of [again,first]){
      const last=attempts.at(-1);
      if(last?.[1]===true)parents.add(last[0]);
    }
    const baseline=order(parents,false),edit=order(parents,true);
    const a=String(s%4),j=String((Number(p[1])+1+s%3)%4);
    const targets=[p+a,a+p,p[0]+a+p.slice(1),p[0]+j+p[2],p[0]+p[2],
      [...p].map(d=>(Number(d)+1)%4).join('')];
    return [p,s,targets.map(code=>{
      const examples=[s+24,s+32].map(x=>[x,evaluate(code,x)]);
      const input=s+40,expected=evaluate(code,input);
      const feedback=y=>y===expected;
      return [code,search(baseline,examples,input,feedback),search(edit,examples,input,feedback)];
    })];
  });
}
console.log(JSON.stringify(experiment()));
