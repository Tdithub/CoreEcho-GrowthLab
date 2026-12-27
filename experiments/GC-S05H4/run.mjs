import {isolate} from './offline.mjs';
import {mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
isolate(mkdtempSync(fileURLToPath(new URL('./home-',import.meta.url))), 'H4');
const {default:assert}=await import('node:assert/strict');
const skills=['构图','透视','光影','造型','人体','服装','动物','毛发','鹿角','笔墨','留白','树木'];
const needs={P:[0,1,4,5],D:[1,6,7,8],W:[0,4,9,10],F:[0,1,2,11],R:[0,1,4,9]};
const tracks={insert:'PDPF',style:'PWRF',rapid:'PDPDPDPF',missing:'PDPF',stale:'PDRF',noise:'PPPF'};
function selector(method,available){
  let active=[],standby=[],restoreNext=null;
  return cue=>{
    const old=active, reserve=standby, counts=[0,0];
    const restored=restoreNext!==null;
    active=restoreNext??needs[cue].filter(id=>available.has(id))
      .filter(id=>method!=='fixed'||++counts[Number(id>=4)]<=2).slice(0,4);
    restoreNext=method==='restore'&&cue==='D'?old:null;
    standby=['warm','restore'].includes(method)?[...old,...reserve].filter(id=>!active.includes(id)).slice(0,2):[];
    const cold=active.filter(id=>!old.includes(id)&&!reserve.includes(id)).length;
    const hits=active.filter(id=>reserve.includes(id)).length;
    assert.equal(new Set([...active,...standby]).size,active.length+standby.length);
    assert.equal(cold+hits,active.filter(id=>!old.includes(id)).length);
    return {active,standby,cold,hits,restored};
  };
}
const rows=[];
for(const [scene,track] of Object.entries(tracks)){
  const available=new Set(skills.keys());
  if(scene==='missing')available.delete(8);
  for(const method of ['fixed','dynamic','warm','restore']){
    const select=selector(method,available);
    for(const [i,truth] of [...track].entries()){
      const cue=scene==='noise'&&i===1?'D':truth;
      const d=select(cue);
      const missing=needs[truth].filter(id=>!d.active.includes(id));
      rows.push({scene,method,step:i+1,truth,cue,...d,complete:!missing.length,missing});
    }
  }
}
assert.equal(rows.length,112);
const get=(scene,method,step)=>rows.find(r=>r.scene===scene&&r.method===method&&r.step===step);
assert.deepEqual(get('stale','restore',3).missing,[9]);
assert.deepEqual(get('noise','warm',2).missing,[0,4,5]);
assert.deepEqual(get('missing','dynamic',2).missing,[8]);
assert.deepEqual(get('insert','fixed',4).missing,[2]);
assert.equal(get('rapid','warm',7).hits,2);
assert.equal(get('insert','restore',3).cold,1);
console.log(JSON.stringify({skills,needs,tracks,absent:{missing:[8]},rows},null,2));
