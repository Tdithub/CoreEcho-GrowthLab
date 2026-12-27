import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isolate} from './offline.mjs';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'H2');
const {default:A}=await import('node:assert/strict');
const {createHash}=await import('node:crypto');
const {generate}=await import('./catalog.mjs');
const {engine,fields}=await import('./policy.mjs');
const {skills,tests}=generate(10000),search=engine(skills);
const hash=createHash('sha256'),sizes={item:32,ctx:8,tag:8,format:8};
let z=20261227;
const draw=n=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return Math.floor(z*n/2**32);};
const report={},examples={},cases=[];
for(let i=0;i<64;i++){
  const family=tests.slice(5*i,5*i+5),base=family[0];
  const item=(base.q.item+1+draw(31))%32;
  family.push({...base,scene:'wrongItem',q:Object.freeze({...base.q,item})});
  const randomField=fields[draw(4)],offset=Object.fromEntries(fields.map(k=>[k,1+draw(sizes[k]-1)]));
  for(const {scene,q,truth,prototype:p} of family){
    A.deepEqual(Object.keys(q).sort(),['ctx','format','item','op','prior','tag']);
    const proto=Object.fromEntries(fields.map(k=>[k,p[k]]));
    const outcomes={};
    for(const method of ['tree','expanded','wide','strict','directed','random']){
      const paid=method==='directed'||method==='random';let chosen;
      for(const source of paid?['reliable','wrong','unavailable']:['none']){
        let calls=0;
        function ask(k){
          A(fields.includes(k));A.equal(++calls,1);
          if(source==='unavailable')return null;
          return source==='reliable'?proto[k]:(proto[k]+offset[k])%sizes[k];
        }
        const {pick,scored,field,value,best}=search(method,q,ask,randomField);
        A.equal(calls,+paid);
        if(paid){chosen??=field;A.equal(field,chosen);A.equal(scored,2*outcomes.wide.scored);}
        if(source==='unavailable')A.equal(pick,outcomes.wide.pick);
        if(method==='tree'&&scene!=='wrongItem')hash.update(JSON.stringify([scene,q,truth,best,pick,scored]));
        const id=paid?method+'/'+source:method;
        const outcome=pick===null?'abstain':truth===null?'falseAccept':pick===truth?'correct':'wrong';
        outcomes[id]={pick,outcome,scored,field,value};
        const r=(report[id]??={})[scene]??={n:0,correct:0,wrong:0,abstain:0,falseAccept:0,calls:0,scored:0,fields:{}};
        r.n++;r[outcome]++;r.calls+=calls;r.scored+=scored;
        if(paid)r.fields[field]=(r.fields[field]??0)+1;
      }
    }
    const record={i,scene,q,truth,proto,outcomes};cases.push(record);
    const save=(key,id)=>examples[key]??={i,scene,q,truth,proto,wide:outcomes.wide,checked:outcomes[id]};
    if(outcomes.wide.outcome==='correct'&&outcomes['directed/wrong'].outcome!=='correct')save('badSource','directed/wrong');
    if(truth===null&&outcomes['directed/reliable'].pick!==null)save('absent','directed/reliable');
    if(truth!==null&&outcomes['directed/reliable'].outcome!=='correct'&&outcomes['random/reliable'].outcome==='correct')save('randomWins','random/reliable');
    if(scene==='wrongItem'&&outcomes['directed/reliable'].outcome==='correct'&&outcomes.wide.outcome!=='correct')save('itemFixed','directed/reliable');
  }
}
const baseline=hash.digest('hex');A.equal(baseline,'cdc0f6ac0011bf68ef0f9e03022729962f3cff21da091b36a157e0dd880b760b');
for(const groups of Object.values(report))for(const r of Object.values(groups)){
  A.equal(r.n,64);A.equal(r.correct+r.wrong+r.abstain+r.falseAccept,64);
}
console.log(JSON.stringify({baseline,report,examples,cases}));
