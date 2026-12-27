import {isolate} from './offline.mjs';
import {mkdtempSync,rmdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('.',import.meta.url));
const root=mkdtempSync(base+'home-');
isolate(root,'H6');
process.on('exit',()=>{
  process.chdir(base);
  for(const p of [root+'/H6-inner',root+'/H6-outer',root]) rmdirSync(p);
});
const {default:assert}=await import('node:assert/strict');
function judge(style,seen,entries,policy){
  const pool=policy==='all'?entries:entries.filter(([s])=>s===style);
  const votes=policy==='roots'?[...new Map(pool.map(([,src,n])=>[src,n])).values()]:pool.map(e=>e[2]);
  const pred=votes.find(n=>votes.filter(v=>v===n).length*2>votes.length)??null;
  return {pred,verdict:pred===null?'unknown':pred===seen?'ok':'error'};
}
function simulate(){
  const targets={real:3,icon:1},rows=[];
  for(const style of Object.keys(targets)) for(const draw of [1,2,3])
  for(const seen of [draw,draw%3+1]) for(const bad of [0,1]){
    const other=style==='real'?'icon':'real';
    const a=[style,'A',targets[bad?other:style]];
    const additions=[[],[[other,'X',targets[other]]],[a],[[...a],[...a],[...a]],
      [[style,'B',targets[style]],[style,'C',targets[style]]]];
    const entries=[];
    for(const [stage,batch] of additions.entries()){
      entries.push(...batch);
      for(const policy of ['all','scoped','roots']){
        const result=judge(style,seen,entries,policy);
        if(stage===4) assert.equal(result.pred,targets[bad && policy!=='roots'?other:style]);
        if(stage===2 && !bad && policy==='all') assert.equal(result.pred,null);
        rows.push({style,draw,seen,stage,bad,policy,...result});
      }
    }
  }
  assert.equal(rows.length,360);
  assert.equal(new Set(rows.map(r=>Object.values(r).slice(0,6).join(':'))).size,360);
  return {rows};
}
console.log(JSON.stringify(simulate(),null,2));
