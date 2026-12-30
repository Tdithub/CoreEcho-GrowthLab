import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of ['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'])assert.equal(process.env[k],root);
isolate(root,'change');

function history(){
  const {paths:ids,results}=JSON.parse(fs.readFileSync(new URL('../link-candidates/results.json',import.meta.url),'utf8'));
  const paths=ids.split(' ');
  assert.equal(paths.length,84);
  assert.equal(new Set(paths).size,84);
  for(const p of paths)assert.match(p,/^[0-3]{1,3}$/);
  const groups=results.filter(r=>r.seen.length===4).map(({seen,outputs})=>{
    const rows=outputs.map(line=>line.split(' ').map(Number));
    assert.equal(rows.length,4);
    for(const row of rows){
      assert.equal(row.length,paths.length);
      assert(row.every(y=>Number.isInteger(y)&&y>=0&&y<64));
    }
    return {seen,rows};
  });
  assert.deepEqual(groups.map(g=>g.seen),[[0,1,2,3],[0,17,34,51]]);
  return {paths,groups};
}

function propose(paths,{seen,rows}){
  const links=[];
  for(const [i,target] of paths.entries())for(const [j,source] of paths.entries()){
    if(i===j)continue;
    const differences=rows.map(row=>row[i]-row[j]);
    const delta=differences.find(d=>differences.filter(v=>v===d).length>=3);
    if(delta===undefined)continue;
    const index=differences.findIndex(d=>d!==delta);
    const kind=index>=0?'three':delta===0?'zero':'nonzero';
    const exception=index<0?null:Object.freeze([seen[index],differences[index]]);
    links.push(Object.freeze({source,target,delta,kind,exception}));
  }
  return Object.freeze(links);
}

function predict(delta,value){return value+delta;}

async function freezeTrials(){
  const {paths,groups}=history();
  const inputs=Array.from({length:64},(_,x)=>x).filter(x=>groups.every(g=>!g.seen.includes(x)));
  assert.equal(inputs.length,57);
  const sets=Object.freeze(groups.map(g=>propose(paths,g)));
  const {createCore}=await import('../../framework/core.mjs');
  const ops=[x=>(x+1)%64,x=>63-x,x=>(3*x)%64,x=>8*(x%8)+Math.floor(x/8)];
  const needed=new Set(sets.flat().map(l=>l.source));
  const observations=new Map();
  let acts=0,calls=0;
  for(const p of paths.filter(p=>needed.has(p))){
    observations.set(p,Object.freeze(inputs.map(input=>{
      const core=createCore({id:'change',skills:Object.keys(ops),maxDepth:3});
      const r=core.act({id:`${input}/${p}`,context:'source',input,path:[...p]},ops);
      assert.equal(r.met,null);
      assert.equal(r.ok,null);
      assert.equal(r.path.join(''),p);
      acts++;
      calls+=r.path.length;
      return r.output;
    })));
  }
  assert.equal(acts,needed.size*inputs.length);
  const trials=Object.freeze(sets.map(links=>Object.freeze(links.map(link=>{
    const copy=observations.get(link.source);
    const guesses=Object.freeze(copy.map(v=>predict(link.delta,v)));
    return Object.freeze({...link,copy,guesses});
  }))));
  return {paths,inputs,seen:groups.map(g=>g.seen),trials,acts,calls,observations};
}

function evaluate({paths,inputs,seen,trials,acts,calls,observations}){
  // Independent reference, built only after both groups have fixed their guesses.
  let referenceCalls=0;
  const targets=new Map(paths.map(p=>[p,inputs.map(input=>{
    let y=input;
    for(const step of p){
      if(step==='0')y=(y+1)&63;
      if(step==='1')y=63-y;
      if(step==='2')y=(y*3)&63;
      if(step==='3')y=((y&7)<<3)+(y>>3);
      referenceCalls++;
    }
    return y;
  })]));
  assert.equal(referenceCalls,57*228);
  for(const [p,row] of observations)assert.deepEqual(row,targets.get(p));
  const blank=()=>({cells:0,hits:0,copyHits:0,outside:0});
  function count(s,guess,copy,actual){
    s.cells++;
    if(guess===actual)s.hits++;
    if(copy===actual)s.copyHits++;
    if(guess<0||guess>63)s.outside++;
  }
  const missing=links=>paths.filter(p=>!links.some(l=>l.target===p));
  function score(links){
    const normal=blank(),changed=blank(),at8=blank(),changed8=blank(),other=blank();
    const whole=[],changedWhole=[],ledger=[];
    let hit=null,miss=null;
    for(const {source,target,delta,exception,guesses,copy} of links){
      const row=targets.get(target);
      const errors=[];
      let changedErrors=0;
      for(const [i,x] of inputs.entries()){
        const y=row[i],z=x===8?(y+1)%64:y,g=guesses[i],v=copy[i];
        count(normal,g,v,y);
        count(changed,g,v,z);
        count(x===8?at8:other,g,v,y);
        if(x===8)count(changed8,g,v,z);
        if(g!==z)changedErrors++;
        const example={source,target,delta,x,value:v,guess:g,actual:y};
        if(g===y)hit??=example;
        else {errors.push(x);miss??=example;}
      }
      if(!errors.length)whole.push(target);
      if(!changedErrors)changedWhole.push(target);
      ledger.push([source,target,delta,exception?.join('/')??'-',errors.length,errors[0]??'-',changedErrors].join(':'));
    }
    assert.equal(normal.cells,links.length*57);
    assert.equal(changed.hits,other.hits+changed8.hits);
    return {pairs:links.length,noCandidate:missing(links).length,normal,changed,at8,changed8,other,
      whole:whole.length,changedWhole:changedWhole.length,wholeTargets:[...new Set(whole)],
      changedWholeTargets:[...new Set(changedWhole)],hit,miss,ledger:ledger.join(' ')};
  }
  const groups=trials.map((links,i)=>{
    const select=k=>links.filter(l=>l.kind===k);
    const zero=score(select('zero')),nonzero=score(select('nonzero')),three=score(select('three'));
    const extra=missing(select('zero')).filter(p=>select('nonzero').some(l=>l.target===p));
    const sources=[...new Set(links.map(l=>l.source))];
    return {seen:seen[i],differences:paths.length*(paths.length-1)*4,
      actsIfAlone:sources.length*57,callsIfAlone:sources.reduce((sum,p)=>sum+57*p.length,0),
      logical:links.length*57,noCandidate:missing(links),noConstant:missing(links.filter(l=>l.kind!=='three')),
      extra,extraWhole:extra.filter(p=>nonzero.wholeTargets.includes(p)),
      extraChangedWhole:extra.filter(p=>nonzero.changedWholeTargets.includes(p)),zero,nonzero,three};
  });
  return {inputs,acts,calls,referenceCalls,logical:groups.reduce((sum,g)=>sum+g.logical,0),
    observations:[...observations].map(([p,row])=>`${p}:${row.join(' ')}`),groups};
}
process.stdout.write(JSON.stringify(evaluate(await freezeTrials()),null,2)+'\n');
