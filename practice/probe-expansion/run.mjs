import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const root=process.cwd(), keys=['HOME','USERPROFILE','DSH_HOME','TMPDIR','TEMP','TMP'];
assert.deepEqual(readdirSync(root),[]);
assert.deepEqual(Object.keys(process.env).sort(),keys.sort());
for(const k of keys) assert.equal(process.env[k],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'probe-expansion');
const {restoreCore}=await import('../../framework/core.mjs');
const {read,steps}=await import('../local-uncertainty/reader.mjs');
const {decide}=await import('../open-probes/select.mjs');
const {environments,toolsFor}=await import('../local-uncertainty/worlds.mjs');
const load=name=>JSON.parse(readFileSync(new URL(`../${name}/results.json`,import.meta.url),'utf8'));
const old=load('cross-canvas');
const src=old.reports.find(w=>w.world==='stress').arms.find(a=>a.name==='G'&&!a.reverse).continued;
const timeline=src.timeline.map(i=>old.records[i]);
const base=JSON.stringify({version:src.version,config:old.config,events:[],memory:{observations:[],timeline}});
const project=({id,context,input,path,steps})=>({id,n:Number(context),x:input,path:path.join(''),out:steps.slice(1)});
const history=timeline.filter(([kind])=>kind==='outcome').map(([,row])=>project(row));
const r=read(history), pool=xs=>xs.map(x=>({n:x===19?3:5,x}));
const reserve=[11,65,67,9], starts=[35,7,33];
assert.equal(r.facts.length,139);
function seal(o){
  if(o && typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(seal);Object.freeze(o);}
  return o;
}
function study(world){
  const tools=toolsFor(world,5), paths=[], cache=new Map();
  function act(snapshot,rows,x){
    const key=JSON.stringify([...rows.map(a=>a.x),x]);
    if(!cache.has(key)){
      const core=restoreCore(snapshot), id=`extra${rows.length}`;
      assert.equal(core.snapshot(),snapshot);
      rows.forEach(a=>assert.deepEqual(project(core.result(a.id)),a));
      const row=project(core.act({context:'5',id,input:x,path:[r.affected[0]]},tools));
      const added=[...rows,row], next=core.snapshot();
      cache.set(key,{snapshot:next,rows:added});
    }
    return cache.get(key);
  }
  function save({rows,snapshot},available){
    const state=decide(history,rows,pool(available));
    const restored=restoreCore(snapshot);
    assert.deepEqual(decide(history,rows.map(a=>project(restored.result(a.id))),pool(available)),state);
    assert.equal(restored.snapshot(),snapshot);
    return paths.push({rows,keep:state.screen.keep,stop:state.stop??'budget',options:state.options})-1;
  }
  const trials=starts.map(x=>{
    const first=decide(history,[],pool([x]));
    assert.equal(first.screen.keep.length,6); assert.equal(first.next,x);
    const prefix=act(base,[],x), {rows,snapshot}=prefix;
    const none=save(prefix,[x]), same=save(prefix,[x,19]);
    const trial={x,none,same};
    if(paths[none].stop!=='exhausted') return trial;
    assert.equal(paths[same].stop,'same');
    const append=y=>act(snapshot,rows,y);
    const repeat=save(append(x),[]);
    const fixed=reserve.map(y=>save(append(y),[]));
    const adaptive=[reserve,reserve.toReversed()].map(order=>{
      const q=decide(history,rows,pool(order));
      const branch=q.next===null?prefix:append(q.next);
      const id=save(branch,order);
      const passive=restoreCore(snapshot);
      if(q.next!==null) passive.trace({id:'passive',refs:[],content:JSON.stringify(branch.rows[1])});
      const received=[project(passive.result('extra0'))];
      if(q.next!==null) received.push(JSON.parse(passive.fragment('passive').content));
      assert.deepEqual(received,branch.rows);
      assert.deepEqual(decide(history,received,pool(order)).screen.keep,paths[id].keep);
      return {id,next:q.next,options:q.options};
    });
    return {...trial,repeat,fixed,adaptive};
  });
  const checks=[[7,33],[33,7]].map(([second,forced])=>{
    const order=pool(second===7?[35,7,33,19]:[19,33,7,35]);
    let p={snapshot:base,rows:[]};
    for(const x of [35,second]){
      const q=decide(history,p.rows,order);
      if(q.stop) return {skip:q.stop};
      assert.equal(q.next,x); p=act(p.snapshot,p.rows,x);
    }
    if(decide(history,p.rows,order).stop!=='one') return {skip:'not unique'};
    return {before:save(p,[forced]),after:save(act(p.snapshot,p.rows,forced),[])};
  });
  return {paths,trials,checks,calls:cache.size};
}
const runs=seal(environments.map(study));
const archive=load('local-uncertainty'), {questions}=archive;
const forecasts=seal(runs.map(run=>run.paths.map(({keep,rows})=>{
  const extra=steps(rows), ids=r.screen(r.screen(r.models.map((_,i)=>i),r.facts).keep,extra).keep;
  assert.deepEqual(ids,keep);
  return r.forecast('rules',ids,questions,extra).map(v=>v.answer);
})));
const {matches}=await import('../local-uncertainty/score.mjs');
const scores=runs.map(({paths,trials,checks},j)=>{
  const truth=archive.scores[j].truth;
  const tables=paths.map(({rows,keep},k)=>{
    const facts=steps(rows), counts={}, overlap=[], labels=[];
    questions.forEach((q,i)=>{
      const a=forecasts[j][k][i],out=truth[i].out;
      const col=a===null?2:a===out.at(-1)?0:1;
      (counts[q.group]??=[0,0,0])[col]++;
      const hits=matches(q,out,facts);
      if(hits.some(Boolean)) overlap.push([i,hits]);
      if(q.group==='new') labels.push(col);
    });
    assert.equal(labels.length,72);
    assert.deepEqual([counts.pixel,counts.seen,counts.replay],[[136,0,0],[3,0,0],[1,0,0]]);
    return {counts,labels,overlap,fallback:!keep.length};
  });
  function delta(a,b){
    const m=Array.from({length:3},()=>[0,0,0]);
    tables[a].labels.forEach((v,i)=>m[v][tables[b].labels[i]]++);
    return m;
  }
  const changes=trials.map(({none,same,repeat,fixed,adaptive})=>{
    assert.deepEqual(forecasts[j][none],forecasts[j][same]);
    if(!fixed) return null;
    assert.deepEqual(forecasts[j][none],forecasts[j][repeat]);
    const mean=[0,1,2].map(c=>fixed.reduce((n,k)=>n+tables[k].counts.new[c]/4,0));
    return {mean,delta:[repeat,...fixed,...adaptive.map(a=>a.id)].map(k=>delta(none,k))};
  });
  return {tables,changes,checks:checks.map(c=>c.skip?null:delta(c.before,c.after))};
});
assert.deepEqual(readdirSync(process.cwd()),[]);
console.log(JSON.stringify({protocol:'0429bee',environments,reserve,starts,runs,scores}));
