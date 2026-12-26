// Only paid training examples enter the rolling window.
export function skill(prior=null){
  let rows=[];
  function state(){
    const rank=[0,1,2,3].map(i=>({i,n:rows.filter(([x,y])=>((x>>i)&1)===y).length}))
      .sort((a,b)=>b.n-a.n||a.i-b.i);
    const [a,b]=rank;
    const model=rows.length<6?prior:(a.n===rows.length&&a.n>b.n?a.i:null);
    return {model,size:rows.length,miss:rows.length-a.n};
  }
  return {state,observe(x,y){rows.push([x,y]);rows=rows.slice(-8);},
    save(){return JSON.stringify({rows,prior});},
    load(s){({rows,prior}=JSON.parse(s));}};
}

export function schedule(mode){
  let next=0,burst=0,stopped=false;
  return function choose(t,cash,visible,signal,allowed,quit){
    if(!allowed||quit)stopped=true;
    if(stopped||!cash)return 'pause';
    if(mode==='block')return 'practice';
    if(mode==='even')return Math.floor((t+1)*24/64)>Math.floor(t*24/64)?'practice':'pause';
    if(mode==='cue'&&signal)burst=8;
    if(burst){burst--;next=t+1;return 'cuePractice';}
    if(t<48&&cash<=8)return 'pause';
    if(t<next&&(visible.model!==null||cash<64-t))return 'pause';
    if(visible.size<8){next=t+1;return 'practice';}
    if(visible.model!==null){next=t+7;return 'probe';}
    if(visible.miss>=2){next=t+4;return 'probe';}
    next=t+1;return 'practice';
  };
}
