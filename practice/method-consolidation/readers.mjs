import assert from 'node:assert/strict';
import {freeze,hash} from '../tool-branches/practice.mjs';

export const names=['answer','scan','retry','B3b','table','expand','rebuild'];
export const groups=['k7','q3'];
const version='B3b-1';
const pool=[['w','h'],['z','n']];
const branches=j=>j===2?[0,1]:[j];
export const meter=()=>({reads:0,writes:0,members:0,comparisons:0,assess:0,scope:0,retry:0,execute:0});
export function add(a,b,n=1){for(const k in a)a[k]+=n*b[k];return a;}
export const bytes=x=>Buffer.byteLength(JSON.stringify(x));
const status=(core,id,c)=>{c.assess++;return core.assess(id);};
const trace=(core,id,c)=>{c.reads++;return core.fragment(id);};
const op=(core,id,c)=>{c.reads++;return core.result(id);};
const open=(core,id,c)=>status(core,id,c).status==='available';
const original=id=>/^(k7|q3):\d+\?$/.test(id);
const demo=r=>original(r.id)||r.aspects?.[0]==='C1-demo';

// Added records carry task, version, distinct origin and a reference to the original picture.
export function extra(core,j,kind){
  const slot=groups[j]+':0', source=slot+'?', label=core.fragment(source).content;
  const alt=pool[j].map(s=>core.result(slot+s).output).find(y=>y!==label);
  assert.notEqual(alt,undefined);
  return {id:'extra',context:kind==='other'?'other-task':groups[j],content:kind==='echo'?label:alt,
    aspects:['C1-demo',version,kind==='echo'?source:'independent'],refs:kind==='echo'?[slot,source]:[slot],needs:[[slot]]};
}
function scope(core,r,c){
  const slot=r.refs[0], input=trace(core,slot,c);
  const [task,v,source]=original(r.id)?[input.context,version,r.id]:[r.context,r.aspects[1],r.aspects[2]];
  const j=groups.indexOf(task);
  if(j<0||v!==version||input.context!==task)return null;
  const x=input.content;
  // The slot must lead to actions from this exact task and whole input, not just the same numeric output.
  return {j,slot,x,source};
}
function evidence(core,r,s,c,retry){
  const {slot,j,x}=s;
  return pool[j].map(code=>{
    const id=slot+code, row=op(core,id,c);
    assert.equal(row.context,groups[j]);assert.equal(row.input,x);assert.deepEqual(row.path,[code]);
    assert.ok(open(core,id,c));
    let y=row.output;
    if(retry){y=retry[code](x);c.retry++;}
    c.comparisons++;return y===r.content;
  });
}
const blank=()=>pool.map(p=>Object.fromEntries(p.map(k=>[k,{yes:{},no:{}}])));
function put(table,j,id,bits,c){
  pool[j].forEach((k,i)=>{
    const bucket=table[j][k][bits[i]?'yes':'no'];
    assert.ok(!Object.hasOwn(bucket,id));bucket[id]=true;c.writes++;
  });
}
function remove(table,j,id,c){
  for(const k of pool[j]){
    const {yes,no}=table[j][k];c.reads++;
    const bucket=Object.hasOwn(yes,id)?yes:no;
    assert.ok(Object.hasOwn(bucket,id));delete bucket[id];c.writes++;
  }
}
// Per-source memberships are durable only on construction/revision; scans use scratch rows.
export function rebuild(core,timeline,c,which=[0,1],retry=null,scratch=false){
  const table=blank(),seen=new Set();
  for(const [kind,r] of timeline){
    c.reads++;
    if(kind!=='trace'||!demo(r)||!open(core,r.id,c))continue;
    const s=scope(core,r,c);if(!s||!which.includes(s.j))continue;
    const key=JSON.stringify([s.j,s.x,s.source]);if(seen.has(key))continue;
    seen.add(key);
    const bits=evidence(core,r,s,c,retry);
    put(table,s.j,r.id,bits,scratch?meter():c);
  }
  return table;
}
export function revise(core,table,event,c){
  c.reads++;
  const id=event.hold??(event.release?trace(core,event.release,c).hold:event.id);
  const r=trace(core,id,c), s=scope(core,r,c);
  if(!s)return;
  if(s.source!==id&&r.refs.includes(s.source)){
    const prior=trace(core,s.source,c), old=scope(core,prior,c);
    assert.equal(old.x,s.x);assert.equal(old.j,s.j);assert.equal(prior.content,r.content);
    if(open(core,prior.id,c))return;
  }
  if(!open(core,id,c))remove(table,s.j,id,c);
  else put(table,s.j,id,evidence(core,r,s,c),c);
}
const order=new Intl.Collator('en',{numeric:true});
const bySlot=order.compare;
export function selection(table,j,c){
  const stats=pool[j].map(k=>{
    c.reads++;
    const yes=Object.keys(table[j][k].yes), no=Object.keys(table[j][k].no);
    c.members+=yes.length+no.length;
    return {code:k,yes:yes.sort(bySlot),no:no.sort(bySlot)};
  });
  const winners=stats.filter(a=>a.yes.length&&!a.no.length);
  return {pick:winners.length===1?winners[0].code:null,stats};
}
export function construct(core,timeline,name,c){
  if(name==='answer'){
    const table={};
    for(const [kind,row] of timeline){
      c.reads++;if(kind!=='outcome'||row.context!=='k7:q3')continue;
      const ids=[groups[0]+':'+row.id.slice(1)+row.path[0],groups[1]+':'+row.id.slice(1)+row.path[1],row.id];
      ids.forEach((id,j)=>{
        const a=op(core,id,c);assert.equal(a.input,row.input);
        table[j+':'+a.input]={id,y:a.output};c.writes++;
      });
    }
    assert.equal(Object.keys(table).length,114);return table;
  }
  if(['table','expand','rebuild'].includes(name)){
    const summary=rebuild(core,timeline,c);
    if(name==='expand'){
      const link=trace(core,'link',c);
      const refs=link.refs.map((id,j)=>{const a=trace(core,id,c);assert.equal(id,groups[j]+'!');return {id,code:a.content,branch:j};});
      assert.equal(link.content,refs.map(a=>a.code).join(''));c.writes++;
      return {summary,link:{id:link.id,refs}};
    }
    return summary;
  }
  return null;
}
// Count dependency vertices separately from API calls; do not substitute the counts for assess().
function legacy(core,j,c){
  const path=[];
  for(const b of branches(j)){
    const id=groups[b]+'!',g=trace(core,id,c), st=status(core,id,c);
    c.scope+=1+5*g.needs.length;
    if(st.status!=='available'){path.push(null);continue;}
    const [route]=status(core,id,c).routes;c.scope+=1+5*g.needs.length;
    assert.ok(route.length);path.push({pick:g.content,route:route[0],available:st.routes.flat()});
  }
  if(j===2){
    const link=trace(core,'link',c);c.scope+=383;
    assert.equal(open(core,'link',c),path.every(Boolean));
    if(path.every(Boolean))assert.equal(link.content,path.map(a=>a.pick).join(''));
  }
  return path;
}
function plans(core,timeline,kit,name,state,j,c){
  if(name==='B3b')return legacy(core,j,c);
  const bs=branches(j);
  const t=name==='scan'||name==='retry'?rebuild(core,timeline,c,bs,name==='retry'?kit:null,true):name==='expand'?state.summary:state;
  if(name==='expand')c.reads++;
  return bs.map(b=>{
    const a=selection(t,b,c);
    if(name==='expand'){
      const ref=state.link.refs[b];assert.equal(ref.branch,b);
      if(a.pick!==ref.code)a.pick=null;
      a.method=ref.id;
      // A single distinguishing witness plus both aggregate veto checks; no claim of reading every original.
      if(a.pick){
        const yes=a.stats.find(s=>s.code===a.pick).yes, no=a.stats.find(s=>s.code!==a.pick).no;
        a.witness=yes.find(id=>{c.members++;return no.some(v=>{c.members++;return v===id;});});assert.ok(a.witness);
      }
    }
    return a;
  });
}
function expand(core,link,plan,steps,c){
  const root=trace(core,link.id,c);
  const used=plan.map((a,i)=>{
    const g=trace(core,a.method,c), demo=trace(core,a.witness,c), slot=demo.refs[0];
    const match=trace(core,slot+'=',c), input=trace(core,slot,c);
    assert.ok(root.refs.includes(g.id)&&g.refs.includes(match.id)&&match.refs.includes(demo.id));
    assert.ok(open(core,match.id,c)&&open(core,demo.id,c));
    const options=pool[groups.indexOf(input.context)].map(s=>{
      const raw=op(core,slot+s,c);assert.ok(match.refs.includes(raw.id));
      assert.equal(raw.input,input.content);assert.equal(raw.context,input.context);assert.ok(open(core,raw.id,c));
      c.comparisons++;assert.equal(raw.output===demo.content,s===a.pick);
      return [raw.id,raw.output];
    });
    assert.equal(g.content,a.pick);
    return {method:g.id,code:a.pick,from:steps[i],to:steps[i+1],match:match.id,slot,input:input.content,options,source:demo.id,label:demo.content};
  });
  return {link:root.id,used};
}
export function predict(core,timeline,kit,name,state,inputs){
  const query=meter(),unfold=meter(), decisions=[], basis=[], proof=[];
  const hashes=new Map();
  function intern(a){
    const text=JSON.stringify(a);if(!hashes.has(text)){hashes.set(text,basis.length);basis.push(a);}
    return hashes.get(text);
  }
  for(const x of inputs)for(const j of [0,1,2]){
    if(name==='answer'){
      query.reads++;const old=state[j+':'+x];decisions.push([x,j,old?.y??null,old?.id??null]);continue;
    }
    const plan=plans(core,timeline,kit,name,state,j,query), key=intern(plan);
    if(plan.some(a=>!a?.pick)){decisions.push([x,j,null,key]);continue;}
    const path=plan.map(a=>a.pick), steps=[x];
    for(const code of path){steps.push(kit[code](steps.at(-1)));query.execute++;}
    const row=[x,j,steps.at(-1),key,path,steps];decisions.push(row);
    if(name==='expand')proof.push([decisions.length-1,expand(core,state.link,plan,steps,unfold)]);
  }
  const data=freeze({decisions,basis,proof});
  return {data,sha256:hash(data),query,unfold};
}
