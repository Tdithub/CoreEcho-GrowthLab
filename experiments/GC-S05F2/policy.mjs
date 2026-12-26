function fit(rows){
  const misses=[0,1,2,3].map(i=>rows.filter(([x,y])=>((x>>i)&1)!==y).length);
  const i=misses.indexOf(0);
  return {unique:i>=0&&misses.lastIndexOf(0)===i?i:null,miss:Math.min(...misses)};
}
export function learner(mode){
  const history=[],probe=[];
  let next=0,stopped=false,checking=false,left=0,verdict='none';
  function model(){return history.length<6?null:fit(history).unique;}
  function choose(t,cash,signal,allowed,quit){
    if(!allowed||quit)stopped=true;
    if(stopped)return '-';
    const floor=t<48?8:0;
    if(signal&&mode!=='ignore'){
      if(mode==='burst')left=8;
      else if(cash-(mode==='floor'?floor:0)>=4)checking=true;
      else verdict='blocked';
    }
    if(!cash)return '-';
    if(checking){next=t+1;return 'V';}
    if(left){
      if(mode==='floor'&&cash<=floor){left=0;return '-';}
      left--;next=t+1;return mode==='burst'?'B':'A';
    }
    if(cash<=floor)return '-';
    if(t<next&&(model()!==null||cash<64-t))return '-';
    if(history.length<8){next=t+1;return 'P';}
    if(model()!==null){next=t+7;return 'R';}
    if(fit(history).miss>=2){next=t+4;return 'R';}
    next=t+1;return 'P';
  }
  function observe(action,x,y){
    const item=[x,y];history.push(item);if(history.length>8)history.shift();
    if(action==='V'){
      probe.push(item);
      if(probe.length===4){
        checking=false;
        const pass=fit(probe).unique!==null;
        verdict=pass?'pass':'reject';left=pass?4:0;
      }
    }
  }
  return {choose,observe,model,verdict:()=>checking?'partial':verdict};
}
