import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMPDIR TEMP TMP'.split(' '))assert.equal(process.env[key],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'weave');
const {createCore,restoreCore}=await import('../../framework/core.mjs');

const seeds={R:0xff0000,G:0x00ff00,B:0x0000ff};
const hex=n=>'#'+n.toString(16).padStart(6,'0');
const base=2**24, pair=(a,b)=>a*base+b;
const mix=w=>n=>{
  const a=Math.floor(n/base), b=n%base;
  const channel=s=>Math.round((w*((a>>s)&255)+(3-w)*((b>>s)&255))/3);
  return channel(16)*65536+channel(8)*256+channel(0);
};
const tools=Object.freeze({left:mix(2),right:mix(1)});
function meter(){
  const cost={calls:0,reads:0,scanned:0};
  const counted=Object.fromEntries(Object.entries(tools).map(([k,f])=>[k,n=>{cost.calls++;return f(n);} ]));
  return {cost,counted};
}
function index(c,m){
  const notes=c.traces();
  m.cost.scanned+=notes.length;
  const byId=new Map(notes.map(t=>[t.id,t]));
  return id=>{m.cost.reads++;return byId.get(id).content;};
}
function record(c,m,id,key,parents,input,conditions=[]){
  const actionId='act:'+id;
  assert.equal(c.experiences({id:actionId}).length,0);
  const row=c.act({id:actionId,context:'weave',path:[key],input},tools);
  m.cost.calls+=row.path.length;
  c.trace({id,content:row.output,refs:[row.id,...parents],needs:[[row.id]]});
  if(conditions.length){
    const refs=[id,...conditions];
    c.trace({id:'redo:'+id,content:key,refs,needs:[refs]});
  }
  return row.output;
}
function restore(saved){
  const c=restoreCore(saved);
  assert.equal(c.snapshot(),saved);
  return c;
}

// Recipes contain only ordered parent names and a tool key. No core or swatches.
function evaluate(plan,targets,share){
  const m=meter(), cache=new Map();
  function visit(id){
    if(Object.hasOwn(seeds,id))return seeds[id];
    if(share&&cache.has(id))return cache.get(id);
    const [a,b,k]=plan.get(id);
    const value=m.counted[k](pair(visit(a),visit(b)));
    if(share)cache.set(id,value);
    return value;
  }
  return {values:targets.map(visit),calls:m.cost.calls};
}
function compare(plan,targets,saved){
  const c=restore(saved),m=meter(), read=index(c,m);
  const requests=[];
  for(let i=0;i<2;i++){
    const naive=evaluate(plan,targets,false), shared=evaluate(plan,targets,true);
    const actual=targets.map(read);
    assert.deepEqual(actual,naive.values);
    assert.deepEqual(actual,shared.values);
    requests.push({naive:naive.calls,shared:shared.calls,colors:actual.map(hex)});
  }
  assert.deepEqual(requests[0],requests[1]);
  return {requests,historyBoth:m.cost};
}
function checkpoint(plan,d,saved,build){
  const c=restore(saved),m=meter(),read=index(c,m), ids=[...plan.keys()];
  const all=ids.map(read), colors=new Set(all);
  assert.deepEqual(all,evaluate(plan,ids,true).values);
  assert.equal(read('A1'),read('L1'));
  const rows=c.experiences({limit:64});
  assert.equal(rows.length,ids.length);
  for(const [id,[a,b,k]] of plan){
    const row=rows.find(r=>r.id==='act:'+id);
    assert.deepEqual(row.path,[k]);
    assert.deepEqual(row.steps,[pair(read(a),read(b)),read(id)]);
    assert.deepEqual(c.connections(id).next().value.refs,[row.id,a,b]);
    assert.equal(c.assess('redo:'+id).status,'available');
  }
  const down=[...c.connections('A1',{direction:'down'})].filter(t=>t.refs.includes('A1')).map(t=>t.id);
  assert.ok(['A2','B2','B3'].every(id=>down.includes(id)));
  const ends=['A'+d,'B'+d],next=meter(),sample=index(c,next);
  const out=record(c,next,'new','left',ends,pair(...ends.map(sample)));
  assert.equal(next.cost.calls,1);
  const extended=new Map(plan).set('new',[...ends,'left']);
  const check=evaluate(extended,['new'],true);
  assert.equal(out,check.values[0]);
  const post=restore(c.snapshot());
  assert.equal(post.traces().find(t=>t.id==='new').content,out);
  return {depth:d,build:{...build},snapshotBytes:Buffer.byteLength(saved),products:all.length,
    unique:colors.size,uniqueAB:new Set(ids.filter(id=>!id.startsWith('L')).map(read)).size,
    equalA1L1:hex(read('A1')),directUsersA1:down,
    weave:compare(plan,ends,saved),linear:compare(plan,['L'+d],saved),
    newMix:{...next.cost,output:hex(out),novel:!colors.has(out),recipeShared:check.calls}};
}

function revise(plan,saved,target){
  const c=restore(saved), original=c.traces(), ids=[...plan.keys()];
  const condition='ratio:'+target;
  c.trace({id:'hold',content:'pause',refs:[condition],hold:condition});
  const revised=new Map(plan), [a,b,old]=plan.get(target), key=old==='left'?'right':'left';
  revised.set(target,[a,b,key]);
  c.trace({id:'alternative',content:key,refs:[condition]});
  const affected=new Set(), closure=new Set();
  for(const [id,[x,y]] of plan){
    if(id===target||closure.has(x)||closure.has(y))closure.add(id);
    if(c.assess('redo:'+id).status==='unresolved')affected.add(id);
    assert.equal(c.assess(id).status,'available');
  }
  assert.deepEqual(affected,closure);
  const full=evaluate(revised,ids,true), local=meter(), read=index(c,local);
  const rebuilt=new Map(),changed=[];
  const value=id=>rebuilt.get(id)??read(id);
  const name=id=>rebuilt.has(id)?'v:'+id:id;
  for(const [id,[x,y,k]] of revised){
    if(!affected.has(id))continue;
    const parents=[name(x),name(y)];
    const deps=[id===target?'alternative':'ratio:'+id,...parents.map(p=>Object.hasOwn(seeds,p)?p:'redo:'+p)];
    rebuilt.set(id,record(c,local,'v:'+id,k,parents,pair(value(x),value(y)),deps));
    assert.equal(c.assess('redo:v:'+id).status,'available');
  }
  assert.equal(local.cost.calls,affected.size);
  assert.deepEqual([...rebuilt.keys()],[...affected]);
  assert.ok([...rebuilt.keys()].every(id=>!id.startsWith('L')));
  const actual=ids.map(value);
  assert.deepEqual(actual,full.values);
  const before=new Map(original.map(t=>[t.id,t.content]));
  ids.forEach((id,i)=>{if(actual[i]!==before.get(id))changed.push(id);});
  const ends=['A12','B12'], sample=meter(), take=index(c,sample);
  const oldEnds=ends.map(take);
  assert.deepEqual(oldEnds,ends.map(id=>before.get(id)));
  c.trace({id:'release',content:'resume',refs:['hold'],release:'hold'});
  const post=restore(c.snapshot());
  assert.deepEqual(post.traces().slice(0,original.length),original);
  for(const id of ids)assert.equal(post.assess('redo:'+id).status,'available');
  return {target,affected:[...affected],changed,local:local.cost,fullCalls:full.calls,
    oldSample:sample.cost,oldEnds:oldEnds.map(hex),newEnds:ends.map(id=>hex(actual[ids.indexOf(id)])),
    checked:ids.length,released:true,postBytes:Buffer.byteLength(post.snapshot())};
}

const c=createCore({id:'weave',skills:Object.keys(tools),maxDepth:1});
for(const [id,content] of Object.entries(seeds))c.trace({id,content});
const build=meter(),plan=new Map(),checkpoints=[];
function add(id,x,y,k){
  plan.set(id,[x,y,k]);
  const parents=[x,y], read=index(c,build), ratio='ratio:'+id;
  c.trace({id:ratio,content:k});
  record(c,build,id,k,parents,pair(...parents.map(read)),[ratio,...parents.map(p=>plan.has(p)?'redo:'+p:p)]);
}
for(let d=1;d<=12;d++){
  const prev=d-1;
  add('A'+d,prev?'A'+prev:'R',prev?'B'+prev:'G','left');
  add('B'+d,prev?'A'+Math.max(1,d-2):'G',prev?'B'+prev:'B','right');
  add('L'+d,prev?'L'+prev:'G',prev?'G':'R',prev?'left':'right');
  assert.equal(build.cost.calls,plan.size);
  if(d%4===0)checkpoints.push(checkpoint(plan,d,c.snapshot(),build.cost));
}
const revisions=['A7','A1'].map(target=>revise(plan,c.snapshot(),target));
console.log(JSON.stringify({checkpoints,revisions},null,2));
