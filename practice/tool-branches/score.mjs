import assert from 'node:assert/strict';
import {tools,targets,codes,digits} from './practice.mjs';

function truth(x,[a,b]){
  const cells=[...digits(x)], chosen=a==='w'?'1':'2';
  const filtered=cells.map(c=>c===chosen?c:'0');
  const read=r=>b==='z'?r.reduce((n,c)=>n+Number(c!=='0'),0):r.findIndex(c=>c!=='0');
  return [10000+parseInt(filtered.join(''),3),read(cells),read(filtered)];
}
function audit(inputs){
  return inputs.map(x=>{
    const singles=codes.map(s=>tools[s](x));
    const paths=targets.map(([a,b])=>tools[b](tools[a](x)));
    const answers=targets.map(target=>truth(x,target));
    answers.forEach(([a,b,y],k)=>{
      assert.equal(a,singles[k>>1]);assert.equal(b,singles[2+k%2]);assert.equal(y,paths[k]);
    });
    return {x,singles,paths,answers};
  });
}
const sum=a=>a.reduce((v,w)=>v+w,0);
const mean=a=>a.length?sum(a)/a.length:null;
function pairs(rows){
  const data=rows.map(({x})=>{
    const s=digits(x);return [s.replaceAll('2','1'),[...s].sort().join('')];
  });
  return [0,1].map(k=>{
    const indices=[];
    for(const [i,row] of data.entries())for(let j=0;j<i;j++)if(row[k]===data[j][k])indices.push([j,i]);
    return indices;
  });
}
function group(rows,k,j){
  const answers=rows.map(r=>r.answers[k][j]);
  const freq={};for(const y of answers)freq[y]=(freq[y]??0)+1;
  const constant=Math.max(...Object.values(freq));
  const varying=rows.map((r,i)=>j===2?
    r.paths[k^1]!==answers[i]&&r.paths[k^2]!==answers[i]:r.answers[k^(j===0?2:1)][j]!==answers[i]);
  const pairSets=pairs(rows);
  const stats=(pred,idx)=>{
    if(!idx.length)return null;
    let correct=0,wrong=0,wait=0;
    const classes={};
    for(const i of idx){
      const y=answers[i], c=classes[y]??=[0,0];c[1]++;
      if(pred[i]===null)wait++;else if(pred[i]===y){correct++;c[0]++;}else wrong++;
    }
    return [correct,wrong,wait,correct+wrong,mean(Object.values(classes).map(([c,n])=>c/n))];
  };
  const all=answers.map((_,i)=>i), diff=all.filter(i=>varying[i]), other=all.filter(i=>!varying[i]);
  const evaluate=pred=>{
    const pairStats=pairSets.map(indices=>{
      const good=([i,l])=>pred[i]===answers[i]&&pred[l]===answers[l];
      const changed=indices.filter(([i,l])=>answers[i]!==answers[l]);
      return [indices.filter(good).length,indices.length,changed.filter(good).length,changed.length];
    });
    return {all:stats(pred,all),diff:stats(pred,diff),other:stats(pred,other),pairStats};
  };
  const overlap={};
  for(const [m,s] of [...codes,...targets.map(t=>t.join(''))].entries()){
    const pred=rows.map(r=>[...r.singles,...r.paths][m]);
    overlap[s]=[all,diff,other].map(indices=>stats(pred,indices)?.[0]??null);
  }
  return {meta:{freq,constant,diff:diff.length,other:other.length,overlap},evaluate,answers,diff};
}
function expectation(rows,path,answers,diff){
  const paths=targets.flatMap((p,i)=>path.every((s,j)=>!s||p[j]===s)?[i]:[]);
  const correct=rows.map((r,i)=>mean(paths.map(m=>Number(r.paths[m]===answers[i]))));
  return {paths,all:sum(correct),diff:diff.length?sum(diff.map(i=>correct[i])):null};
}
export function score(frozen){
  assert.ok(Object.isFrozen(frozen));
  const {runs,train,tests,layouts,empty}=frozen;
  const audits=tests.map(audit), vectors={}, grades={}, traces={};
  const indexes=new Map();
  function intern(store,value){
    if(!indexes.has(store))indexes.set(store,new Map());
    const map=indexes.get(store), key=JSON.stringify(value);
    if(!map.has(key)){const id=map.size;map.set(key,id);store[id]=value;}
    return map.get(key);
  }
  const reports=runs.map(({target,lines,withdrawals,trials},k)=>{
    const results=audits.map((rows,l)=>{
      const groups=[0,1,2].map(j=>group(rows,k,j)), byPlan={};
      for(const [name,t] of Object.entries(trials)){
        byPlan[name]=t.tests[l].map(({outputs,flow,...cost},j)=>{
          const scored=groups[j].evaluate(outputs);
          if(scored.all[2]===0&&j===2){
            assert.equal(flow.length,rows.length);
            for(const [i,[mid,input]] of flow.entries()){
              if(t.fault==='bypass'){assert.equal(mid,null);assert.equal(input,rows[i].x);}
              else {
                const symbols=lines[name]?.aliases??codes;
                assert.equal(mid,rows[i].singles[symbols.indexOf(t.path[0])]);
                assert.equal(input,t.fault==='mask'?10000:mid);
              }
            }
          }
          return intern(grades,{...cost,...scored,vector:intern(vectors,outputs),flow:intern(traces,flow)});
        });
      }
      const measured=(name,j=2)=>grades[byPlan[name][j]];
      for(const name of ['main','mainBefore','BA','BABefore','restart','restartBefore','rebuild','rebuildBefore','readJoin','flat','rematch','reverse','ARestored','BRestored','AFirst','BFirst','AOneBack','BOneBack'])assert.deepEqual(byPlan[name],byPlan.full);
      for(const name of ['rename','both'])for(const j of [0,1,2]){
        assert.equal(measured(name,j).vector,measured('full',j).vector);
        assert.equal(measured(name,j).flow,measured('full',j).flow);
      }
      for(const [j,key] of ['A','B'].entries()){
        assert.equal(measured(key+'All',j).all[2],rows.length);
        assert.equal(measured(key+'All').all[2],rows.length);
        assert.equal(measured(key+'All',1-j).vector,measured('full',1-j).vector);
        for(const point of ['First','All','OneBack','Restored'])assert.deepEqual(byPlan[key+point+'Old'],byPlan.full);
      }
      for(const name of ['none','onlyA','onlyB','empty','shiftA','shiftB','shiftBoth','withdrawA','withdrawB'])assert.equal(measured(name).all[2],rows.length);
      for(const name of ['noCounter','withdrawCounter','broken']){
        for(const j of [1,2]){
          if(target[1]==='n')assert.equal(measured(name,j).vector,measured('full',j).vector);
          else if(name==='broken')assert.equal(measured(name,j).all[1],rows.length);
          else assert.equal(measured(name,j).all[2],rows.length);
          if(name!=='broken')assert.ok(!measured(name,j).perTool.z);
        }
      }
      const {answers,diff}=groups[2], matched={};
      for(const name of ['full','onlyA','onlyB','none'])matched[name]=expectation(rows,trials[name].path,answers,diff);
      const blind=expectation(rows,[null,null],answers,diff);
      assert.deepEqual(matched.none,blind);
      if(diff.length){
        assert.equal(measured('full').diff[0],matched.full.diff);
        for(const name of ['onlyA','onlyB','none'])assert.ok(matched.full.diff>matched[name].diff);
        for(const name of ['swapA','swapB','mask','bypass'])assert.ok(measured(name).diff[0]<matched.full.diff);
      }
      for(const [i,path] of targets.entries())assert.deepEqual(vectors[measured('fixed'+path.join('')).vector],rows.map(r=>r.paths[i]));
      return {questions:groups.map(g=>g.meta),matched,blind,byPlan};
    });
    const settings=Object.fromEntries(Object.entries(trials).map(([name,{tests,...data}])=>[name,data]));
    return {target,lines,withdrawals,settings,results};
  });
  const means=tests.map((inputs,l)=>{
    const avg={};
    for(const name of ['full',...targets.map(t=>'fixed'+t.join(''))])avg[name]=mean(reports.map(r=>grades[r.results[l].byPlan[name][2]].all[0]/inputs.length));
    for(const name of ['none','onlyA','onlyB'])avg[name]=mean(reports.map(r=>r.results[l].matched[name].all/inputs.length));
    return avg;
  });
  return {layouts,empty,train,means,reports,grades,vectors,traces,audits};
}
