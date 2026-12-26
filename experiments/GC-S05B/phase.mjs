import {newAgent} from './policy.mjs';
export function phaseControl(prior){
  const report=[];
  for(const period of [5,12])for(let offset=0;offset<period;offset++)for(const initial of [0,1]){
    const agents=[newAgent(),newAgent(prior),newAgent()];
    const errors=[0,0,0,0,0];let anchor=0;
    for(let t=0;t<120;t++){
      const choices=agents.map((a,j)=>a.choose(false,j===2?1:null).action);
      choices.push(anchor^(Math.floor(t/period)%2));
      // A privileged ceiling: knows both period and offset, but not the initial side.
      choices.push(anchor^(Math.floor((t+offset)/period)%2));
      const answer=initial^(Math.floor((t+offset)/period)%2);
      choices.forEach((x,j)=>{errors[j]+=Number(x!==answer);if(j<3)agents[j].receive(x===answer);});
      if(t===0)anchor=answer;
    }
    report.push({period,offset,initial,errors});
  }
  return report;
}
