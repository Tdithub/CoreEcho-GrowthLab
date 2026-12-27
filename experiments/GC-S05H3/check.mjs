import {isolate} from './offline.mjs';
import {mkdtempSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./audit-',import.meta.url))),'audit');
const {default:A}=await import('node:assert/strict');
const {rows,catalog,summary,stage}=JSON.parse(readFileSync(new URL('./results.json',import.meta.url)));
const sums={},stages={},seen=new Set();
A.equal(rows.length,1280);A.equal(catalog.length,32);
let prev,first,last;
for(const r of rows){
 const {trial,scene,t,q,truth,base,spec,decisions}=r;
 const key=[trial,scene,t].join();A(!seen.has(key));seen.add(key);
 if(!t){prev={};first=decisions.fixed.ids;last=q;}
 A.deepEqual(base,[2*truth.medium,2*truth.medium+1]);
 const k=8+6*truth.subject+2*truth.phase;A.deepEqual(spec,[k,k+1]);
 const back=!!(t&&q.weak&&(last.subject!==q.subject||last.medium!==q.medium));
 for(const m of ['fixed','pool','full','retain']){
  const d=decisions[m],ids=new Set(d.ids);A.equal(ids.size,4);A.equal(d.ids.length,4);
  for(const id of ids)A(catalog[id]);
  if(m==='fixed'||!t)A.deepEqual(d.ids,first);
  if(m==='pool')for(const id of ids)A(first.includes(id)||id===first[2]+2||id===first[3]+2);
  if(m==='full'||m==='retain'){
   const c=m==='retain'&&back?last:q;
   const j=8+c.subject*6+2*q.phase;
   A.deepEqual(d.ids,[2*c.medium,2*c.medium+1,j,j+1]);
  }
  const scored=!t?32:{fixed:0,pool:6,full:32,retain:24+8*Number(!back&&last.medium!==q.medium)}[m];
  const count=a=>a.filter(id=>ids.has(id)).length;
  const metrics={n:1,base:count(base),spec:count(spec),complete:+([...base,...spec].every(id=>ids.has(id))),loads:4-count(prev[m]??[]),scored,rollback:+(m==='retain'&&back)};
  A.deepEqual(d,{ids:d.ids,...metrics});prev[m]=d.ids;
  for(const dict of [sums.all??={},sums[scene]??={},stages[scene+'/'+t]??={}]){
   const z=dict[m]??={};for(const [key,v] of Object.entries(metrics))z[key]=(z[key]??0)+v;
  }
 }
 if(!back)last=q;
}
A.deepEqual(sums,summary);A.deepEqual(stages,stage);A.equal(Object.keys(stage).length,20);
console.error('PASS 5120 decisions; 20 stage groups; costs and coverage');
