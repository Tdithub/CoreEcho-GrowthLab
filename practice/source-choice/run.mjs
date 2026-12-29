import fs from 'node:fs';
import assert from 'node:assert/strict';
import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),['DSH_HOME','HOME','TEMP','TMP','TMPDIR','USERPROFILE']);
for(const value of Object.values(process.env))assert.equal(value,root);
isolate(root,'source-choice');
const {restoreCore}=await import('../../framework/core.mjs');
const saved=JSON.stringify(JSON.parse(fs.readFileSync(new URL('../color-outcome/results.json',import.meta.url),'utf8')).initial);
const mix=ink=>x=>[16,8,0].reduce((n,s)=>n*256+Math.round((((x>>s)&255)+((ink>>s)&255))/2),0);
const a=mix(0x284dd2),b=mix(0xfff9e9);
const goal={context:'palette',input:0x8e4895,desired:0xc7a1bf};
const query={context:goal.context,input:goal.input,path:['b']};

// External thought experiment: a visible step can suggest a standalone trial.
function imagine(c,repeats,partial){
  const notes=[];
  for(const r of c.associate({ok:null})){
    if(r.path.length<2)continue;
    const j=r.path.length-1;
    const recall={origin:r.id,step:j,context:r.context,output:r.output};
    if(!partial)Object.assign(recall,{input:r.steps[j],skill:r.path[j]});
    notes.push(recall);
    if(recall.input===undefined)continue;
    notes.push({from:notes.length-1,proposal:{context:recall.context,input:recall.input,skill:recall.skill,output:recall.output}});
    for(let i=0;i<repeats;i++)notes.push({from:notes.length-1});
  }
  return notes;
}
function choose(c,notes,request,mode){
  const direct=c.suggest(request);
  if(direct.length)return direct[0][0];
  if(mode!=='blind')for(const {proposal:p} of notes){
    if(p&&p.context===request.context&&p.input===request.input&&p.output===request.desired&&
       c.expect({...request,path:[p.skill]}).status==='unknown')return p.skill;
  }
  return ['a','b'].find(s=>c.expect({...request,path:[s]}).status==='unknown');
}
function run(mode,repeats,world){
  const c=restoreCore(saved),before=c.snapshot();
  const notes=imagine(c,repeats,mode==='partial');
  assert.equal(c.snapshot(),before);
  assert.equal(c.expect(query).status,'unknown');
  assert.deepEqual(c.suggest(goal),[]);
  const frozen=JSON.stringify(notes);
  const first=choose(c,notes,goal,mode);
  const claims=[];
  const origins=new Set();
  for(const [i,n] of notes.entries()){
    let j=i;
    while(notes[j].from!==undefined){assert.ok(notes[j].from<j);j=notes[j].from;}
    origins.add(notes[j].origin);
    if(mode==='promote'&&n.from!==undefined)claims.push(notes[j].output);
  }
  assert.deepEqual([...origins],['both']);
  // Negative control only: the outer reader falsely treats each derivative as a test.
  const falseClaims=claims.length,claimed=new Set(claims);
  const tools=world==='stable'?{a,b}:{a:b,b:a};
  const r=c.act({...goal,id:'trial',path:[first]},tools);
  assert.equal(r.expected,null);
  if(first==='b')claimed.add(r.output);
  const restored=restoreCore(c.snapshot());
  const next=choose(restored,JSON.parse(frozen),goal,mode);
  assert.equal(JSON.stringify(notes),frozen);
  assert.equal([...restored.associate({ok:null})].length,4);
  assert.equal(restored.expect({...goal,path:[first]}).output,r.output);
  assert.equal(first,['partial','blind'].includes(mode)?'a':'b');
  assert.equal(r.met,(world==='stable')===(first==='b'));
  assert.equal(next,world==='stable'?'b':'a');
  assert.equal(claimed.size>1,mode==='promote'&&world==='swapped');
  const probe=restoreCore(restored.snapshot()).act({...goal,id:'probe',path:[next]},tools);
  assert.equal(probe.met,true);
  return {mode,repeats,world,first,met:r.met,next,probeMet:probe.met,falseClaims,falseConflict:claimed.size>1};
}
for(const mode of ['blind','partial','proposal','promote'])for(const repeats of [0,10]){
  const pair=['stable','swapped'].map(w=>run(mode,repeats,w));
  assert.equal(pair[0].first,pair[1].first);
  for(const row of pair)console.log(JSON.stringify(row));
}
