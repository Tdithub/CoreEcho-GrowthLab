import {isolate} from '../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd();
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
assert.deepEqual(fs.readdirSync(root),[]);
isolate(root,'connections-check');
const {createCore,restoreCore}=await import('./core.mjs');

const fresh=id=>createCore({id,skills:['mix'],maxDepth:1});
const c=fresh('one'), context='palette', input=0xf44258, output=0x8e4895;
const scope={context,input,goal:'color'}, tools={mix:()=>output};
const down={direction:'down'}, up={direction:'up'};
const node=(id,kind,refs=[])=>({id,kind,refs});
function note(id,content,...refs){
  c.trace({id,content,refs:[...refs]});
  return node(id,'trace',refs);
}
c.observe({...scope,id:'A',source:'demo',output});
for(const opts of [up,down])assert.throws(()=>[...c.connections('A',opts)]);
assert.equal(c.ingest('A'),true);
const A=node('A','ingest'), seen=note('seen',output,'A'), amount=note('amount','一份','A');
const recall=note('recall','回想','amount','seen'), idea=note('idea','设想','amount');
const quiet=note('quiet',0), B=node('B','outcome'), trial=node('trial','practice');
assert.equal(c.act({id:'B',context,input,path:['mix']},tools).output,output);
c.practice({id:'trial',...scope},tools,()=>true);
assert.deepEqual([...c.connections('recall')],[recall,amount,seen,A]);
assert.deepEqual([...c.connections('idea',up)],[idea,amount,A]);
for(const item of [quiet,B,trial])for(const opts of [up,down])
  assert.deepEqual([...c.connections(item.id,opts)],[item]);
console.log('PASS explicit shared sources, independent same color and unknown fragment');

const again=note('again','又想起示范','A');
const descendants=[seen,amount,again,recall,idea];
const before=c.snapshot(), fork=restoreCore(before), pending=c.connections('A',down);
const joint=note('joint','比较','idea','recall','B','trial');
const late=note('late','用量说错了'), saved=c.snapshot(), restored=restoreCore(saved);
assert.deepEqual(pending.next().value,A);
assert.deepEqual([...pending],descendants);
assert.deepEqual([...fork.connections('A',down)],[A,...descendants]);
assert.throws(()=>[...fork.connections('joint')]);
assert.equal(fork.snapshot(),before);
for(const x of [c,restored]){
  const it=x.connections('joint'), copy=it.next().value;
  assert.deepEqual(copy,joint);
  copy.refs.pop();copy.id='edited';
  assert.deepEqual([...it],[idea,recall,B,trial,amount,seen,A]);
  assert.deepEqual([...x.connections('A',down)],[A,...descendants,joint]);
  assert.deepEqual([...x.connections('B',down)],[B,joint]);
  assert.deepEqual([...x.connections('late')],[late]);
  assert.throws(()=>[...x.connections('missing')]);
  assert.throws(()=>[...x.connections('A',{direction:'both'})]);
  assert.equal(x.snapshot(),saved);
}
const other=fresh('other');
assert.throws(()=>[...other.connections('A',down)]);
other.trace({id:'A',content:0});
assert.deepEqual([...other.connections('A',down)],[node('A','trace')]);
console.log('PASS breadth-first copies, fixed iterator boundary, snapshot and individual isolation');

// Five ordered records allow ten backward edges. Compute reachability without the index.
const ids=['0','1','2','3','4'];
let checks=0;
for(let mask=0;mask<1024;mask++){
  const graph=fresh('graph');
  let bit=0;
  const rows=ids.map((_,i)=>ids.map((_,j)=>i===j||(j<i&&Boolean(mask&(1<<bit++)))));
  ids.forEach((id,i)=>graph.trace({id,content:0,refs:ids.filter((_,j)=>j<i&&rows[i][j])}));
  for(let k=0;k<5;k++)for(let i=0;i<5;i++)for(let j=0;j<5;j++)
    rows[i][j] ||= rows[i][k]&&rows[k][j];
  for(const agent of [graph,restoreCore(graph.snapshot())])for(let i=0;i<5;i++)for(const opts of [up,down]){
    const got=[...agent.connections(ids[i],opts)].map(n=>n.id).sort();
    assert.deepEqual(got,ids.filter((_,j)=>opts===up?rows[i][j]:rows[j][i]));
    checks++;
  }
}
console.log(`PASS ${checks} reachability comparisons across 1024 graphs`);
