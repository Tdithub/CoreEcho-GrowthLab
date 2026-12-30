import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'reassessment-check');
const {createCore,restoreCore}=await import('./core.mjs');

const c=createCore({id:'one',skills:['mix'],maxDepth:1});
const context='palette', input=0xf44258, output=0x8e4895, tools={mix:()=>output};
const scope={context,goal:'color'}, query={context,input,path:['mix']};
const view=x=>[[...x.associate()],x.experiences(),x.evidence(scope),x.expect(query),x.suggest({context,input,desired:output})];
const check=(x,id,status,routes=[],holds=[])=>assert.deepEqual(x.assess(id),{status,holds,routes},id);
const row=(id,content,refs,extra)=>({id,content,refs,...extra});
c.observe({...scope,input,output,id:'A',source:'demo'});
assert.throws(()=>c.assess('A'));
assert.equal(c.ingest('A'),true);
assert.equal(c.act({...query,id:'B'},tools).output,output);
c.practice({...scope,input,id:'trial'},tools,()=>true);
const baseline=view(c);
c.trace(row('amount','听说一份',['A']));
const legacy=c.snapshot();
assert.equal(JSON.parse(legacy).version,7);
assert.equal(restoreCore(legacy).snapshot(),legacy);
for(const id of ['A','B','trial','amount'])check(c,id,'available');
assert.equal(c.snapshot(),legacy);

c.trace(row('seen',output,['A'],{needs:[['A']]}));
assert.equal(JSON.parse(c.snapshot()).version,8);
c.trace(row('recall','记得是一份',['amount','seen'],{needs:[['amount','seen']]}));
c.trace(row('idea','也许是一份',['amount','recall'],{needs:[['amount'],['recall']]}));
c.trace(row('mention','提过用量',['amount']));
const routes=[['seen','amount'],['B']], refs=['seen','amount','B'];
const color=row('color','可以比较终色',refs,{needs:routes});
const request=structuredClone(color), returned=c.trace(request);
request.needs[0].pop();returned.needs[1].pop();c.assess('color').routes[0].pop();
c.trace({id:'late',content:'用量说错了'});
check(c,'color','available',routes);
check(c,'idea','available',[['amount'],['recall']]);
const before=c.snapshot(), fork=restoreCore(before);
const h1=row('h1','先核对',['amount','late'],{hold:'amount'});
const h2=row('h2','另有疑问',['amount'],{hold:'amount'});
const holdOnly=restoreCore(legacy);
holdOnly.trace(h2);
assert.equal(JSON.parse(holdOnly.snapshot()).version,8);
c.trace(h1);c.trace(h2);
check(c,'amount','unresolved',[],['h1','h2']);
check(c,'recall','unresolved');check(c,'idea','unresolved');
check(c,'mention','available');check(c,'seen','available',[['A']]);
check(c,'color','available',[['B']]);
check(fork,'idea','available',[['amount'],['recall']]);
assert.equal(fork.snapshot(),before);
console.log('PASS shared origin, joint requirements, independent alternative and reference-only isolation');

const r1=row('r1','撤回第一条',['h1'],{release:'h1'});
c.trace(r1);
const saved=c.snapshot(), restored=restoreCore(saved);
for(const x of [c,restored]){
  for(const item of [color,h1,h2,r1])x.trace(item);
  x.assess('amount').holds.pop();
  check(x,'amount','unresolved',[],['h2']);check(x,'idea','unresolved');
  check(x,'color','available',[['B']]);
  assert.deepEqual(view(x),baseline);
  assert.equal(x.snapshot(),saved);
  x.trace(row('r2','撤回第二条',['h2'],{release:'h2'}));
  check(x,'amount','available');check(x,'idea','available',[['amount'],['recall']]);
  check(x,'color','available',routes);
  x.trace(row('h3','暂缓比较',['color'],{hold:'color'}));
  check(x,'color','unresolved',routes,['h3']);
  assert.deepEqual(view(x),baseline);
}
assert.equal(c.snapshot(),restored.snapshot());
check(restoreCore(c.snapshot()),'color','unresolved',routes,['h3']);
console.log('PASS independent holds, targeted releases, idempotent replay and unchanged skill queries');

const end=c.snapshot();
for(const id of ['missing','h1','h3','r1'])assert.throws(()=>c.assess(id));
for(const patch of [
  {needs:[]},{needs:[[]]},{needs:['seen']},{needs:[['seen','seen']]},{needs:[['amount']]},
  {hold:'amount'},{release:'h3'},{release:'seen'},{needs:[['seen']],hold:'seen'},
  {refs:['missing'],needs:[['missing']]},{refs:['h3'],needs:[['h3']]},
  {refs:['h3','seen'],release:'h3',hold:'seen'},{refs:['h1'],release:'h1'},
  {refs:['h3','seen'],release:'h3',needs:[['seen']]},{refs:['r1'],needs:[['r1']]},
  ...['A','B','trial','h3','r1'].map(hold=>({refs:[hold],hold}))
])assert.throws(()=>c.trace(row('bad',1,['seen'],patch)));
assert.throws(()=>c.trace({...color,needs:[['B']]}));
const nested=['seen'];
Object.defineProperty(nested,'0',{get(){
  c.observe({...scope,id:'nested',source:'other',input,output});
  return 'seen';
}});
assert.throws(()=>c.trace(row('nested',1,['seen'],{needs:[nested]})));
assert.throws(()=>c.ingest('nested'));
assert.equal(restoreCore(c.snapshot()).snapshot(),end);
assert.equal(c.snapshot(),end);
for(const change of [data=>data.version=7,(_,last)=>last.hold='A',(_,last)=>last.needs=[['color']]]){
  const data=JSON.parse(end);
  change(data,data.memory.timeline.at(-1)[1]);
  assert.throws(()=>restoreCore(JSON.stringify(data)));
}
console.log('PASS invalid targets, repeated release, conflicting fields and downgraded snapshots rejected');

// Both routes require x; a second route cannot compensate for losing their shared source.
for(let mask=0;mask<8;mask++){
  const d=createCore({id:'overlap',skills:['mix']});
  const ids=['x','y','z'];
  for(const id of ids)d.trace({id,content:0});
  const needs=[['x','y'],['x','z']];
  d.trace(row('shared','两种做法',ids,{needs}));
  ids.forEach((id,i)=>{if(mask&(1<<i))d.trace(row('hold-'+id,1,[id],{hold:id}));});
  const expected=[];
  if(!(mask&3))expected.push(needs[0]);
  if(!(mask&5))expected.push(needs[1]);
  for(const agent of [d,restoreCore(d.snapshot())])
    check(agent,'shared',expected.length?'available':'unresolved',expected);
}
console.log('PASS all eight hold combinations on two overlapping routes before and after restore');
