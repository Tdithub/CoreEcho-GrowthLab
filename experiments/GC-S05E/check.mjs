import {readFileSync,mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isolate} from './offline.mjs';
const base=new URL('./',import.meta.url);
isolate(mkdtempSync(fileURLToPath(new URL('check-',base))),'check');
const {default:assert}=await import('node:assert/strict');
const {report,runs}=JSON.parse(readFileSync(new URL('final.json',base)));
assert.equal(runs.length,1728);
assert.equal(Object.keys(report).length,9);
for(const [world,rows] of Object.entries(report)){
  for(const mode of ['fixed','react','progress']){
    const group=runs.filter(r=>r.world===world&&r.mode===mode);
    assert.deepEqual(group.map(r=>r.seed),Array.from({length:64},(_,i)=>i+1));
    for(const r of group){
      assert.equal(r.practice+r.retry+r.help+r.pause,64);
      assert.equal(r.cost,r.practice+r.retry+2*r.help);
      assert(r.cost<=36&&r.retry<=10);
      assert.equal(r.correct+r.wrong+r.abstain,64);
      assert.equal(r.abstain,r.model===null?64:0);
      if(r.trace){
        assert.equal(r.trace.length,64);
        for(const e of r.trace){
          assert.equal(e.length,{pause:1,help:2,retry:3,practice:3}[e[0]]);
          if(e[0]==='help')assert([0,1].includes(e[1]));
        }
      }
    }
    for(const [k,v] of Object.entries(rows[mode])){
      const total=group.reduce((a,r)=>a+(k==='coverage'?(64-r.abstain)/4096:r[k]),0);
      assert.equal(total,v);
    }
  }
}
for(const w of ['warmGood','warmBad','warmDenied'])assert.deepEqual(report[w].fixed,report.stable.fixed);
assert(report.warmBad.progress.help>0&&report.warmDenied.progress.help===0);
console.log('PASS 27 summaries / 1728 runs');
