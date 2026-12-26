import {isolate} from './offline.mjs';
import {mkdtempSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./audit-',import.meta.url))),'audit');
const {default:A}=await import('node:assert/strict');
const {report,runs}=JSON.parse(readFileSync(new URL('results.json',import.meta.url)));
const pairs=[];for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)pairs.push([i,j]);
function deck(seed){let z=seed*7919;const draw=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/2**32);};const xs=Array.from({length:256},(_,i)=>i);for(let i=255;i;i--){const j=draw(i+1);[xs[i],xs[j]]=[xs[j],xs[i]];}const oldKey=draw(28);let other=draw(27);if(other>=oldKey)other++;return{xs,oldKey,other,newBias:draw(2)};}
const parity=(x,k)=>((x>>pairs[k][0])^(x>>pairs[k][1]))&1;
function learn(data,preferred=null){let min=Infinity,best=[];for(let k=0;k<28;k++)for(let bias=0;bias<2;bias++){const loss=data.reduce((n,[x,y])=>n+Number((parity(x,k)^bias)!==y),0);if(loss<min){min=loss;best=[[k,bias]];}else if(loss===min)best.push([k,bias]);}best.sort((a,b)=>Number(b[0]===preferred)-Number(a[0]===preferred)||a[0]-b[0]||a[1]-b[1]);return{key:best[0][0],bias:best[0][1],loss:min,ties:best.length};}
function grade(m,rows){let correct=0,wrong=0,abstain=0;for(const[x,y]of rows)if(!m)abstain++;else if((parity(x,m.key)^m.bias)===y)correct++;else wrong++;return{correct,wrong,abstain};}
const sums={},seen=new Set();A.equal(runs.length,2560);
for(const r of runs){
 const id=`${r.group}/${r.sharedRepresentation}/${r.seed}`;A(!seen.has(id));seen.add(id);
 const d=deck(r.seed),oldTrain=d.xs.slice(0,4).map(x=>[x,parity(x,d.oldKey)]),oldModel=learn(oldTrain);
 const key=r.group==='unrelated'?d.other:d.oldKey,bias=r.group==='direct'?0:r.group==='conflict'?1:d.newBias;
 const train=r.group==='none'?[]:d.xs.slice(16,18).map(x=>[x,parity(x,key)^bias]);
 const preferred=r.group==='shared'&&r.sharedRepresentation?oldModel.key:null;
 const model=train.length?learn(r.group==='direct'?[...oldTrain,...train]:train,preferred):oldModel;
 A.equal(r.cost,train.length?2:0);A.equal(r.oldHypothesis,oldModel.key);A.equal(r.taskHypothesis,model.key);A.equal(r.taskBias,model.bias);A.equal(r.fitLoss,model.loss);A.equal(r.ties,model.ties);A.equal(r.preferredKey,preferred);
 const pre=grade(oldModel,d.xs.slice(64,80).map(x=>[x,parity(x,d.oldKey)]));
 const post=grade(model,d.xs.slice(64,80).map(x=>[x,parity(x,d.oldKey)]));
 const task=grade(model,d.xs.slice(80,96).map(x=>[x,parity(x,key)^bias]));
 A.deepEqual(r.oldBefore,pre);A.deepEqual(r.oldAfter,post);A.deepEqual(r.task,task);
 A.equal(r.oldTestHash,(await import('node:crypto')).createHash('sha256').update(JSON.stringify(d.xs.slice(64,80))).digest('hex'));
 const name=r.group+'/'+(r.sharedRepresentation?'visible':'hidden');const s=sums[name]??={n:0,cost:0,oldPreCorrect:0,oldPostCorrect:0,oldPostWrong:0,taskCorrect:0,taskWrong:0,taskAbstain:0,perfect:0,priorUsed:0};
 s.n++;s.cost+=r.cost;s.oldPreCorrect+=pre.correct;s.oldPostCorrect+=post.correct;s.oldPostWrong+=post.wrong;s.taskCorrect+=task.correct;s.taskWrong+=task.wrong;s.taskAbstain+=task.abstain;s.perfect+=Number(task.correct===16);s.priorUsed+=Number(preferred!==null&&model.key===preferred);
}
for(const s of Object.values(sums)){s.oldPreRate=s.oldPreCorrect/(s.n*16);s.oldPostRate=s.oldPostCorrect/(s.n*16);s.taskRate=s.taskCorrect/(s.n*16);}
A.deepEqual(sums,report);console.log('PASS: 2,560 paired runs; 10 summaries');
