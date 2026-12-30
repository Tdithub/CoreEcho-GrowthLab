import assert from 'node:assert/strict';
import fs from 'node:fs';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMPDIR TEMP TMP'.split(' '))assert.equal(process.env[k],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'dots');
const {createCore,restoreCore}=await import('../../framework/core.mjs');

// Only the two grid strings and opaque symbols reach the comparison.
function nearest(examples,grid){
  let best=Infinity, answer=null;
  for(const {pattern,symbol} of examples){
    let distance=0;
    for(let i=0;i<9;i++)if((pattern[i]==='.')!==(grid[i]==='.'))distance++;
    if(distance<best){best=distance;answer=symbol;}
    else if(distance===best&&answer!==symbol)answer=null;
  }
  return answer;
}

function recover(snapshot){
  const core=restoreCore(snapshot);
  assert.equal(core.snapshot(),snapshot);
  assert.deepEqual(JSON.parse(snapshot).events,[]);
  const examples=[], originals=[];
  for(const row of core.traces()){
    assert.deepEqual(core.fragment(row.id),row);
    assert.equal(core.result(row.id),null);
    if(row.context==='seen'||row.context==='moved')continue;
    assert.ok(['original','inherit','correct','supply','fixed'].includes(row.context));
    const [image,source]=row.refs.map(id=>core.fragment(id));
    const derived=row.context==='inherit';
    assert.equal(image.context,derived?'moved':'seen');
    assert.match(image.content,/^[.R]{9}$/);
    assert.deepEqual(row.needs,[row.refs]);
    if(derived){
      assert.equal(source.context,'original');
      assert.equal(source.content,row.content);
      assert.deepEqual(image.refs,source.refs);
    }else{
      assert.equal(row.refs.length,1);
      assert.deepEqual(image.refs,[]);
    }
    const pair=Object.freeze({pattern:image.content,symbol:row.content});
    examples.push(pair);
    if(row.context==='original')originals.push(pair);
  }
  assert.equal(core.snapshot(),snapshot);
  return {examples:Object.freeze(examples),originals:Object.freeze(originals)};
}

function replay(core){
  const snapshot=core.snapshot(), copy=restoreCore(snapshot);
  assert.deepEqual(copy.traces(),core.traces());
  assert.throws(()=>copy.trace({id:'invalid',content:'x',refs:['missing']}));
  const first=copy.traces()[0];
  assert.throws(()=>copy.trace({...first,content:'changed'}));
  assert.equal(copy.snapshot(),snapshot);
  return recover(snapshot);
}

function run(seed){
  // Generator, teacher and scorer; masks never enter trace content or IDs.
  const symbols=[71,13,89,32];
  const key=m=>symbols[m.toString(2).replaceAll('0','').length-1];
  const grid=(m,color='R')=>Array.from({length:9},(_,i)=>m&(1<<i)?color:'.').join('');
  const universe=Array.from({length:511},(_,i)=>i+1).filter(m=>key(m)!==undefined);
  const moved=seed.map(m=>{
    let high=256;
    while(m&high)high>>=1;
    return (m^(m&-m))|high;
  });
  assert.deepEqual(seed.map(key),symbols);
  assert.deepEqual(moved.map(key),symbols);
  const rest=universe.filter(m=>!seed.includes(m)&&!moved.includes(m));
  const buckets=symbols.map(s=>rest.filter(m=>key(m)===s).slice(0,4));
  const pool=buckets.flat().sort((a,b)=>a-b), fixed=buckets.map(b=>b[0]);
  const test=rest.filter(m=>!pool.includes(m));
  assert.equal(test.length,231);
  assert.equal(new Set([...seed,...moved,...pool,...test]).size,255);

  const history=createCore({id:'dots',skills:['unused']});
  const add=(core,context,content,refs=[])=>core.trace({id:`t${core.traces().length}`,context,content,refs,
    ...(refs.length?{needs:[refs]}:{})}).id;
  const seen=new Map([...seed,...pool].sort((a,b)=>a-b).map(m=>[m,add(history,'seen',grid(m))]));
  const A=replay(history);
  const originals=new Map();
  for(const i of [2,0,3,1]){
    const m=seed[i];
    originals.set(m,add(history,'original',key(m),[seen.get(m)]));
  }
  const B=replay(history), base=history.snapshot();
  const practice=pool.map(mask=>{
    const prediction=nearest(B.examples,grid(mask));
    return {mask,prediction,status:prediction===null?'defer':prediction===key(mask)?'correct':'wrong'};
  });
  const errors=practice.filter(p=>p.status==='wrong'), deferred=practice.filter(p=>p.status==='defer');
  const selected=[...errors,...deferred].slice(0,4);
  assert.equal(selected.length,4);
  const c=restoreCore(base), d=restoreCore(base), f=restoreCore(base);
  for(const [m,id] of originals){
    const image=add(c,'moved',grid(moved[seed.indexOf(m)]),[seen.get(m)]);
    add(c,'inherit',c.fragment(id).content,[image,id]);
  }
  for(const {mask,status} of selected)add(d,status==='wrong'?'correct':'supply',key(mask),[seen.get(mask)]);
  for(const m of fixed.slice().sort((a,b)=>a-b))add(f,'fixed',key(m),[seen.get(m)]);
  const groups={A,B,C:replay(c),D:replay(d),fixed:replay(f)};
  const corrections=selected.filter(p=>p.status==='wrong').length;
  const costs={A:{},B:{},C:{moves:4},D:{poolChecks:practice.length,corrections,supplied:4-corrections},fixed:{poolLabels:4}};
  const red=test.map(m=>grid(m)), blue=test.map(m=>grid(m,'B'));
  assert.ok(red.every((r,i)=>r!==blue[i]&&r.replaceAll('R','B')===blue[i]));
  function score(predictions){
    const total=()=>({n:0,correct:0,wrong:0,defer:0});
    const all=total(), bySymbol=Object.fromEntries(symbols.map(s=>[s,total()]));
    predictions.forEach((guess,i)=>{
      const truth=key(test[i]), outcome=guess===null?'defer':guess===truth?'correct':'wrong';
      for(const tally of [all,bySymbol[truth]]){tally.n++;tally[outcome]++;}
    });
    return {all,bySymbol};
  }
  const results={};
  for(const [name,{examples,originals}] of Object.entries(groups)){
    assert.equal(examples.length,name==='A'?0:name==='B'?4:8);
    assert.deepEqual(originals,name==='A'?[]:B.examples);
    assert.ok(examples.every(e=>!red.includes(e.pattern)));
    const scores={};
    for(const [color,inputs] of Object.entries({red,blue})){
      const predict=pairs=>inputs.map(x=>nearest(pairs,x));
      const guesses=predict(examples);
      assert.deepEqual(guesses,predict([...examples].reverse()));
      if(name!=='A')assert.deepEqual(predict(originals),predict(B.examples));
      if(color==='blue')assert.deepEqual(guesses,red.map(x=>nearest(examples,x)));
      scores[color]=score(guesses);
    }
    results[name]={examples:examples.length,teacher:{originalLabels:originals.length,...costs[name]},...scores};
  }
  const fromBtoD={};
  red.forEach((input,i)=>{
    const outcome=group=>{
      const guess=nearest(group.examples,input);
      return guess===null?'defer':guess===key(test[i])?'correct':'wrong';
    };
    const transition=`${outcome(groups.B)}->${outcome(groups.D)}`;
    fromBtoD[transition]=(fromBtoD[transition]??0)+1;
  });
  return {seed,moved,practice,selected:selected.map(p=>p.mask),fixed,fromBtoD,results};
}

console.log(JSON.stringify([[1,3,7,15],[16,257,84,325]].map(run),null,2));
