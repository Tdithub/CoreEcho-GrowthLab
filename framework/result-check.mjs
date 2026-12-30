import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'result-check');
const {createCore,restoreCore}=await import('./core.mjs');

const tools={one:x=>x+1,two:x=>x+2,three:x=>x+3,sum:x=>Math.floor(x/100)+x%100};
const one=Proxy.revocable(tools.one,{}), two=Proxy.revocable(tools.two,{});
const original={...tools,one:one.proxy,two:two.proxy};
const fresh=id=>createCore({id,skills:Object.keys(tools),maxDepth:1});
const c=fresh('one'), scope={context:'A',input:9,goal:'ten'};
c.observe({...scope,id:'demo',source:'example',output:10});
assert.equal(c.ingest('demo'),true);
assert.equal(c.practice({...scope,id:'trial',budget:1},tools,y=>y===10).attempts[0].steps.at(-1),10);
const rejected=c.practice({...scope,goal:'eleven',id:'miss',budget:1},tools,y=>y===11);
assert.equal(rejected.attempts[0].steps.at(-1),10);
assert.equal(rejected.ok,false);
const first={context:'A',input:9,path:['one']};
assert.equal(c.act({...first,id:'temp',temporary:true},tools).output,10);
const idea=c.trace({id:'idea',content:10,aspects:['imagined']});
const empty=c.sameResult(10), a=c.act({...first,id:'a'},original);
const b=c.act({id:'b',context:'B',input:8,path:['two'],desired:11},original);
const pending=c.sameResult(10);
const d=c.act({id:'d',context:'C',input:7,path:['three'],desired:10},tools);
assert.deepEqual([a.met,b.met,d.met],[null,false,true]);
assert.deepEqual([...empty],[]);
assert.deepEqual(pending.next().value,b);
assert.deepEqual([...pending],[a]);
console.log('PASS fixed query boundary and persistent outcomes across contexts');

// Reuse the products after both original tools become uncallable.
one.revoke();two.revoke();
const left=c.result('a'), right=c.result('b');
const sum=c.act({id:'sum',context:'D',input:100*left.output+right.output,path:['sum']},tools);
assert.deepEqual(sum.steps,[1010,20]);
const pair=c.trace({id:'pair',context:'D',content:sum.output,aspects:['combined'],
  refs:[sum.id,left.id,right.id],needs:[[left.id,right.id]]});
const next=c.act({id:'next',context:'E',input:c.result(sum.id).output,path:['two']},tools);
assert.deepEqual(next.steps,[20,22]);
const final=c.trace({id:'final',content:next.output,refs:[next.id,pair.id]});
const saved=c.snapshot();
for(const x of [c,restoreCore(saved)]){
  assert.deepEqual([...x.connections('final')].map(n=>n.id),['final','next','pair','sum','a','b']);
  assert.deepEqual([...x.connections('d',{direction:'down'})].map(n=>n.id),['d']);
  x.result('a').steps.pop();
  x.sameResult(10).next().value.path.pop();
  const copy=x.fragment('pair');
  copy.refs.pop();copy.aspects.pop();copy.needs[0].pop();
  for(const row of [a,b,d,sum,next])assert.deepEqual(x.result(row.id),row);
  for(const row of [idea,pair,final])assert.deepEqual(x.fragment(row.id),row);
  assert.deepEqual([...x.sameResult(10)],[d,b,a]);
  assert.deepEqual([...x.sameResult(20)],[sum]);
  for(const id of ['demo','trial','temp','missing','idea'])assert.equal(x.result(id),null);
  for(const id of ['demo','trial','temp','missing','a'])assert.equal(x.fragment(id),null);
  for(const id of [undefined,null,1,'',' ',['a']]){
    assert.throws(()=>x.result(id));
    assert.throws(()=>x.fragment(id));
  }
  for(const value of [undefined,null,'10',1.5,NaN,Infinity,2**53])assert.throws(()=>x.sameResult(value));
  for(const value of [Number.MIN_SAFE_INTEGER,0,Number.MAX_SAFE_INTEGER])assert.deepEqual([...x.sameResult(value)],[]);
  assert.equal(x.snapshot(),saved);
}
console.log('PASS two generations of explicit reuse, full copies, validation and restore');

const other=fresh('other');
assert.equal(other.result('a'),null);
assert.equal(other.fragment('pair'),null);
assert.deepEqual([...other.sameResult(10)],[]);
const own=other.act({id:'a',context:'A',input:0,path:['two']},tools);
other.trace({id:'pair',content:0});
assert.deepEqual(other.result('a'),own);
assert.deepEqual(c.result('a'),a);
assert.deepEqual(c.fragment('pair'),pair);
console.log('PASS local ids and individual isolation');
