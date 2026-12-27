import {isolate} from './offline.mjs';
import {mkdtempSync, rmdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const root=mkdtempSync(base+'home-');
isolate(root,'H5');
process.on('exit',()=>{
  process.chdir(base);
  for(const path of [root+'/H5-inner',root+'/H5-outer',root]) rmdirSync(path);
});
const {default:assert}=await import('node:assert/strict');
const extra={A:{direct:[2,15]},B:{transfer:[2,3],compose:[3,7]},
  C:{transfer:[2,1],compose:[3,3]},D:{compose:[2,3]},E:{compose:[3,7]},F:{}};
const fixed=['direct','transfer','compose','try','learn','defer'];
const study=['direct','learn','defer'];
const rows=[];
for(const group of 'ABCDEF'){
  const catalog={defer:[0,0],try:[1,1],learn:[5,15],...extra[group]};
  for(const need of [1,7,15]) for(const budget of [1,3,5])
  for(const interest of [0,1]) for(const bias of [0,1]){
    const fits=a=>catalog[a]?.[0]<=budget;
    const covers=mask=>(mask&need)===need;
    const predict=a=>covers(bias && a==='transfer'?7:catalog[a][1]);
    const score=a=>10*predict(a)+6*interest*(a==='learn')-catalog[a][0];
    const eligible=fixed.filter(fits);
    const best=eligible.reduce((x,y)=>score(y)>score(x)?y:x);
    for(const [policy,action] of Object.entries({fixed:eligible[0],study:study.find(fits),flex:best})){
      const [cost,mask]=catalog[action];
      const predicted=predict(action),actual=covers(mask);
      assert(cost<=budget);
      if(predicted!==actual) assert(bias && action==='transfer' && need===7 && predicted);
      rows.push({group,need,budget,interest,bias,policy,action,cost,predicted,actual});
    }
  }
}
assert.equal(rows.length,648);
assert.equal(new Set(rows.map(r=>Object.values(r).slice(0,6).join(':'))).size,648);
console.log(JSON.stringify({rows},null,2));
