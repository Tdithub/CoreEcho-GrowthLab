import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {isolate} from './offline.mjs';
const phase=process.argv[2];
if(!['train','score'].includes(phase))throw Error('node run.mjs train OR node run.mjs score <absolute training directory>');
const dir=phase==='train'?fs.mkdtempSync(path.join(os.tmpdir(),'gc-s02-')):fs.realpathSync(process.argv[3]);
if(phase==='score' && !/^gc-s02-[a-z0-9]+$/i.test(path.basename(dir)))throw Error('use a fresh training directory');
isolate(dir,phase);
const {initial,update,predict,retract,choose}=await import('./sandbox/learner.mjs');
const {pack,unpack}=await import('./sandbox/snapshot.mjs');
const train=['0000','0011','0101','0110','1001','1010','1100','1111'];
const test=['0001','0010','0100','0111','1000','1011','1101','1110'];
assert.equal(new Set([...train,...test]).size,16);
const all={willing:true,permitted:true,opportunity:true};
const actions=['left','right'];
// The labels belong to the world, not to the learner. All instances use the same name.
const worlds=Array.from({length:8},(_,i)=>x=>actions[(Number(x[Math.floor(i/2)])+i%2)%2]);
const labels=world=>train.map(x=>actions.indexOf(world(x))).join('');
const legal=new Set(worlds.map(labels));assert.equal(legal.size,8);
const scrambled=Array.from({length:256},(_,n)=>n.toString(2).padStart(8,'0'))
  .filter(s=>s.split('1').length===5&&!legal.has(s));assert.equal(scrambled.length,62);
function practice(world,freeze=false){
  let state=initial('seed');const remaining=[];let n=0;
  for(const lights of train){
    for(const action of actions){
      const prediction=predict(state,lights).action;
      const feedback=world(lights)===action;
      const next=update(state,{id:'e'+n++,individual:'seed',lights,prediction,...all,action,feedback});
      if(!freeze)state=next;
    }
    remaining.push(predict(state,lights).candidates.length);
  }
  return {state,remaining};
}
function save(name,data){fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});}
function load(name){const f=path.join(dir,name+'.json'),st=fs.lstatSync(f);assert.ok(st.isFile()&&st.size<2e6);return JSON.parse(fs.readFileSync(f,'utf8'));}
if(phase==='train'){
  const runs=worlds.map(w=>practice(w));
  save('training',{normal:runs.map(r=>pack(r.state)),frozen:worlds.map(w=>pack(practice(w,true).state)),
    shuffled:scrambled.map(v=>pack(practice(x=>actions[Number(v[train.indexOf(x)])]).state))});
  console.log('Candidates after each pair:',runs[0].remaining.join(' → '));
  console.log('Training directory:',dir);
  console.log(`node run.mjs score "${dir}"`);
}else{
  const data=load('training');assert.deepEqual([data.normal.length,data.frozen.length,data.shuffled.length],[8,8,62]);
  const read=s=>unpack(s,'seed');
  const answer=s=>test.map(x=>choose(s,x,all).action);
  const tables=data.normal.map(read);
  const guesses=tables.map(answer);
  const metrics={};
  function score(name,rows,flip=false){
    let correct=0,answered=0;
    rows.forEach((row,j)=>row.forEach((a,k)=>{if(a!==null){answered++;if((a===worlds[j](test[k]))!==flip)correct++;}}));
    metrics[name]={eligible:64,answered,correct,coverage:answered/64,accuracy:answered?correct/answered:null};
  }
  score('normal',guesses);score('frozen',data.frozen.map(read).map(answer));
  const lookups=tables.map(s=>new Map(s.events.filter(e=>e.feedback===true).map(e=>[e.lights,e.action])));
  score('memorize',lookups.map(m=>test.map(x=>m.get(x)??null)));
  score('alwaysLeft',tables.map(()=>test.map(()=>'left')));
  // Same observations and feedback during practice; opposite labels only on unseen inputs.
  score('indistinguishable',guesses,true);
  assert.equal(metrics.normal.correct,64);assert.equal(metrics.frozen.answered,0);
  assert.equal(metrics.memorize.answered,0);assert.equal(metrics.alwaysLeft.correct,32);assert.equal(metrics.indistinguishable.correct,0);
  let opposite=0;
  for(let i=0;i<8;i+=2)for(let j=0;j<8;j++)if(guesses[i][j]!==guesses[i+1][j])opposite++;
  assert.equal(opposite,32);
  for(const [j,encoded] of data.shuffled.entries()){
    const s=read(encoded);assert.equal(s.events.length,16);
    assert.equal(s.events.filter(e=>e.action==='left').map(e=>Number(!e.feedback)).join(''),scrambled[j]);
    for(const x of test){assert.equal(predict(s,x).status,'conflict');assert.equal(choose(s,x,all).action,null);}
  }
  for(const [i,state] of tables.entries()){
    assert.equal(state.events.length,16);assert.equal(predict(state,test[0]).contexts,8);
    for(const e of state.events){assert.ok(train.includes(e.lights));assert.equal(e.feedback,worlds[i](e.lights)===e.action);}
    const first=state.events[0];assert.equal(update(state,first),state);
    assert.throws(()=>update(state,{...first,feedback:!first.feedback}),/event-conflict/);
    const conflict=update(state,{...first,id:'contradiction',feedback:!first.feedback});
    assert.equal(predict(conflict,test[0]).status,'conflict');assert.deepEqual(retract(conflict,'contradiction'),state);
    const blank=state.events.reduce((s,e)=>retract(s,e.id),state);
    assert.deepEqual(blank,initial('seed'));assert.ok(answer(blank).every(a=>a===null));
    const replay=[...state.events].reverse().map((e,k)=>({...e,id:'new'+k,prediction:null})).reduce(update,blank);
    assert.deepEqual(answer(replay),guesses[i]);
    for(const gate of Object.keys(all)){
      const decision=choose(state,test[0],{...all,[gate]:false});
      assert.equal(decision.action,null);assert.deepEqual(decision.reasons,[gate]);
      assert.throws(()=>update(state,{...first,[gate]:false}),/blocked-action/);
      assert.deepEqual(answer(update(state,{...first,id:'skip',[gate]:false,action:null,feedback:null})),guesses[i]);
    }
    assert.deepEqual(answer(update(state,{...first,id:'unknown',feedback:null})),guesses[i]);
    assert.equal(pack(state),data.normal[i]);
  }
  const example=tables.slice(2,4).map(s=>({lights:'0100',...predict(s,'0100')}));
  const report={metrics,opposite,conflictWorlds:62,withdrawAndReplay:8,example,guesses};
  save('results',report);console.table(metrics);console.log('PASS opposite=32 conflicts=62 replay=8');
  console.log('0100:',...example.map(x=>x.action));
}
