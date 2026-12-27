import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isolate} from './offline.mjs';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'G4');
const {default:A}=await import('node:assert/strict');
const xs=Array.from({length:64},(_,i)=>i);
const f=[x=>(x+1)%64,x=>63-x,x=>(x*3)%64,x=>(x%8)*8+Math.floor(x/8)];
const apply=(chain,x)=>chain.reduce((v,i)=>f[i](v),x);
const chains=[];
for(let l=1;l<=3;l++)for(let n=0;n<4**l;n++)chains.push(Object.freeze([...n.toString(4).padStart(l,'0')].map(Number)));
A.equal(chains.length,84);
function deck(seed){let z=seed*7919;const d=xs.slice();for(let i=63;i>=1;i--){z=(Math.imul(1664525,z)+1013904223)>>>0;const j=Math.floor(z*(i+1)/2**32);[d[i],d[j]]=[d[j],d[i]];}A.equal(new Set(d).size,64);return d;}
function learn(examples,single=false){
  const search={candidates:0,checks:0,atomCalls:0};let chain=null,best=-1;
  for(const c of (single?chains.slice(0,4):chains)){
    search.candidates++;let hits=0;
    for(const [x,y] of examples){search.checks++;search.atomCalls+=c.length;if(apply(c,x)===y)hits++;else if(!single)break;}
    if(single&&hits>best){best=hits;chain=c;}
    if(!single&&hits===examples.length){chain=c;break;}
  }
  return {chain,search};
}
const targetMap=new Map();
for(const c of chains){const truth=xs.map(x=>apply(c,x));const key=truth.join(',');if(!targetMap.has(key))targetMap.set(key,{chain:c,truth});}
function grade(chain,truth,train,test){
  if(!chain)return {equivalent:0,exact:0,trainCorrect:0,correct:0,wrong:0,abstain:test.length};
  const pred=xs.map(x=>apply(chain,x));
  const correct=test.filter(x=>pred[x]===truth.truth[x]).length;
  return {equivalent:+pred.every((v,x)=>v===truth.truth[x]),exact:+(chain.join()===truth.chain.join()),trainCorrect:train.filter(x=>pred[x]===truth.truth[x]).length,correct,wrong:test.length-correct,abstain:0};
}
const targets=[...targetMap.values()],runs=[],report={};
for(const [id,t] of targets.entries())for(let seed=1;seed<=16;seed++)for(const K of [1,2,4,8]){
  const d=deck(seed),train=d.slice(0,K),test=d.slice(K),examples=train.map(x=>[x,t.truth[x]]);
  const learned=learn(examples),single=learn(examples,true);
  const choices={chain:learned,reverse:{chain:learned.chain&&Object.freeze([...learned.chain].reverse()),search:{candidates:0,checks:0,atomCalls:0}},single};
  const methods={};
  for(const [name,{chain,search}] of Object.entries(choices)){
    const s=grade(chain,t,train,test);A.equal(s.correct+s.wrong+s.abstain,64-K);A(s.exact<=s.equivalent);if(name==='chain')A.equal(s.trainCorrect,K);
    methods[name]={chain,...s,search};
    const row=((report[`${t.chain.length}/${K}`]??={})[name]??={runs:0,equivalent:0,exact:0,trainCorrect:0,correct:0,wrong:0,abstain:0,candidates:0,checks:0,atomCalls:0});
    row.runs++;for(const [k,v] of Object.entries({...s,...search}))row[k]+=v;
  }
  runs.push({target:id,seed,K,methods});
}
for(const group of Object.values(report))for(const row of Object.values(group)){row.equivalentRate=row.equivalent/row.runs;row.exactRate=row.exact/row.runs;}
console.log(JSON.stringify({targets,runs,report}));
