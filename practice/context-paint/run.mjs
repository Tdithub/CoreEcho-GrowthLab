import fs from 'node:fs';
import assert from 'node:assert/strict';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),['DSH_HOME','HOME','TEMP','TMP','TMPDIR','USERPROFILE']);
for(const v of Object.values(process.env))assert.equal(v,root);
isolate(root,'paint');
const {restoreCore}=await import('../../framework/core.mjs');
const initial=JSON.stringify(JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url),'utf8')).initial);
const red=0xf44258,purple=0x8e4895,base={context:'print',input:0xffffff};
const names=new Map([[red,'R'],[purple,'P']]);
const worlds={redStable:[red,red],swap:[purple,red],misread:[purple,purple],lucky:[red,purple]};

// Only the evaluator sees the deposited color. The core receives a single visible reading.
function canvas(world){
  const actual=new Map(),[early,later]=worlds[world];
  let calls=0;
  function print(c,id,skill,desired,temporary=false){
    const ink=id==='warm'?early:later;
    const color=skill==='a'?ink:ink===red?purple:red;
    const stamp=s=>()=>world==='misread'&&id==='sky'?red:s==='a'?ink:ink===red?purple:red;
    const row=c.act({...base,id,path:[skill],desired,temporary},{a:stamp('a'),b:stamp('b')});
    calls++;
    actual.set(id,color);
    return row;
  }
  return {print,actual,calls:()=>calls};
}

// A supplied two-stamp heuristic, not an acquired model of color or a core default.
function choose(c,desired,mode){
  let reads=0;
  for(const r of c.associate({context:base.context,input:base.input,ok:null})){
    reads++;
    if(r.id==='sky'&&mode!=='use')continue;
    if(r.id==='warm'&&mode!=='ignore'&&c.assess('forecast').status==='unresolved')continue;
    const s=r.path[0];
    return {via:r.id,skill:r.output===desired?s:s==='a'?'b':'a',reads};
  }
  return {via:null,skill:mode==='holdOnlyB'?'b':'a',reads};
}

function run(world,mode,resume,limit=2){
  let c=restoreCore(initial);
  const env=canvas(world);
  const warm=env.print(c,'warm','a');
  assert.equal(warm.met,null);
  c.trace({id:'forecast',content:warm.output,refs:['warm'],needs:[['warm']]});
  const sky=env.print(c,'sky','a',purple,mode==='temporary');
  assert.equal(sky.expected,warm.output);
  assert.equal(sky.met,sky.output===purple);
  assert.equal(sky.different,sky.output!==warm.output);
  if(mode!=='temporary'){
    c.trace({id:'read',content:sky.output,refs:['sky']});
    if(sky.different)c.trace({id:'doubt',content:'先不沿用原预测',refs:['forecast','read'],hold:'forecast'});
  }
  const before=c.snapshot();
  if(resume)c=restoreCore(before);
  const status=c.assess('forecast').status;
  assert.equal(status==='unresolved',sky.different&&mode!=='temporary');
  const plan=choose(c,red,mode);
  assert.equal(c.snapshot(),before);
  if(limit===0){assert.equal(env.calls(),2);return {before,plan};}
  const roof=env.print(c,'roof',plan.skill,red);
  assert.equal(roof.met,env.actual.get('roof')===red);
  if(mode==='use'){
    c.trace({id:'reuse',content:plan.skill,refs:[plan.via,'roof']});
    const linked=[...c.connections('sky',{direction:'down'})].map(n=>n.id);
    assert.ok(linked.includes('read')&&linked.includes('reuse'));
    assert.equal(linked.includes('doubt'),sky.different);
  }
  if(limit===1){assert.equal(env.calls(),3);return {before,plan,roof};}
  const back=choose(c,purple,mode);
  const end=env.print(c,'return',back.skill,purple);
  assert.equal(end.met,env.actual.get('return')===purple);
  const records=[...c.associate({context:base.context})];
  assert.ok(records.every(r=>r.ok===null));
  assert.deepEqual(records.find(r=>r.id==='sky'),mode==='temporary'?undefined:sky);
  assert.equal(env.calls(),4);
  const result={world,mode,expected:names.get(sky.expected),seen:names.get(sky.output),
    deposited:names.get(env.actual.get('sky')),met:sky.met,different:sky.different,status,
    via:plan.via,roof:plan.skill,roofMet:roof.met,back:back.skill,backMet:end.met,
    calls:env.calls(),reads:plan.reads+back.reads,retained:records.length,bytes:Buffer.byteLength(c.snapshot())};
  return {before,plan,roof,result,saved:c.snapshot()};
}

const checkpoints=new Map();
for(const mode of ['use','ignore','holdOnly','temporary','holdOnlyB']){
  const paired={};
  for(const world of Object.keys(worlds)){
    const full=run(world,mode,false);
    assert.deepEqual(run(world,mode,true),full);
    const {before,plan,roof}=full;
    if(mode==='use')checkpoints.set(world,before);
    if(mode!=='temporary')assert.equal(before,checkpoints.get(world));
    assert.deepEqual(run(world,mode,true,0),{before,plan});
    assert.deepEqual(run(world,mode,true,1),{before,plan,roof});
    paired[world]={before,plan};
    console.log(JSON.stringify(full.result));
  }
  assert.deepEqual(paired.swap,paired.misread);
}
