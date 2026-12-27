import {isolate} from './offline.mjs';
import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))),'H3');
const {selector}=await import('./policy.mjs');
const {default:A}=await import('node:assert/strict');
const catalog=[];
for(let medium=0;medium<4;medium++)for(const name of ['构图','色彩'])
  catalog.push({kind:'base',medium,name});
for(let subject=0;subject<4;subject++)for(let phase=0;phase<3;phase++)
  for(const name of [['比例','轮廓'],['结构','线条'],['质感','明暗']][phase])
    catalog.push({kind:'spec',subject,phase,name});
catalog.forEach((s,id)=>Object.freeze(Object.assign(s,{id})));Object.freeze(catalog);
const methods=['fixed','pool','full','retain'];
const scenes=['stable','corrected','switch','noise','sufficient'];
const rows=[],summary={},stage={};
for(let trial=0;trial<64;trial++)for(const scene of scenes){
  const medium=trial%4,subject=(trial>>2)%4,variant=trial>>4;
  const other=x=>(x+1+variant%3)%4;
  const policies=methods.map(m=>selector(m,catalog));
  const prev=methods.map(()=>[]);
  for(let t=0;t<4;t++){
    const changed=scene==='switch'&&t>=2;
    const truth={medium:changed&&variant>=2?other(medium):medium,
      subject:changed?other(subject):subject,
      phase:scene==='sufficient'?0:[0,1,2,2][t]};
    const q={...truth,weak:t===2&&variant%2===0};
    if(scene==='corrected'&&t===0){q.medium=other(medium);q.subject=other(subject);}
    if(scene==='noise'&&t===2){if(variant>=2)q.medium=other(medium);else q.subject=other(subject);}
    Object.freeze(q);
    const picks=policies.map(p=>p(q));
    if(!t)for(const p of picks)A.deepEqual(p,picks[0]);
    const base=catalog.filter(s=>s.medium===truth.medium).map(s=>s.id);
    const spec=catalog.filter(s=>s.subject===truth.subject&&s.phase===truth.phase).map(s=>s.id);
    A.equal(base.length,2);A.equal(spec.length,2);
    const decisions={};
    methods.forEach((m,i)=>{
      const {ids,scored,rollback}=picks[i];A.equal(ids.length,4);A.equal(new Set(ids).size,4);
      const hits=a=>a.filter(id=>ids.includes(id)).length;
      const b=hits(base),s=hits(spec),loads=4-hits(prev[i]);prev[i]=ids;
      const metrics={n:1,base:b,spec:s,complete:+(b+s===4),loads,scored,rollback:+rollback};
      decisions[m]={ids,...metrics};
      for(const bucket of [summary.all??={},stage[scene+'/'+t]??={},summary[scene]??={}]){
        const total=bucket[m]??={};
        for(const [k,v] of Object.entries(metrics))total[k]=(total[k]??0)+v;
      }
    });
    rows.push({trial,scene,t,q,truth,base,spec,decisions});
  }
}
console.log(JSON.stringify({summary,stage,catalog,rows},null,1));
