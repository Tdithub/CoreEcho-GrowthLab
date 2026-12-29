import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'quiet');
const {restoreCore}=await import('../../framework/core.mjs');
const archive=JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url),'utf8'));
const target={context:'palette',input:0x8e4895,path:['b']};
const old={context:'palette',input:0xf44258,path:['a']};
const key=q=>JSON.stringify([q.context,q.input,q.path]);

// Researcher-supplied operation, not a learned preference or a core feature.
function revisit(core,rounds,split){
  const links=new Map();
  for(let i=0;i<rounds;i++)for(const row of core.associate({ok:null})){
    if(!split)continue;
    row.path.forEach((skill,j)=>{
      const k=key({context:row.context,input:row.steps[j],path:[skill]});
      if(!links.has(k))links.set(k,new Map());
      const sources=links.get(k);
      if(!sources.has(row.id))sources.set(row.id,new Set());
      sources.get(row.id).add(row.steps[j+1]);
    });
  }
  return q=>{
    const origins=links.get(key(q))??new Map();
    const values=new Set([...origins.values()].flatMap(group=>[...group]));
    return {sources:[...origins.keys()],candidate:values.size===1?[...values][0]:null};
  };
}
for(const name of ['initial','continued']){
  const saved=JSON.stringify(archive[name]);
  for(const [mode,n,split] of [['idle',0,false],['recall',10,false],['parts',1,true],['parts',10,true]]){
    const c=restoreCore(saved),before=c.snapshot();
    const lookup=revisit(c,n,split),part=lookup(target);
    assert.equal(c.expect(target).status,'unknown');
    assert.deepEqual(part,split?{sources:['both'],candidate:0xc7a1bf}:{sources:[],candidate:null});
    assert.equal(lookup({...target,context:'other'}).candidate,null);
    assert.equal(c.expect(old).status,name==='initial'?'known':'conflict');
    if(name==='continued')assert.equal(lookup(old).candidate,null);
    assert.equal(c.snapshot(),before);
    assert.deepEqual(JSON.parse(before),archive[name]);
    console.log(JSON.stringify({name,mode,n,part,original:c.expect(old).status}));
  }
}

// Only now run an external test in two separate copies. No test result enters recall.
for(const weight of [1,3]){
  const c=restoreCore(JSON.stringify(archive.initial));
  const guess=revisit(c,1,true)(target).candidate;
  const b=x=>[16,8,0].reduce((sum,s)=>sum+Math.round((((x>>s)&255)+weight*((0xfff9e9>>s)&255))/(1+weight))*2**s,0);
  const result=c.act({...target,id:'probe'},{b});
  assert.equal(result.expected,null);
  assert.equal(result.met,null);
  assert.equal(result.output===guess,weight===1);
  console.log(JSON.stringify({weight,guess,actual:result.output,match:result.output===guess}));
}
