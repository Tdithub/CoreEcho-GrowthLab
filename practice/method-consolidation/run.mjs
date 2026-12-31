import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const k of 'HOME USERPROFILE DSH_HOME TMPDIR TEMP TMP'.split(' '))assert.equal(process.env[k],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'C1');
const {continueMain,freeze,hash,digits}=await import('../tool-branches/practice.mjs');
const {restoreCore}=await import('../../framework/core.mjs');
const {names,groups,meter,add,bytes,construct,extra,revise,rebuild,selection,predict}=await import('./readers.mjs');
const archive=fs.readFileSync(new URL('../tool-branches/results.json',import.meta.url),'utf8');
assert.equal(hash(archive),'0c29c7cbccf506b021bef693974b4686c38fa26a52d2ed9f95a60f5d7f888937');
const prior=JSON.parse(archive);
function enumerate(layout){
  const out=[];
  for(let i=0;i<81;i++){
    const cells=Array(9).fill('0'), s=i.toString(3).padStart(4,'0');
    if(!s.includes('1')||!s.includes('2')||s.split('0').length>2)continue;
    layout.forEach((p,k)=>cells[p]=s[k]);out.push(10000+parseInt(cells.join(''),3));
  }
  assert.equal(out.length,38);return out;
}
const [R,T,U,N]=[...prior.layouts,[0,4,7,8]].map(enumerate);
assert.deepEqual(R,prior.train);
assert.deepEqual([T,U],prior.audits.map(rows=>rows.map(r=>r.x)));
assert.equal(new Set([...R,...T,...U,...N]).size,152);
const inputs=freeze(R.flatMap((x,i)=>[x,N[i]]));
const reports=[], costs=[], scores=[], routes=[], examples=[];
const indices=new Map();
function intern(rows,value){
  if(!indices.has(rows))indices.set(rows,new Map());
  const key=JSON.stringify(value), map=indices.get(rows);
  if(!map.has(key)){map.set(key,rows.length);rows.push(value);}
  return map.get(key);
}
const tableOf=(state,name)=>name==='expand'?state.summary:state;
const select=table=>groups.map((_,j)=>selection(table,j,meter()));
const entries=fn=>Object.fromEntries(names.map(name=>[name,fn(name)]));
function ledger(build,revision,run,state){
  const {query,unfold}=run;
  const total=n=>add(add(add(meter(),build),revision),query,n);
  return intern(costs,{build,revision:{...revision},query,additionalBytes:state?bytes(state):0,
    total1:total(1),total10:total(10),unfold1:unfold,unfold10:add(meter(),unfold,10)});
}
function investigate(index,report){
  const {core,kit}=continueMain(index,report), clean=core.snapshot();
  const original=JSON.parse(clean).memory.timeline;
  assert.equal(hash(clean),report.lines.main.stages[2].sha256);
  const stages=report.lines.main.stages.map(s=>s.sha256);
  const commonBuild={writes:original.length,comparisons:report.lines.main.cost.reduce((n,t)=>n+(t.comparisons??0),0),
    calls:report.lines.main.cost.reduce((n,t)=>n+t.calls,0)};
  assert.deepEqual(commonBuild,{writes:459,comparisons:152,calls:228});
  assert.equal(commonBuild.calls,original.reduce((n,[kind,r])=>n+(kind==='outcome'?r.path.length:0),0));
  const build=entries(meter), initial=entries(n=>construct(core,original,n,build[n]));
  const points=[],sequences=[];
  let baseline;
  function branch(j,kind){
    const copy=restoreCore(clean), state=structuredClone(initial), revisions=entries(meter), events=[];
    assert.equal(copy.snapshot(),clean);
    let snapshot=clean, timeline=original;
    function update(event){
      const row=copy.trace(event);snapshot=copy.snapshot();timeline=JSON.parse(snapshot).memory.timeline;
      assert.deepEqual(timeline.at(-1),['trace',row]);
      const delta={};
      for(const n of ['table','expand','rebuild']){
        const c=meter();
        if(n==='rebuild')state[n]=rebuild(copy,timeline,c);
        else revise(copy,tableOf(state[n],n),row,c);
        add(revisions[n],c);delta[n]=intern(costs,c);
      }
      const expected=select(state.rebuild);
      for(const n of ['table','expand'])assert.deepEqual(select(tableOf(state[n],n)),expected);
      assert.deepEqual(expected[1-j],select(initial.table)[1-j]);
      const label=initial.expand.link.refs[j].code;
      const active=expected[j].stats.find(a=>a.code===label);
      events.push([row.id,active.yes.length,active.no.length,delta.table,delta.expand,delta.rebuild]);
    }
    function check(point,count,conflict=false){
      assert.equal(copy.snapshot(),snapshot);
      assert.deepEqual(timeline.slice(0,original.length),original);
      assert.equal(timeline.length,original.length+events.length);
      const frozen=freeze(structuredClone(state)), before=hash(frozen);
      const runs=entries(n=>predict(copy,timeline,kit,n,frozen[n],inputs));
      assert.equal(copy.snapshot(),snapshot);assert.equal(hash(frozen),before);
      assert.equal(runs.scan.sha256,runs.retry.sha256);
      for(const n of ['table','rebuild'])assert.equal(runs[n].sha256,runs.scan.sha256);
      const ref=runs.scan.data;
      const selected=select(state.rebuild);
      const replay=restoreCore(snapshot);
      assert.equal(replay.snapshot(),snapshot);
      assert.deepEqual(select(rebuild(replay,JSON.parse(replay.snapshot()).memory.timeline,meter())),selected);
      for(const id of ['k7!','q3!','link'])assert.deepEqual(replay.assess(id),copy.assess(id));
      const stats=selected[j].stats.find(a=>a.code===initial.expand.link.refs[j].code);
      assert.deepEqual([stats.yes.length,stats.no.length],[count,Number(conflict)]);
      assert.equal(Boolean(selected[j].pick),count>0&&!conflict);
      assert.deepEqual(selected[1-j],select(initial.table)[1-j]);
      if(!baseline)baseline=entries(n=>runs[n].data);
      const unaffected=kind==='echo'||kind==='other'||point==='restored'||point==='counterHeld';
      const methods=entries(n=>{
        const run=runs[n], data=run.data;
        const grading=score(data,ref,baseline[n],report.target,j,unaffected,n);
        grading.forEach((s,k)=>{
          const relevant=k%3!==1-j,old=k<3;
          const stale=relevant&&((n==='B3b'&&conflict)||(n==='answer'&&old&&(conflict||count===0)));
          assert.equal(s[3],stale?38:0);
          if(n==='B3b')assert.equal(s[2],relevant&&!count?38:0);
          if(n==='expand')assert.equal(s[5],s[0]);
        });
        assert.equal(hash(data),run.sha256);
        if(unaffected)assert.equal(run.sha256,hash(baseline[n]));
        const proof=data.proof.find(([k])=>data.decisions[k][1]===2&&data.decisions[k][0]===N[0]);
        return [intern(scores,grading),ledger(build[n],revisions[n],run,state[n]),run.sha256,
          intern(routes,data.basis),proof?intern(examples,proof[1]):null];
      });
      points.push({j,kind,point,events:events.length,history:[timeline.length,Buffer.byteLength(snapshot),hash(snapshot)],methods});
    }
    if(kind==='clean'){check('start',38);return;}
    if(kind==='hold'){
      for(let i=0;i<38;i++){
        const hold=groups[j]+':'+i+'?';update({id:'u'+i,hold,content:'pause',refs:[hold]});
        if(i===0||i===37)check(i?'none':'first',37-i);
      }
      for(let i=37;i>=0;i--){
        const release='u'+i;update({id:'r'+i,release,content:'resume',refs:[release]});
        if(i===37||i===0)check(i?'oneBack':'restored',38-i);
      }
      assert.deepEqual(events.map(e=>e[1]),Array.from({length:76},(_,i)=>Math.abs(37-i)));
    }else{
      update(extra(copy,j,kind));check('added',38,kind==='counter');
      if(kind==='counter'){
        update({id:'pause',content:'pause',refs:['extra'],hold:'extra'});check('counterHeld',38);
        update({id:'resume',content:'resume',refs:['pause'],release:'pause'});check('counterBack',38,true);
      }
    }
    sequences.push({j,kind,events});
  }
  branch(0,'clean');
  for(const j of [0,1])for(const kind of ['hold','counter','echo','other'])branch(j,kind);
  assert.equal(core.snapshot(),clean);
  reports.push({target:report.target,stages,commonBuild,points,sequences});
}
// Only the evaluator sees the target. It runs after every reader's predictions and evidence have been frozen.
function score(data,ref,baseline,target,affected,allStable,name){
  assert.ok(Object.isFrozen(data));assert.equal(data.decisions.length,228);
  const stats=Array.from({length:6},()=>Array(9).fill(0));
  const proofs=new Map(data.proof);
  for(const [i,row] of data.decisions.entries()){
    const [x,j,y,key,path,steps]=row, r=ref.decisions[i], old=baseline.decisions[i];
    assert.deepEqual([x,j],[inputs[Math.floor(i/3)],i%3]);
    const cells=[...digits(x)], keep=target[0]==='w'?'1':'2';
    const filtered=cells.map(v=>v===keep?v:'0');
    const read=a=>target[1]==='z'?a.filter(v=>v!=='0').length:a.findIndex(v=>v!=='0');
    const truth=[10000+parseInt(filtered.join(''),3),read(cells),read(filtered)][j];
    const set=Math.floor(i/3)%2, s=stats[3*set+j];
    s[y===null?2:y===truth?0:1]++;
    const invalid=y!==null&&(r[2]===null||(path&&path.join('')!==r[4].join('')));
    if(invalid)s[3]++;
    if(name==='answer'){
      assert.equal(y,old[2]);assert.equal(y===null,!!set);
      if(y!==null){s[7]++;assert.equal(y,truth);if(invalid)s[8]++;}
    }else if(name!=='B3b')assert.equal(y,r[2]);
    if(allStable||j===1-affected){
      const view=(d,v)=>[v[2],v[4],v[5],name==='answer'?v[3]:d.basis[v[3]]];
      if(JSON.stringify(view(data,row))!==JSON.stringify(view(baseline,old)))s[4]++;
    }
    if(name==='expand'&&y!==null){
      s[6]++;const proof=proofs.get(i), plan=data.basis[key];
      assert.equal(proof.used.length,path.length);assert.equal(steps[0],x);assert.equal(steps.at(-1),y);
      if(j===2)assert.equal(steps[1],10000+parseInt(filtered.join(''),3));
      proof.used.forEach((u,k)=>{
        const auth=ref.basis[r[3]][k];assert.equal(u.code,auth.pick);
        assert.deepEqual([u.from,u.to,u.source],[steps[k],steps[k+1],plan[k].witness]);
        assert.ok(auth.stats.find(a=>a.code===u.code).yes.includes(u.source));
        assert.equal(u.options.find(([id])=>id===u.slot+u.code)[1],u.label);
      });s[5]++;
    }
  }
  for(const s of stats){assert.equal(s[1]+s[4],0);assert.equal(s[0]+s[2],38);}
  return stats;
}
assert.equal(prior.reports.length,4);
prior.reports.forEach((report,i)=>investigate(i,report));
assert.deepEqual(fs.readdirSync(root).sort(),['C1-inner','C1-outer']);
console.log(JSON.stringify({protocol:'9bbe701',archive:hash(archive),R,N,names,reports,costs,scores,routes,examples}));
