import {initial,record,restore} from './state.mjs';
export {initial,record as update};

export function retract(state,id) {
  const clean=restore(state,state.individual);
  if(!clean.events.some(e=>e.id===id)) throw Error('unknown-event');
  return clean.events.filter(e=>e.id!==id).reduce(record,initial(clean.individual));
}

// Only the observed action and its outcome provide evidence. Predictions and IDs never vote.
export function predict(state,lights) {
  if(typeof lights!=='string'||!/^[01]{4}$/.test(lights)) throw Error('invalid-lights');
  const evidence=state.events.filter(e=>e.action!==null && e.feedback!==null);
  const candidates=[];
  for(let i=0;i<4;i++) for(const invert of [false,true]) {
    const answer=x=>((x[i]==='1')!==invert)?'right':'left';
    if(evidence.every(e=>(answer(e.lights)===e.action)===e.feedback))
      candidates.push({position:i+1,invert,action:answer(lights)});
  }
  return {status:candidates.length===1?'candidate':candidates.length?'unknown':'conflict',
    action:candidates.length===1?candidates[0].action:null,
    candidates, evidenceIds:evidence.map(e=>e.id).sort(), contexts:new Set(evidence.map(e=>e.lights)).size};
}

export function choose(state,lights,gates) {
  const p=predict(state,lights), reasons=[];
  for(const key of ['opportunity','permitted','willing']) {
    if(typeof gates?.[key]!=='boolean') throw Error('invalid-gate');
    if(!gates[key]) reasons.push(key);
  }
  if(!p.action) reasons.push(p.status);
  return {prediction:p.action,action:reasons.length?null:p.action,reasons};
}
