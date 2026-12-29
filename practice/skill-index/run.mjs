import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
isolate(root,'skill-index');

const ops=[x=>(x+1)%64,x=>63-x,x=>3*x%64,x=>8*(x%8)+Math.floor(x/8)];
function apply(path,x){
  for(const digit of path)x=ops[digit](x);
  return x;
}

function load(){
  const read=name=>JSON.parse(fs.readFileSync(new URL(`../${name}/results.json`,import.meta.url)));
  const archives=Array.from({length:8},()=>({records:[],probes:new Set()}));
  for(const [p,s,first,again] of read('skill-bud')){
    const {records}=archives[s];
    assert.equal(p,records.length.toString(4).padStart(3,'0'));
    const attempts=[first,again].flatMap(([log],i)=>{
      const input=s+8*(i+1);
      return log.map(([path,ok])=>({input,path,output:apply(path,input),ok}));
    });
    records.push({demo:[s,apply(p,s)],attempts});
  }
  for(const [,s,mode,[path,ok]] of read('skill-return')){
    if(mode==='same'&&ok===true)archives[s].probes.add(path);
  }
  return archives;
}

function explains(path,{demo:[x,y],attempts}){
  return apply(path,x)===y && attempts.every(({input,output,ok})=>
    (apply(path,input)===output)===ok);
}

function buildIndex(s,records){
  assert.equal(records.length,64);
  const byOutput=new Map(),bySkill=new Map();
  function post(index,key,id){
    if(!index.has(key))index.set(key,[]);
    index.get(key).push(id);
  }
  for(let id=records.length-1;id>=0;id--){
    const record=records[id];
    const latest=record.attempts.findLast(a=>a.ok);
    if(latest&&explains(latest.path,record))continue;
    post(byOutput,record.demo[1],id);
    const used=new Set(record.attempts.map(a=>a.path).join(''));
    for(const skill of used)post(bySkill,skill,id);
  }
  return path=>{
    const shared=new Set();
    for(const skill of new Set(path))for(const id of bySkill.get(skill)??[])shared.add(id);
    // Skill overlap changes priority only; retain all other output matches.
    const priority=[],rest=[];
    for(const id of byOutput.get(apply(path,s))??[])(shared.has(id)?priority:rest).push(id);
    const inspected=priority.concat(rest);
    const compatible=inspected.filter(id=>explains(path,records[id]));
    return [s,path,shared.size,inspected,compatible];
  };
}

const rows=[];
for(const [s,{records,probes}] of load().entries()){
  const lookup=buildIndex(s,records);
  for(const path of [...probes].sort())rows.push(lookup(path));
}
assert.equal(rows.length,344);
console.log(JSON.stringify(rows));
