// Observations are inferred only from the chosen button and the returned binary feedback.
export const names=['majority','stay','rhythm','cue','smooth'];
export function options(observed,signal){
  const n=observed.length,last=observed.at(-1)??0;
  const majority=Number(observed.reduce((a,b)=>a+b,0)>n/2);
  const runs=[];
  for(const x of observed){if(x===runs.at(-1)?.value)runs.at(-1).len++;else runs.push({value:x,len:1});}
  // Do not trust the first run: observation could have started mid-phase.
  const period=runs.length>=3?runs.at(-2).len:null;
  const rhythm=period!==null&&runs.at(-1).len===period?1-last:last;
  const smooth=n<3?last:Number(observed.slice(-3).reduce((a,b)=>a+b,0)>=2);
  return [majority,last,rhythm,signal?1-last:last,smooth];
}
export function newAgent(prior=[0,0,0,0,0]){
  const observations=[],errors=[];
  let pending=null;
  return {
    choose(signal,fixed=null){
      if(pending)throw Error('feedback due');
      const votes=options(observations,signal);
      const loss=prior.map((base,i)=>base+errors.slice(-24).reduce((a,row)=>a+row[i],0));
      const i=fixed===null?loss.indexOf(Math.min(...loss)):fixed;
      pending={votes,action:votes[i]};
      return {action:pending.action,selected:i,rhythm:votes[2]};
    },
    receive(ok){
      if(!pending||typeof ok!=='boolean')throw Error('unmatched feedback');
      const inferred=pending.action^Number(!ok);
      observations.push(inferred);errors.push(pending.votes.map(v=>Number(v!==inferred)));pending=null;
    },
    losses(){return prior.map((_,i)=>errors.reduce((a,row)=>a+row[i],0));}
  };
}
