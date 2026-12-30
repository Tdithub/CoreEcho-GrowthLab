import fs from 'node:fs';
import assert from 'node:assert/strict';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[key],root);
isolate(root,'swatch');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const red=0xff0000, green=0x00ff00, blue=0x0000ff, white=0xffffff;
const primaries=[red,green,blue];
const channels=n=>[(n>>16)&255,(n>>8)&255,n&255];
const pack=xs=>xs.reduce((n,v)=>256*n+v,0);
const add=(a,b)=>pack(channels(a).map((v,i)=>Math.min(255,v+channels(b)[i])));
const avg=(a,b)=>pack(channels(a).map((v,i)=>Math.round((v+channels(b)[i])/2)));
const pairs=[[0,1],[0,2],[1,2]];
const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
const keys=['0','1','2'];
const hex=n=>'#'+n.toString(16).padStart(6,'0');
const half=x=>pack(channels(x).map(v=>Math.round(v/2)));
const history=c=>c.experiences({limit:64}).reverse();
const swatch=(c,id)=>c.traces().find(t=>t.id===id);
const cost=c=>history(c).reduce((n,row)=>n+row.path.length,0);

function verify(c){
  const rows=history(c), notes=c.traces();
  assert.equal(rows.length,notes.length);
  for(const [i,t] of notes.entries()){
    const row=rows[i];
    assert.equal(t.content,row.output);
    assert.equal(t.refs.at(-1),row.id);
    assert.equal(row.path.length,1);
    assert.equal(c.assess(t.id).status,'available');
    const chain=[...c.connections(t.id)];
    const outcomes=chain.filter(x=>x.kind==='outcome').map(x=>x.id);
    assert.equal(outcomes[0],row.id);
    assert.ok(outcomes.at(-1).startsWith('pair-'));
    if(i<3)assert.equal(t.refs.length,1);
    else {
      assert.equal(t.refs.length,2);
      const previous=swatch(c,t.refs[0]);
      if(row.id.startsWith('redo-')){
        const original=rows.find(x=>x.id===previous.refs.at(-1));
        assert.deepEqual(row.steps,original.steps);
        assert.deepEqual(row.path,original.path);
      }else assert.equal(row.input,previous.content);
    }
  }
}
function checked(snapshot){
  const c=restoreCore(snapshot);
  assert.equal(c.snapshot(),snapshot);
  verify(c);
  return c;
}

function trial(env,mix,order){
  const mapped=order.map(i=>primaries[i]);
  const tools=Object.freeze(Object.fromEntries(keys.map((k,i)=>[k,x=>mix(x,mapped[i])])));
  const agent=createCore({id:`${env}-${order.join('')}`,skills:[...keys,'half'],maxDepth:1});
  function act(c,id,input,key,source,desired){
    const after=key==='half';
    const row=c.act({id,input,path:[key],context:after?'after':'mix',desired},after?{half}:tools);
    const refs=source?[source,row.id]:[row.id];
    const note=c.trace({id:`s-${id}`,content:row.output,refs,needs:[refs]});
    return {row,note};
  }
  const candidates=[];
  for(const [a,b] of pairs){
    const {note}=act(agent,`pair-${a}${b}`,mapped[a],keys[b]);
    for(const third of keys)candidates.push({source:note.id,a,b,third});
  }
  assert.equal(new Set(candidates.map(x=>x.source+x.third)).size,9);
  verify(agent);
  const saved=agent.snapshot(), setup=cost(agent);
  assert.equal(setup,3);

  function branch(mode){
    const c=checked(saved), attempts=[], reads=[];
    const goal=mode==='blind'?undefined:white;
    for(const [i,{source,a,b,third}] of candidates.entries()){
      let base;
      if(mode==='recipe'){
        base=act(c,`redo-${i}`,mapped[a],keys[b],source).note;
      }else{
        base=swatch(c,source);
        reads.push(base.id);
      }
      const {row,note}=act(c,`${mode}-${i}`,base.content,third,base.id,goal);
      const origin=mode==='recipe'?base.refs[0]:base.id;
      attempts.push({origin,tool:row.path[0],output:row.output,id:note.id});
      if(row.met===true)break;
    }
    verify(c);
    const restored=checked(c.snapshot());
    const calls=cost(restored)-setup;
    assert.equal(calls,attempts.length*(mode==='recipe'?2:1));
    assert.equal(reads.length,mode==='recipe'?0:attempts.length);
    const firstWhite=attempts.findIndex(x=>x.output===white);
    const prefix=attempts.map(({origin,tool,output})=>[origin,tool,hex(output)]);
    return {restored,attempts,summary:{firstWhite,calls,reads:reads.length,prefix}};
  }
  const {restored:blind,attempts,summary:scan}=branch('blind');
  assert.equal(attempts.length,9);
  assert.deepEqual(scan.prefix.map(([id,key])=>[id,key]),candidates.map(x=>[x.source,x.third]));
  const hits=attempts.filter(x=>x.output===white);
  const seed=swatch(blind,(hits[0]??attempts.at(-1)).id);
  const seen=new Set([0,...mapped,...history(blind).map(r=>r.output)]);
  const before=cost(blind);
  const {note}=act(blind,'after',seed.content,'half',seed.id);
  verify(blind);
  const final=checked(blind.snapshot());
  const followCalls=cost(final)-before;
  assert.equal(followCalls,1);
  const novelOk=!seen.has(note.content)&&note.content!==white;
  assert.ok(novelOk);
  const chain=[...final.connections(note.id)].map(({id,kind,refs})=>{
    if(kind==='trace')return {id,refs,color:hex(swatch(final,id).content)};
    const [row]=final.experiences({id});
    return {id,input:hex(row.input),tool:row.path[0],output:hex(row.output)};
  });
  assert.equal(chain.length,6);
  const recipe=branch('recipe').summary, sample=branch('sample').summary;
  const end=scan.firstWhite<0?attempts.length:scan.firstWhite+1;
  for(const group of [recipe,sample]){
    assert.equal(group.firstWhite,scan.firstWhite);
    assert.deepEqual(group.prefix,scan.prefix.slice(0,end));
  }
  return {mapping:mapped.map(hex),first:history(agent).map(x=>hex(x.output)),setup,
    blind:scan,whiteCount:hits.length,firstWhiteCalls:hits.length?setup+end:null,recipe,sample,
    follow:{source:seed.id,input:hex(seed.content),calls:followCalls,output:hex(note.content),novelOk,chain}};
}
function run(env,mix){
  const trials=orders.map(order=>trial(env,mix,order));
  const total=group=>trials.reduce((n,t)=>n+t[group].calls,0);
  return {env,orders:trials.length,recipeCalls:total('recipe'),sampleCalls:total('sample'),
    blindCalls:total('blind'),followCalls:total('follow'),trials};
}
console.log(JSON.stringify([run('light',add),run('average',avg)],null,2));
