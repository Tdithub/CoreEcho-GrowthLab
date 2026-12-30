import fs from 'node:fs';
import assert from 'node:assert/strict';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),['DSH_HOME','HOME','TEMP','TMP','TMPDIR','USERPROFILE']);
for(const v of Object.values(process.env))assert.equal(v,root);
isolate(root,'combine');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const skills=[...'abcdef'],black=0,white=0xffffff;
const rgb=f=>[16,8,0].reduce((v,s)=>256*v+Math.round(f(x=>(x>>s)&255)),0);
const mix=(ink,w)=>x=>rgb(ch=>(ch(x)+w*ch(ink))/(1+w));
const original={a:mix(0x284dd2,1),b:mix(0xfff9e9,3),c:mix(0xf44258,1),
  d:mix(0x284dd2,3),e:mix(0xf44258,3),f:mix(0xfff9e9,1)};
const changed={...original,a:original.d,d:original.a};
const steps=(prefix,n)=>n?skills.flatMap(s=>steps([...prefix,s],n-1)):[prefix];
const apply=(path,x,tools)=>path.reduce((v,s)=>tools[s](v),x);
const distance=(x,y)=>[16,8,0].reduce((v,s)=>v+Math.abs(((x>>s)&255)-((y>>s)&255)),0);
const c=createCore({id:'palette-six',skills,maxDepth:3});
for(const [context,input] of [['dark',black],['light',white]])for(const s of skills){
  const row=c.act({id:context+s,context,input,path:[s]},original);
  assert.equal(row.met,null);assert.equal(row.ok,null);
}
const frozen=c.snapshot();

// Each fitted function gets recorded colors only, never the hidden mixing tools.
function model(agent,mode){
  if(mode==='fixed')return null;
  const samples=[...agent.associate({ok:null})];
  const sample=(input,s)=>samples.find(r=>r.input===input&&r.path[0]===s).output;
  return Object.fromEntries(skills.map((s,i)=>{
    const lo=sample(black,s),hi=sample(white,mode==='shuffle'?skills[(i+1)%skills.length]:s);
    return [s,x=>{
      if(mode==='single')return distance(x,black)<=distance(x,white)?lo:hi;
      return rgb(ch=>ch(lo)+(ch(hi)-ch(lo))*ch(x)/255);
    }];
  }));
}
function rank(paths,estimated,desired,reverse){
  const ids=paths.map((_,i)=>i);
  if(reverse)ids.reverse();
  if(estimated)ids.sort((i,j)=>distance(estimated[i],desired)-distance(estimated[j],desired));
  return ids.slice(0,2).map(i=>paths[i]);
}
function trial(input,desired,plans,tools){
  const branch=restoreCore(frozen);
  const request={context:'painting',input,desired};
  const start=branch.snapshot();
  assert.deepEqual(branch.suggest(request),[]);
  assert.equal(branch.snapshot(),start);
  let used=0,met=false;
  for(const path of plans){
    const r=branch.act({...request,id:`try${++used}`,path},tools);
    assert.equal(r.ok,null);assert.equal(r.expected,null);
    if(r.met){met=true;break;}
  }
  const old={context:'dark',input:black,path:['a']};
  const forecast=branch.expect(old);
  assert.deepEqual(forecast,c.expect(old));
  const back=branch.act({...old,id:'back',desired:forecast.output},original);
  assert.equal(back.met,true);
  return {first:met&&used===1,met,used};
}

const base=0x638659;
const shorter=new Set([base,...steps([],1).map(p=>apply(p,base,original))]);
for(const depth of [2,3]){
  const paths=steps([],depth);
  const all=new Set(paths.map(p=>apply(p,base,original)));
  assert.deepEqual(new Set(paths.map(p=>apply(p,base,changed))),all);
  const goals=[...all].filter(x=>!shorter.has(x)).sort((a,b)=>a-b);
  for(const x of all)shorter.add(x);
  const misses=new Set();
  for(const mode of ['fixed','single','shuffle','paired']){
    const fit=model(c,mode),estimated=fit&&paths.map(p=>apply(p,base,fit));
    assert.equal(c.snapshot(),frozen);
    for(const reverse of [false,true]){
      const tally=()=>({first:0,met:0,calls:0});
      const stable=tally(),shift=tally();
      let lost=0,gained=0;
      for(const desired of goals){
        const plans=rank(paths,estimated,desired,reverse);
        const run=(tools,t)=>{
          const r=trial(base,desired,plans,tools);
          t.first+=Number(r.first);t.met+=Number(r.met);t.calls+=depth*r.used;
          return r.met;
        };
        const left=run(original,stable),right=run(changed,shift);
        if(mode==='paired'&&!left)misses.add(desired);
        if(left&&!right)lost++;
        if(right&&!left)gained++;
      }
      assert.equal(stable.met-lost+gained,shift.met);
      console.log(JSON.stringify({depth,mode,reverse,paths:paths.length,goals:goals.length,stable,shift,lost,gained}));
    }
  }
  // Post-test diagnostics stay outside every learning branch and cannot change plans.
  for(const desired of misses){
    const fit=model(c,'paired'),estimated=paths.map(p=>apply(p,base,fit));
    const inspect=reverse=>rank(paths,estimated,desired,reverse).map(p=>({
      path:p.join(''),predicted:apply(p,base,fit),actual:apply(p,base,original)
    }));
    console.log(JSON.stringify({depth,desired,forward:inspect(false),reverse:inspect(true)}));
  }
}
assert.equal(c.snapshot(),frozen);
