import {isolate} from './offline.mjs';
import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'G5');
const {default:assert}=await import('node:assert/strict');
const X=Array.from({length:64},(_,i)=>i);
const ops=[x=>(x+1)%64,x=>63-x,x=>(3*x)%64,x=>8*(x%8)+Math.floor(x/8)];
// Independent reference: conditional wrap, bit complement, addition, bit fields.
const ref=[x=>x===63?0:x+1,x=>x^63,x=>(x+x+x)&63,x=>((x&7)<<3)|(x>>>3)];
const exec=(p,x)=>p.reduce((v,i)=>ops[i](v),x);
const expected=(p,x)=>p.reduce((v,i)=>ref[i](v),x);
const table=p=>X.map(x=>expected(p,x));
const all=[];
for(let l=1;l<=3;l++)for(let n=0;n<4**l;n++)all.push([...n.toString(4).padStart(l,'0')].map(Number));
const reps=new Map();
for(const p of all){const t=table(p);assert.deepEqual(t,X.map(x=>exec(p,x)));if(!reps.has(t.join()))reps.set(t.join(),p);}
const macros=[...reps.values()].filter(p=>p.length===3).map((p,id)=>({id,plan:Object.freeze(p)}));
assert.equal(macros.length,40);
const expand=id=>macros[id].plan.slice();
const diff=(p,q)=>p.flatMap((op,i)=>op===q[i]?[]:[i]);
// No fault count or injected program is passed to the decoder.
function decoder(plan){
  const domain=new Map(),points=X.map(()=>new Map());
  function put(map,key,p){if(!map.has(key))map.set(key,[]);map.get(key).push(p);}
  for(const p of all){
    if(p.length!==3||diff(plan,p).length>2)continue;
    const t=table(p);put(domain,t.join(),p);t.forEach((y,x)=>put(points[x],y,p));
  }
  return {full:ys=>domain.get(ys.join()),one:(x,y)=>points[x].get(y)};
}
function classify(plan,matches){
  const positions=[...new Set(matches.map(p=>diff(plan,p).join()))];
  return {positions,exact:matches.length===1};
}
function observe(plan,actual,x){
  let value=x;const flags=[],path=[x],want=[];
  for(let i=0;i<3;i++){
    const target=ref[plan[i]](value);want.push(target);
    value=ops[actual[i]](value);path.push(value);
    if(value!==target)flags.push(i);
  }
  return {value,path,want,flags};
}
function repair(plan,actual,flags){const p=actual.slice();for(const i of flags)p[i]=plan[i];return p;}
const stats=[0,1,2].map(()=>({cases:0,points:0,end:0,local:0,silent:0,cancel:0,allFlags:0,
  pointUnique:0,pointExact:0,pointFixed:0,pointPlanRestored:0,pointRepairWorse:0,
  domainEnd:0,domainLocal:0,domainUnique:0,domainExact:0,domainFixed:0,firstOnlyFixed:0}));
const examples={},cases=[];
for(const {id,plan} of macros){
  const decode=decoder(plan),target=table(plan);
  for(const actual of all.slice(20)){
    const injected=diff(plan,actual);if(injected.length>2)continue;
    const s=stats[injected.length],union=new Set(),ys=[];s.cases++;
    let end=0,local=0,cancel=0,unique=0;
    for(const x of X){
      const o=observe(plan,actual,x),bad=o.value!==target[x],flag=o.flags.length>0;
      ys.push(o.value);o.flags.forEach(i=>union.add(i));s.points++;
      assert(o.flags.every(i=>injected.includes(i)));assert(!bad||flag);
      end+=+bad;local+=+flag;cancel+=+(!bad&&flag);
      s.silent+=+(!flag);s.allFlags+=+(o.flags.length===injected.length);
      const matches=decode.one(x,o.value),c=classify(plan,matches);
      assert(c.positions.includes(injected.join()));unique+=+(c.positions.length===1);s.pointExact+=+c.exact;
      const fixed=repair(plan,actual,o.flags),after=exec(fixed,x);
      s.pointFixed+=+(after===target[x]);s.pointPlanRestored+=+(!diff(plan,fixed).length);
      s.pointRepairWorse+=+(!bad&&after!==target[x]);
      const save=k=>examples[k]??={id,plan,actual,x,expected:target[x],...o,fixed,after};
      if(!bad&&flag)save('cancel');if(!flag&&injected.length)save('silent');
      if(after!==target[x])save('residual');
    }
    const flags=[...union].sort(),matches=decode.full(ys),c=classify(plan,matches);
    assert.deepEqual(flags,injected);assert(c.positions.includes(injected.join()));
    const restored=repair(plan,actual,flags),first=repair(plan,actual,flags.slice(0,1));
    const passes=p=>X.every(x=>exec(p,x)===target[x]);
    assert.deepEqual(restored,plan);assert(passes(restored));
    s.end+=end;s.local+=local;s.cancel+=cancel;s.pointUnique+=unique;
    s.domainEnd+=+(end>0);s.domainLocal+=+(local>0);s.domainUnique+=+(c.positions.length===1);
    s.domainExact+=+c.exact;s.domainFixed++;s.firstOnlyFixed+=+passes(first);
    if(c.positions.length>1)examples.ambiguous??={id,plan,actual,matches,positions:c.positions};
    if(!end&&local)examples.fullCancel??={id,plan,actual,local};
    cases.push({id,actual,flags,end,local,cancel,unique,domainMatches:matches.length,positions:c.positions});
  }
}
assert.deepEqual(stats.map(s=>s.cases),[40,360,1080]);
for(const s of stats){assert.equal(s.end+s.cancel,s.local);assert.equal(s.silent+s.local,s.points);}
// Compare 64 calls per verified ID, not the cost of discovering the target table.
const cost={calls:0,searchCandidates:0,searchChecks:0,searchAtoms:0,cacheLookups:0,cacheSearchAtoms:0,executeAtomsPerArm:0};
function planAgain(truth){
  for(const p of all){cost.searchCandidates++;let ok=true;
    for(const x of X){cost.searchChecks++;cost.searchAtoms+=p.length;if(exec(p,x)!==truth[x]){ok=false;break;}}
    if(ok)return p;
  }
}
for(const {id,plan} of macros){const truth=table(plan);for(const x of X){
  const fresh=planAgain(truth),cached=expand(id);cost.calls++;cost.cacheLookups++;
  assert.deepEqual(fresh,cached);assert.equal(exec(fresh,x),exec(cached,x));cost.executeAtomsPerArm+=cached.length;
}}
console.log(JSON.stringify({macros,stats,examples,cost,cases}));
