import assert from 'node:assert/strict';

export const fields=['right','wrong','defer','middleSplit','addedRight','addedWrong','fixed','harmed','lostCoverage','avoidedWrong','oldHit','extraHit'];
const zero=()=>fields.map(()=>0);
const plus=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k);
export function score(questions,truth,all,masked,union) {
  const groups={};
  for(const [i,{group,n,kind}] of questions.entries()) {
    const {out,old,extra}=truth[i], y=out.at(-1);
    const {answer,middle}=all[i], u=union[i].answer;
    const right=answer===y, defer=answer===null, wrong=!right&&!defer;
    const added=masked[i].answer===null;
    const delta=[right,wrong,defer,middle,added&&right,added&&wrong,u!==y&&right,u===y&&wrong,
      u===y&&defer,u!==y&&defer,old.some(Boolean),extra.some(Boolean)].map(Number);
    for(const g of [group,`${group}${n}.${kind}`]) groups[g]=plus(groups[g]??zero(),delta);
  }
  return groups;
}
export function mean(scores) {
  assert.equal(scores.length,4);
  return Object.fromEntries(Object.keys(scores[0]).map(g=>[g,scores.reduce((a,s)=>plus(a,s[g],1/4),zero())]));
}
// Local truth hits are computed only after all forecasts are sealed. Neither
// the intermediate bitmap nor these matches are supplied to any predictor.
export function matches({n,path,x},out,facts) {
  return [...path].map((c,j)=>facts.find(f=>f.n===n&&f.c===c&&f.x===(j?out[j-1]:x))?.ref??null);
}
