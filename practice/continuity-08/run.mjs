import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMPDIR TEMP TMP'.split(' '))assert.equal(process.env[key],root);
isolate(root,'continuity-08');
const {restoreCore}=await import('../../framework/core.mjs');
const {initial}=JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url),'utf8'));
assert.equal(initial.config.id,'color');
const seed=JSON.stringify(initial), continuous=restoreCore(seed);
let resumed=restoreCore(seed);
const red=0xf44258, tone=0x8e4895, white=0xfff9e9;
function mix(x,y){
  return [16,8,0].reduce((rgb,s)=>rgb*256+Math.round((((x>>s)&255)+((y>>s)&255))/2),0);
}
const tools={a:x=>mix(x,0x284dd2),b:x=>mix(x,white)};
const old={goal:'lighten',context:'lesson'}, palette={context:'palette',input:red};
const ids=rows=>Array.from(rows,row=>row.id);
const milestones=[];
let writes=0, calls=0, checked=0;
function both(action){
  const expected=action(continuous);
  assert.deepEqual(action(resumed),expected,`operation ${++writes}`);
  return expected;
}
const note=data=>both(c=>c.trace(structuredClone(data)));
const act=data=>both(c=>c.act(structuredClone(data),tools));
function practice(req,desired){
  const event=both(c=>c.practice({budget:1,...req},tools,y=>y===desired));
  assert.equal(event.attempts.length,1);
  calls+=event.calls;checked+=event.checked;
  return event.attempts[0];
}
function visible(c){
  const entries=c.traces();
  return {
    suggestion:c.suggest({...palette,desired:tone}),expectation:c.expect({...palette,path:['a']}),
    evidence:c.evidence(old),recall:c.recall({skill:'b'}),recent:c.experiences({limit:64}),
    scored:[true,false,null].map(ok=>[...c.associate({ok})]),
    same:[...c.sameResult(tone)],cool:c.result('cool'),down:[...c.connections('cool',{direction:'down'})],
    entries,fragments:entries.map(({id})=>c.fragment(id)),
    judgments:entries.filter(t=>!t.hold&&!t.release).map(({id})=>[id,c.assess(id),[...c.connections(id)]])
  };
}
function checkpoint(at,version=8,cut=true){
  const saved=continuous.snapshot(), data=JSON.parse(saved), view=visible(continuous);
  assert.equal(data.version,version);
  assert.deepEqual(view.suggestion,[['a']]);
  assert.deepEqual(view.expectation,{status:'known',output:tone});
  assert.equal(resumed.snapshot(),saved);
  assert.deepEqual(visible(resumed),view);
  if(cut)resumed=restoreCore(resumed.snapshot());
  assert.deepEqual(visible(resumed),view);
  assert.equal(resumed.snapshot(),saved);
  assert.equal(continuous.snapshot(),saved);
  milestones.push({at,version,records:data.memory.timeline.length,bytes:Buffer.byteLength(saved)});
  return saved;
}
assert.equal(checkpoint('initial',6),seed);
const amount=note({id:'amount',content:'一份',refs:['cool']});
checkpoint('fragment',7);
both(c=>c.observe({...old,id:'demo',source:'teacher',input:red,output:tools.b(red)}));
assert.deepEqual(continuous.evidence(old),[]);
checkpoint('pending',7);
assert.equal(both(c=>c.ingest('demo')),true);
assert.deepEqual(ids(continuous.associate({ok:true})),['demo']);
assert.equal(continuous.experiences({id:'demo'})[0].source,'teacher');
const first=practice({...old,id:'first',input:tone,memoryLimit:1},tools.b(tone));
assert.equal(first.ok,true);assert.deepEqual(first.path,['b']);
const failed=practice({id:'rejected',goal:'lighten',context:'other',input:red},tools.b(red));
assert.equal(failed.ok,false);
assert.equal(failed.steps.at(-1),tone);
const alt=act({context:'print',id:'alt',input:red-1,path:['a'],desired:white});
assert.equal(alt.met,false);assert.equal(alt.output,tone);
assert.deepEqual(ids(continuous.sameResult(tone)),['alt','cool']);
assert.deepEqual(ids(continuous.sameResult(tools.b(red))),['light']);
const blend=both(c=>c.act({id:'blend',context:'studio',path:['b'],
  input:mix(c.result('cool').output,c.result('light').output)},tools));
assert.deepEqual(blend.steps,[mix(tone,tools.b(red)),tools.b(mix(tone,tools.b(red)))]);
note({id:'pair',content:blend.output,refs:['blend','cool','light'],needs:[['cool','light']]});
note({id:'recipe',content:'按用量重现',refs:['pair','amount'],needs:[['pair','amount']]});
assert.deepEqual(ids(continuous.connections('pair')),['pair','blend','cool','light']);
const original=continuous.assess('recipe');
assert.deepEqual(original,{status:'available',holds:[],routes:[['pair','amount']]});
const forkPoint=checkpoint('dependencies');
const left=restoreCore(forkPoint), right=restoreCore(forkPoint);
left.trace({id:'fork',content:'左',refs:['amount'],hold:'amount'});
assert.equal(right.snapshot(),forkPoint);
right.trace({id:'fork',content:'右'});
assert.equal(left.fragment('fork').content,'左');
assert.equal(left.assess('recipe').status,'unresolved');
assert.deepEqual(right.assess('recipe'),original);
assert.equal(continuous.snapshot(),forkPoint);assert.equal(resumed.snapshot(),forkPoint);

const graded=()=>[true,false].map(ok=>ids(continuous.associate({ok})));
const cuts=new Set([1,16,32,48,64,80,96,127]);
for(let i=1;i<=128;i++){
  const before=graded();
  const row=act({id:`swatch-${i}`,context:i%2?'paper':'cloth',input:red-i,path:[i%3?'a':'b']});
  assert.equal(row.ok,null);assert.equal(row.met,null);
  assert.deepEqual(graded(),before);
  if(i%8===0)note({id:`memo-${i}`,content:row.output,refs:[row.id,'pair']});
  if(i%16===0){
    const attempt=practice({id:`test-${i}`,goal:'cooler',context:'cloth',input:red-i},tools.a(red-i));
    assert.equal(attempt.ok,true);
  }
  if(i===16)note({id:'vague',content:'听说用量有误'});
  if(i===32)note({id:'late',content:'更正：原用量不对',refs:['amount'],hold:'amount'});
  if(i===48)note({id:'unclear',content:'更正似乎错了'});
  if(i===80)note({id:'withdraw',content:'撤回这次更正',refs:['late'],release:'late'});
  const held=i>=32&&i<80;
  assert.deepEqual(continuous.assess('recipe'),held?{status:'unresolved',holds:[],routes:[]}:original);
  assert.deepEqual(continuous.assess('amount').holds,held?['late']:[]);
  assert.equal(continuous.assess('pair').status,'available');
  assert.deepEqual(continuous.fragment('amount'),amount);
  if(cuts.has(i))checkpoint(i);
}
checkpoint(128);
const revisit=practice({...old,id:'return',input:red},tools.b(red));
assert.deepEqual([revisit.ok,revisit.origin,revisit.source,revisit.path],[true,'reuse','first',['b']]);
const repeat=both(c=>c.act({...palette,id:'repeat',path:c.suggest({...palette,desired:tone})[0],desired:tone},tools));
assert.deepEqual([repeat.met,repeat.different,repeat.ok],[true,false,null]);
assert.deepEqual(ids(continuous.associate({ok:false})),['rejected']);
assert.equal(ids(continuous.associate({ok:true})).length,11);
assert.equal(ids(continuous.associate({ok:null})).length,134);
assert.deepEqual(ids(continuous.traces()).filter(id=>['vague','late','unclear','withdraw'].includes(id)),
  ['vague','late','unclear','withdraw']);
assert.deepEqual(ids(continuous.connections('pair')),['pair','blend','cool','light']);
assert.equal(left.assess('recipe').status,'unresolved');assert.deepEqual(right.assess('recipe'),original);
assert.equal(continuous.fragment('fork'),null);
const final=checkpoint('return',8,false);
assert.deepEqual(JSON.parse(final).memory.timeline.slice(0,3),initial.memory.timeline);
console.log(JSON.stringify({individual:initial.config.id,rounds:128,restoresAfterStart:milestones.length-1,
  pairedCalls:writes,practice:{checked,calls,revisit},milestones,finalSHA256:createHash('sha256').update(final).digest('hex')},null,2));
