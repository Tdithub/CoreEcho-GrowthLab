// The only inputs are resources and paid observations, never a test score.
export function learner(mode) {
  const recent=[];
  let hint=-1, failed=false, wait=0, retries=0;
  function rank(){
    return [0,1,2,3].map(i=>{
      const hits=recent.filter(([x,y])=>((x>>i)&1)===y).length;
      return {i,hits,score:hits+2*((i>>1)===hint)};
    }).sort((a,b)=>b.score-a.score||a.i-b.i);
  }
  function decide(cash,allowed,available){
    if(!available||!cash)return 'pause';
    if(mode==='fixed')return 'practice';
    if(mode==='react')return failed&&allowed&&cash>=2?'help':'practice';
    if(wait){wait--;return wait===0&&rank()[0].hits===8?'practice':'pause';}
    const top=rank()[0];
    if(recent.length<8)return 'practice';
    if(top.hits===8){wait=2;return 'pause';}
    if(top.hits===7)return 'practice';
    if(hint<0&&allowed&&cash>=2)return 'help';
    if(retries>=10)return 'pause';
    retries++;wait=2;return 'retry';
  }
  return {
    decide,
    observe(x,y){
      failed=((x>>rank()[0].i)&1)!==y;
      recent.push([x,y]);if(recent.length>8)recent.shift();
    },
    advise(i){hint=i;failed=false;},
    freeze(){
      const [a,b]=rank();
      return recent.length>=6&&a.hits>=recent.length-1&&a.score>b.score?a.i:null;
    }
  };
}
