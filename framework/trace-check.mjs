import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'trace-check');
const {createCore,restoreCore}=await import('./core.mjs');

const archive=new URL('../practice/color-outcome/results.json',import.meta.url);
const initial=JSON.stringify(JSON.parse(fs.readFileSync(archive,'utf8')).initial);
const c=restoreCore(initial), context='palette', input=0xf44258, output=0x8e4895;
const query={context,input,path:['a']}, scope={context,goal:'mix'};
const view=x=>[[...x.associate()],x.experiences(),x.evidence(scope),x.expect(query),x.suggest({context,input,desired:output})];
assert.deepEqual(c.traces(),[]);
assert.equal(c.snapshot(),initial);
assert.deepEqual(c.expect(query),{status:'known',output});
const demo=id=>({id,source:id,...scope,input,output});
c.observe(demo('A'));
assert.throws(()=>c.trace({id:'seen',content:output,refs:['A']}));
assert.equal(c.ingest('A'),true);
const baseline=view(c);
const seen={id:'seen',content:output,context,aspects:['seen'],refs:['A']};
const request=structuredClone(seen), result=c.trace(request);
assert.deepEqual(result,seen);
request.refs.pop();result.aspects.push('changed');
const first=JSON.parse(c.snapshot());
assert.equal(first.version,7);
assert.deepEqual(first.memory.timeline.at(-1),['trace',seen]);
const notes=[seen,
  {id:'amount',content:'一份',aspects:['heard'],refs:['A']},
  {id:'recall',content:'记得是一份',aspects:['recall','heard'],refs:['seen','amount']},
  {id:'idea',content:'也许能复现',aspects:['imagined'],refs:['amount']},
  {id:'quiet',content:0,aspects:[],refs:[]}];
for(const row of notes.slice(1,-1))assert.deepEqual(c.trace(structuredClone(row)),row);
assert.deepEqual(c.trace({id:'quiet',content:0}),notes.at(-1));
assert.deepEqual(view(c),baseline);
const tools={a:()=>output,b:x=>x};
const b=c.act({...query,id:'B'},tools);
assert.deepEqual([b.output,b.ok,b.met],[output,null,null]);
const before=c.snapshot(), old=view(c), fork=restoreCore(before);
const late={id:'late',content:'用量说错了',aspects:[],refs:[]};
assert.deepEqual(c.trace({id:'late',content:late.content}),late);
assert.deepEqual(fork.traces(),notes);
assert.equal(fork.snapshot(),before);
assert.deepEqual(c.traces(),[...notes,late]);
assert.deepEqual(view(c),old);
assert.deepEqual(view(restoreCore(c.snapshot())),old);
console.log('PASS palette continuation, ungraded action and late report without inferred target or revision');

const practice=id=>c.practice({id,...scope,input},tools,()=>true);
practice('trial');
const link={id:'link',content:-1,aspects:['compare'],refs:['cool','A','B','trial','late']};
c.trace(structuredClone(link));
const saved=c.snapshot(), restored=restoreCore(saved);
const listed=restored.traces();
listed[0].content='changed';listed[1].refs.pop();listed[2].aspects.pop();listed.pop();
assert.deepEqual(restored.traces(),[...notes,late,link]);
assert.deepEqual(restored.trace(link),link);
assert.deepEqual(restored.trace({id:'quiet',content:0}),notes.at(-1));
assert.equal(restored.snapshot(),saved);
const other=createCore({id:'other',skills:['a']});
assert.throws(()=>other.trace({id:'foreign',content:1,refs:['late']}));
assert.deepEqual(other.traces(),[]);
console.log('PASS chronological copies, four reference sources, idempotence and individual isolation');

c.act({...query,id:'temp',temporary:true},tools);
const future=['future'];future.every=()=>true;
assert.throws(()=>c.trace({id:'wrong',content:1,refs:future}));
for(const patch of [{id:' '},{content:''},{content:1.5},{content:2**53},{content:null},{context:' '},
  {ok:false},{aspects:'heard'},{aspects:['']},{aspects:['x','x']},{refs:[1]},{refs:['A','A']},
  {refs:['temp']},{refs:['bad']},{refs:['future']},...['cool','A','trial','late'].map(id=>({id}))])
  assert.throws(()=>c.trace({id:'bad',content:1,...patch}));
for(const patch of [{content:0},{context:'else'},{aspects:[]},{refs:[]}])
  assert.throws(()=>c.trace({...link,...patch}));
assert.throws(()=>c.act({...query,id:'link'},tools));
assert.throws(()=>practice('link'));
assert.throws(()=>c.observe(demo('link')));
assert.equal(c.snapshot(),saved);
function corrupt(change){
  const data=JSON.parse(saved), timeline=data.memory.timeline;
  change(data,timeline,timeline.find(([kind])=>kind==='trace')[1]);
  assert.throws(()=>restoreCore(JSON.stringify(data)));
}
corrupt(data=>data.version=6);
corrupt((_,t)=>t.push(t.at(-1)));
corrupt((_,t,row)=>row.ok=true);
for(const id of ['late','trial','B'])corrupt((_,t,row)=>row.refs=[id]);
console.log('PASS invalid inputs, cross-interface collisions and malformed or forward-looking snapshots rejected');
