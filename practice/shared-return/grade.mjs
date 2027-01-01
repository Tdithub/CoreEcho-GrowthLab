import assert from 'node:assert/strict';
import {matches} from '../local-uncertainty/score.mjs';
import {steps} from '../local-uncertainty/reader.mjs';

// Independent coordinate evaluator; never used in action selection or forecasting.
function check(w,{n,c,x,y}){
  const cells=[];
  for(let v=x,i=0;v;v>>>=1,i++)if(v&1)cells.push([Math.floor(i/n),i%n]);
  const three=cells.length===3,two=new Set(cells.map(p=>p[0])).size===2;
  const trigger={three,narrow:n===3,twoRows:two,intersection:three&&two}[w.condition];
  const dx=cells.length>1&&trigger?w.dx:0;
  let z=0;
  for(const [r,k] of cells){
    const [a,b]={a:[r,k+1+dx],b:[r+1,k],c:[k,n-r-1],d:[r,n-k-1]}[c];
    z+=2**((a%n)*n+(b+n)%n);
  }
  assert.equal(z,y);
}
const count=text=>[...'RWD'].map(c=>[...text].filter(v=>v===c).length);
function transition(a,b,indices){
  const matrix=Array(9).fill(0);
  for(const i of indices) matrix['RWD'.indexOf(a[i])*3+'RWD'.indexOf(b[i])]++;
  return matrix;
}
export function grade({history,worlds,old},{questions,forecasts,stages,cuts},archive){
  assert.deepEqual(questions,archive.questions);assert.deepEqual(worlds.map(t=>t.w),archive.environments);
  const fresh=questions.flatMap((q,i)=>q.group==='new'?[i]:[]);
  return worlds.map(({w,shared,trials},j)=>{
    const {truth}=archive.scores[j];let checked=0;
    const verify=f=>{check(w,f);checked++;};
    steps(history).forEach(verify);verify(old[j].fact);verify(shared.fact);
    for(const [i,q] of questions.entries()){
      const {out}=truth[i];assert.equal(out.length,q.path.length);
      steps([{...q,out}]).forEach(verify);
      if(q.group==='new')assert(!matches(q,out,steps(history)).some(Boolean));
    }
    const tables={};
    function evaluate(id){
      if(tables[id])return tables[id];
      const {answers,extra,keep}=forecasts[id];
      const marks=answers.map((v,i)=>v===null?'D':v===truth[i].out.at(-1)?'R':'W').join('');
      const overlaps=questions.flatMap((q,i)=>{
        const refs=matches(q,truth[i].out,extra);return refs.some(Boolean)?[[i,refs]]:[];
      });
      const hits=new Set(overlaps.map(([i])=>i));
      const tally=ids=>count(ids.map(i=>marks[i]).join(''));
      const groups=Object.fromEntries(['pixel','seen','replay','new'].map(g=>[g,tally(questions.flatMap((q,i)=>q.group===g?[i]:[]))]));
      for(const g of ['pixel','seen','replay'])assert.deepEqual(groups[g].slice(1),[0,0]);
      if(w.condition!=='intersection'){assert(keep.length);assert.equal(groups.new[1],0);}
      return tables[id]={marks,groups,overlaps,overlap:tally(fresh.filter(i=>hits.has(i))),unseen:tally(fresh.filter(i=>!hits.has(i)))};
    }
    const results=trials.map(({arms},k)=>arms.map((a,h)=>{
      for(const e of a.log)if(e.kind!=='received')verify(e.fact);
      const ids=stages[j][k][h],rows=ids.map(evaluate);
      assert.deepEqual(forecasts[ids[1]].keep,a.back);assert.deepEqual(forecasts[ids[2]].keep,a.keep);
      if(a.provided)assert.deepEqual(ids,stages[j][k][h-1]);
      const overlaps=new Set(rows[2].overlaps.map(([i])=>i));
      function changes(indices){return [[0,1],[1,2],[0,2]].map(([p,q])=>transition(rows[p].marks,rows[q].marks,indices));}
      const [directAtArm,armAtDirect]=cuts[j][k][h],direct=stages[j][k][0][2];
      function pair(d,b){
        const left=evaluate(d),right=evaluate(b),seen=new Set([...left.overlaps,...right.overlaps].map(([i])=>i));
        return {ids:[d,b],new:[left.groups.new,right.groups.new],jointUnseen:transition(left.marks,right.marks,fresh.filter(i=>!seen.has(i)))};
      }
      return {ids,atArm:pair(directAtArm,ids[2]),atDirect:pair(direct,armAtDirect),new:rows.map(t=>t.groups.new),changes:changes(fresh),unseenChanges:changes(fresh.filter(i=>!overlaps.has(i))),
        overlapChanges:changes(fresh.filter(i=>overlaps.has(i))),effects:[0,1,2,3].map(v=>a.log.filter(e=>e.kind!=='received'&&e.effect===v).length)};
    }));
    return {checked,tables,results};
  });
}
