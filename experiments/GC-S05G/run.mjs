import {isolate} from './offline.mjs';
import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'s05g');
const {default:assert}=await import('node:assert/strict');
const {createHash}=await import('node:crypto');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pairs=[];for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)pairs.push([i,j]);
const groups=['direct','shared','unrelated','conflict','none'];
function deck(seed){
 let z=seed*7919;const draw=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/2**32);};
 const xs=Array.from({length:256},(_,i)=>i);for(let i=255;i;i--){const j=draw(i+1);[xs[i],xs[j]]=[xs[j],xs[i]];}
 const oldKey=draw(pairs.length);let other=draw(pairs.length-1);if(other>=oldKey)other++;
 return {xs,oldKey,other,newBias:draw(2)};
}
const parity=(x,k)=>((x>>pairs[k][0])^(x>>pairs[k][1]))&1;
function learn(data,preferredKey=null){
 const scores=pairs.map((_,k)=>[0,1].map(bias=>data.reduce((n,[x,y])=>n+Number((parity(x,k)^bias)!==y),0)));
 let best=[];let min=Infinity;
 for(let k=0;k<pairs.length;k++)for(let bias=0;bias<2;bias++){
  const loss=scores[k][bias];if(loss<min){min=loss;best=[[k,bias]];}else if(loss===min)best.push([k,bias]);
 }
 best.sort((a,b)=>Number(b[0]===preferredKey)-Number(a[0]===preferredKey)||a[0]-b[0]||a[1]-b[1]);
 return {key:best[0][0],bias:best[0][1],loss:min,ties:best.length};
}
function grade(model,rows){let correct=0,wrong=0,abstain=0;for(const [x,y] of rows){if(!model)abstain++;else if((parity(x,model.key)^model.bias)===y)correct++;else wrong++;}return{correct,wrong,abstain};}
function run(d,g,visible,flip=0){
 const oldTrain=d.xs.slice(0,4).map(x=>[x,parity(x,d.oldKey)]),oldModel=learn(oldTrain);
 const oldTest=d.xs.slice(64,80).map(x=>[x,parity(x,d.oldKey)]);
 const taskKey=g==='unrelated'?d.other:d.oldKey;
 const taskBias=g==='direct'?0:g==='conflict'?1:d.newBias;
 const train=g==='none'?[]:d.xs.slice(16,18).map(x=>[x,parity(x,taskKey)^taskBias]);
 // Only the visible-representation ablation supplies an identified reusable feature.
 const preferred=g==='shared'&&visible?oldModel.key:null;
 const model=train.length?learn(g==='direct'?[...oldTrain,...train]:train,preferred):oldModel;
 const taskTest=d.xs.slice(80,96).map(x=>[x,parity(x,taskKey)^taskBias^flip]);
 return {oldModel,model,train,old:grade(oldModel,oldTest),after:grade(model,oldTest),task:grade(model,taskTest),preferred};
}
const report={},runs=[];
for(let seed=1;seed<=256;seed++){
 const d=deck(seed);
 for(const g of groups)for(const visible of [true,false]){
  const a=run(d,g,visible),b=run(d,g,visible,1);
  assert.deepEqual(a.model,b.model);assert.equal(a.task.correct,b.task.wrong);assert.equal(a.task.wrong,b.task.correct);
  assert.deepEqual(a.old,b.old);assert.deepEqual(a.after,b.after);assert.equal(a.oldModel.key,b.oldModel.key);
  const r={group:g,sharedRepresentation:visible,seed,cost:g==='none'?0:2,oldBefore:a.old,oldAfter:a.after,task:a.task,
   oldHypothesis:a.oldModel.key,taskHypothesis:a.model.key,taskBias:a.model.bias,fitLoss:a.model.loss,ties:a.model.ties,
   preferredKey:a.preferred,trainHash:digest(a.train),oldTestHash:digest(d.xs.slice(64,80)),taskTestHash:digest(d.xs.slice(80,96))};
  runs.push(r);
  const name=g+'/'+(visible?'visible':'hidden');const s=report[name]??={n:0,cost:0,oldPreCorrect:0,oldPostCorrect:0,oldPostWrong:0,taskCorrect:0,taskWrong:0,taskAbstain:0,perfect:0,priorUsed:0};
  s.n++;s.cost+=r.cost;s.oldPreCorrect+=a.old.correct;s.oldPostCorrect+=a.after.correct;s.oldPostWrong+=a.after.wrong;
  s.taskCorrect+=a.task.correct;s.taskWrong+=a.task.wrong;s.taskAbstain+=a.task.abstain;
  s.perfect+=Number(a.task.correct===16);s.priorUsed+=Number(a.preferred!==null&&a.model.key===a.preferred);
 }
}
for(const s of Object.values(report)){s.oldPreRate=s.oldPreCorrect/(s.n*16);s.oldPostRate=s.oldPostCorrect/(s.n*16);s.taskRate=s.taskCorrect/(s.n*16);}
console.log(JSON.stringify({report,runs}));
