import {isolate} from '../../experiments/GC-ROOT-15/offline.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split(' '))assert.equal(process.env[k],root);
isolate(root,'association');
const {createCore,restoreCore}=await import('../../framework/core.mjs');
const load=f=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url)));
const tools={'0':x=>(x+1)%64,'1':x=>63-x,'2':x=>3*x%64,'3':x=>8*(x%8)+Math.floor(x/8)};
const answer=(p,x)=>[...p].reduce((v,i)=>tools[i](v),x);
const config={id:'archive',skills:Object.keys(tools),maxDepth:4};
const bud=load('../skill-bud/results.json'),expected=load('./results.json');
let checked=0,read=0,linked=0;
for(let s=0;s<8;s++){
  // Replay each original history separately; combine only its two old episodes
  // as a synthetic archive. Replaying them consecutively would change choices.
  const events=[],probes=new Map();
  for(const [p,start,first,again] of bud){
    if(start!==s)continue;
    const agent=createCore(config),context='lab',goal=String(parseInt(p,4));
    const trial=(id,input,demos,task,revise=false)=>agent.practice({id,goal:task,context,input,
      examples:demos.map(x=>[x,answer(p,x)]),budget:2,revise},tools,y=>y===answer(p,input));
    for(const [r,reference] of [[trial(goal+'a',s+8,[s],goal),first],[trial(goal+'b',s+16,[],goal),again]]){
      assert.deepEqual(r.attempts.map(a=>[a.path.join(''),a.ok]),reference[0].map(a=>a.slice(0,2)));
      events.push(r);
    }
    const newer=trial('new',s+56,[s+24,s+32,s+40,s+48],'probe',true);
    if(newer.ok)probes.set(newer.attempts.at(-1).path.join(''),agent.snapshot());
  }
  const archive=restoreCore(JSON.stringify({version:2,config,events,memory:{observations:[],timeline:events.map(e=>['practice',e.id])}}));
  const open=new Set();
  for(let i=0;i<64;i++){
    const scope={context:'lab',goal:String(i)};
    let latest;
    for(const point of archive.associate({...scope,ok:true})){
      if(point.kind==='practice'){latest=point;break;}
    }
    if(!latest||archive.review(latest,tools,scope).status==='conflict')open.add(i);
  }
  for(const [path,snapshot] of probes){
    // Keep the source timeline intact. The remaining archival rows carry
    // disjoint IDs and do not supply any new labels for the probe itself.
    const data=JSON.parse(snapshot),present=new Set(data.events.map(e=>e.id));
    for(const e of events)if(!present.has(e.id)){
      data.events.push(e);data.memory.timeline.push(['practice',e.id]);
    }
    const c=restoreCore(JSON.stringify(data));
    const ref=c.experiences({id:'new'}).find(a=>a.ok),before=c.snapshot();
    assert.equal(ref.path.join(''),path);
    const ids=[],matches=[];
    for(const scope of c.related(ref,tools,s)){
      if(scope.context!=='lab'||!open.has(Number(scope.goal)))continue;
      ids.push(Number(scope.goal));
      if(c.review(ref,tools,scope).status==='compatible')matches.push(Number(scope.goal));
    }
    assert.equal(c.snapshot(),before);
    const row=expected.find(([t,q])=>t===s&&q===path);
    if(s===0&&path==='100'){
      assert(matches.includes(16));
      console.log('archive 0, path 100: compatible ids',matches.slice().sort((a,b)=>b-a));
    }
    assert.deepEqual(new Set(ids),new Set(row[3]));assert.equal(ids.length,row[3].length);
    assert.deepEqual(new Set(matches),new Set(row[4]));assert.equal(matches.length,row[4].length);
    checked++;read+=ids.length;linked+=matches.length;
  }
}
assert.equal(checked,344);console.log({checked,read,linked});
for(const [i,state] of load('../skill-revise/continuations.json').entries()){
  const c=restoreCore(JSON.stringify(state)),before=c.snapshot();
  const ref=c.experiences({id:'repeat'})[0],scope={goal:'b',context:'lab'};
  const prior=c.experiences({id:'new'})[0];
  const suggested=[...c.related(ref,tools,24+i)].some(s=>s.goal==='b');
  const old=c.review(prior,tools,scope),candidate=c.review(ref,tools,scope);
  assert.equal(suggested,Boolean(i));
  assert.equal(old.status,i?'conflict':'compatible');
  assert.equal(candidate.status,i?'compatible':'conflict');
  assert.equal(c.snapshot(),before);
  console.log('scope b',i,'linked',suggested,'old',old.status,'new',candidate.status);
}
