import assert from 'node:assert/strict';
import fs from 'node:fs';

const root=process.cwd();
assert.deepEqual(fs.readdirSync(root),[]);
assert.equal(Object.keys(process.env).length,6);
for(const key of 'HOME USERPROFILE DSH_HOME TMPDIR TEMP TMP'.split(' '))assert.equal(process.env[key],root);
const {isolate}=await import('../../experiments/GC-ROOT-15/offline.mjs');
isolate(root,'process-views');
const {createCore,restoreCore}=await import('../../framework/core.mjs');

const layouts=[[0,1,2],[1,2,3],[6,7,8]];
const qs=['endpoints','all-samples','middle-order','object-persistence','terminal-two'];
const bit=i=>1<<i;
const image=m=>Array.from({length:9},(_,i)=>m&bit(i)?'X':'.').join('');
const count=m=>m.toString(2).replaceAll('0','').length;
function visibleHistory([a,b,c],start,left,right,end){
  const middle=n=>bit(b)|(n>=2?bit(c):0)|(n===3?bit(a):0);
  return [bit(a)|(start?bit(c):0),middle(left),middle(right),bit(b)|(end?bit(c):0)];
}
function truth(frames,q,replaced){
  const n=frames.map(count);
  return [n[0]===n[3],n.every(v=>v===n[0]),n[1]<n[2],!replaced,n[3]===2][q];
}
function graph(frames,view){
  if(view===0)return frames[3];
  if(view===1)return frames[0]+frames[3];
  if(view===2)return frames[0]+[frames[1],frames[2]].sort().join('')+frames[3];
  return frames.join('');
}
function record(frames){
  const core=createCore({id:'world',skills:['unused']});
  const ids=[];
  for(let i=0;i<4;i++)ids.push(core.trace({id:`f${i}`,content:image(frames[i]),refs:i?[ids[i-1]]:[]}).id);
  const snapshot=core.snapshot(), restored=restoreCore(snapshot);
  assert.equal(restored.snapshot(),snapshot);
  const rows=restored.traces();
  assert.equal(rows.length,4);
  rows.forEach((row,i)=>{
    assert.equal(row.id,`f${i}`);assert.equal(row.content,image(frames[i]));
    assert.deepEqual(row.refs,i?[`f${i-1}`]:[]);
    assert.deepEqual(restored.fragment(row.id),row);
  });
  assert.equal(restored.snapshot(),snapshot);
  return {snapshot,frames:Object.freeze(rows.map(row=>row.content))};
}
function nearest(examples,input){
  let best=Infinity,answer=null;
  for(const [pattern,label] of examples){
    let d=0;for(let i=0;i<input.length;i++)if(input[i]!==pattern[i])d++;
    if(d<best){best=d;answer=label;}else if(d===best&&answer!==label)answer=null;
  }
  return answer;
}
const views=['terminal','endpoints','unordered-middle','ordered'];
function suite(layout){
  const histories=[];
  for(const start of [false,true])for(const left of [1,2,3])
  for(const right of [1,2,3])for(const end of [false,true]){
    const masks=visibleHistory(layout,start,left,right,end);
    const kept=record(masks), replaced=record(masks);
    assert.equal(kept.snapshot,replaced.snapshot);
    for(const entry of [kept,replaced])histories.push({frames:entry.frames,masks,replaced:entry===replaced});
  }
  assert.equal(histories.length,72);
  assert.equal(new Set(histories.map(h=>graph(h.frames,3))).size,36);
  return histories;
}
const suites=layouts.map(suite);
const project=(rows,v)=>rows.map(h=>graph(h.frames,v));
const labels=(rows,q)=>rows.map(h=>truth(h.masks,q,h.replaced));
const questions=qs.map((_,q)=>q);
function predict(inputs,examples){
  const guesses=inputs.map(input=>nearest(examples,input));
  for(let i=0;i<inputs.length;i+=2){
    assert.equal(inputs[i],inputs[i+1]);
    assert.equal(guesses[i],guesses[i+1]);
  }
  return Object.freeze(guesses);
}
function trial(order){
  return Object.freeze(Object.fromEntries(order.map(q=>[qs[q],Object.freeze(views.map((view,v)=>{
    const train=project(suites[0],v);
    const makeBank=k=>labels(suites[0],k).map((label,i)=>[train[i],label]);
    const bank=makeBank(q), rotated=makeBank((q+1)%qs.length);
    const majority=bank.filter(pair=>pair[1]).length>bank.length/2;
    return Object.freeze(suites.slice(1).map(rows=>{
      const input=project(rows,v);
      return Object.freeze({matched:predict(input,bank),rotated:predict(input,rotated),
        constant:Object.freeze(input.map(()=>majority))});
    }));
  }))])));
}
const frozen=trial(questions);
assert.deepEqual(frozen,trial(questions.slice().reverse()));

// Only the evaluation stage uses held-out answers.
function audit(inputs,ys){
  const groups=new Map();
  inputs.forEach((x,i)=>{
    if(!groups.has(x))groups.set(x,[0,0]);
    groups.get(x)[Number(ys[i])]++;
  });
  let affected=0,ceiling=0;
  for(const [no,yes] of groups.values()){
    if(no&&yes)affected+=no+yes;
    ceiling+=Math.max(no,yes);
  }
  return {groups:groups.size,affected,ceiling};
}
function score(guesses,ys){
  const all=[0,0,0],positive=[0,0,0],negative=[0,0,0];
  ys.forEach((y,i)=>{
    const k=guesses[i]===null?2:guesses[i]===y?0:1;
    all[k]++;(y?positive:negative)[k]++;
  });
  return {all,positive,negative};
}
const evidence=suites.map(rows=>views.map((_,v)=>questions.map(q=>audit(project(rows,v),labels(rows,q)))));
// Independently derived audit values; never used to select a prediction.
const expected=[[[72,36],[72,68],[72,48],[72,36],[0,72]],
  [[0,72],[36,68],[72,48],[72,36],[0,72]],
  [[0,72],[0,72],[48,48],[72,36],[0,72]],
  [[0,72],[0,72],[0,72],[72,36],[0,72]]];
for(const table of evidence)assert.deepEqual(table.map(row=>row.map(x=>[x.affected,x.ceiling])),expected);
const results=suites.slice(1).map((rows,i)=>({layout:layouts[i+1],scores:views.map((_,v)=>questions.map(q=>{
  const ys=labels(rows,q),pred=frozen[qs[q]][v][i];
  const scores=Object.fromEntries(Object.entries(pred).map(([key,values])=>[key,score(values,ys)]));
  for(const s of Object.values(scores))assert(s.all[0]<=evidence[i+1][v][q].ceiling);
  return {...scores,changed:pred.matched.filter((x,j)=>x!==pred.rotated[j]).length};
}))}));
console.log(JSON.stringify({layouts,views,questions:qs,historiesPerLayout:72,framesPerHistory:4,
  questionOrderInvariant:true,pairSnapshotsIdentical:true,pairPredictionsIdentical:true,
  counts:['correct','wrong','defer'],evidence,results},null,2));
