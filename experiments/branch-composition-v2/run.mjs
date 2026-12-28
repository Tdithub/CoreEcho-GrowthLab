import {isolate} from '../GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'grow2');

const op=[x=>(x+1)%64,x=>63-x,x=>x*3%64,x=>8*(x%8)+Math.floor(x/8)];
function output(code,r,x){
  const mid=op[code[1]](op[code[0]](x)), append=op[code[4]];
  if(r===0)return append(op[code[2]](mid));
  if(r===1)return append(op[code[3]](mid));
  return 64*append(op[code[2]](mid))+append(op[code[3]](mid));
}

// Index public hypotheses by demonstration, in path then suffix order.
function makeSelector(){
  const index=new Map();
  return function select(choice,r,x,u,demo,mode,attempt){
    const key=64*r+x;
    if(!index.has(key)){
      const buckets=new Map();
      for(let i=0;i<1024;i++){
        const code=i.toString(4).padStart(5,'0'), value=output(code,r,x);
        if(!buckets.has(value))buckets.set(value,[]);
        buckets.get(value).push(code);
      }
      index.set(key,buckets);
    }
    const matches=index.get(key).get(demo)??[];
    let pool=matches;
    if(mode!=='fresh'){
      const locked=matches.filter(c=>c.startsWith(choice));
      pool=mode==='lock'?locked:locked.concat(matches.filter(c=>!c.startsWith(choice)));
    }
    if(!pool.length)return [0,null,null,null];
    const first=pool[0], prediction=output(first,r,u), ok=attempt(prediction);
    const final=pool.find(c=>(output(c,r,u)===prediction)===ok);
    return [pool.length,first,Number(ok),final??null];
  };
}

function run(select){
  const rows=JSON.parse(fs.readFileSync(new URL('../branch-composition-v1/results.json',import.meta.url)))
    .filter(row=>row[2]==='split');
  assert.equal(rows.length,1616);
  const results=[];
  for(const [i,[target,start,,,choice]] of rows.entries()){
    assert.match(target,/^[0-3]{4}$/);
    assert.match(choice,/^[0-3]{4}$/);
    assert.ok(Number.isInteger(start)&&start>=0&&start<8);
    const x=8+start,u=16+start;
    for(let r=0;r<3;r++)for(let h=0;h<4;h++){
      const demo=output(target+h,r,x);
      for(const mode of ['lock','repair','fresh']){
        let trials=0;
        const decision=select(choice,r,x,u,demo,mode,prediction=>{
          assert.equal(++trials,1);
          return prediction===output(target+h,r,u);
        });
        assert.equal(trials,Number(decision[0]>0));
        results.push([i,r,h,mode,...decision]);
      }
    }
  }
  return results;
}
console.log(JSON.stringify(run(makeSelector())));
