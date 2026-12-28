// The individual never receives phase boundaries, answers, or unread features.
export function individual(mode, state={}) {
  function situate(material) {
    return state[mode==='pooled'?'both':material] ??= {visits:0, traces:[[],[],[]]};
  }
  function reliability(history) {
    if(mode==='focusFail'||mode==='bothFail')history=history.filter(e=>!e.ok);
    return (1+history.filter(e=>e.ok).length)/(history.length+2);
  }
  function invert(history) {
    if(mode==='mapFail'||mode==='bothFail')history=history.filter(e=>!e.ok);
    let vote=0;
    for(const e of history) vote+=(e.value===e.action)===e.ok ? 1 : -1;
    return Number(vote<0);
  }
  return {
    snapshot:()=>JSON.stringify(state),
    attempt(material,look,act) {
      const local=situate(material), t=local.visits++;
      let cue=0;
      if(mode==='cycle') cue=t%3;
      else if(t%4===0) cue=(t/4)%3;
      else for(let j=1;j<3;j++){
        if(reliability(local.traces[j])>reliability(local.traces[cue])) cue=j;
      }
      const history=local.traces[cue], value=look(cue);
      const action=value^invert(history), ok=act(action);
      const keep=mode!=='blind' && (mode!=='errors'||!ok);
      if(keep){
        history.push({visit:t,cue,value,action,ok});
        if(history.length>8)history.shift();
      }
      return `${cue}${value}${action}${+ok}${+keep}`;
    }
  };
}
