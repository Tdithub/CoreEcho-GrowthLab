// The index holds family, slot and ID. Only selected entries are evaluated.
export function create(mode){
  const history=Array.from({length:32},()=>[]);
  let champion=null, pending=null;
  function quality(id){
    const h=history[id];
    if(h.length<5)return -1;
    const hits=h.reduce((a,e)=>a+Number(e.ok),0);
    return 5*hits>=4*h.length ? (hits+1)/(h.length+2) : -1;
  }
  function best(ids){
    return ids.filter(id=>quality(id)>=0).sort((a,b)=>quality(b)-quality(a)||a-b)[0]??null;
  }
  return {
    probe({cue,tick},call){
      if(pending)throw Error('previous feedback missing');
      const ids=new Set();
      function add(first,count,base=0,size=32){
        for(let j=0;j<size&&count>0;j++){
          const id=base+(first+j)%size;
          if(!ids.has(id)){ids.add(id);count--;}
        }
      }
      if(mode==='all')add(0,32);
      else if(mode==='fixed')add(0,4);
      else if(mode==='cue')add(tick*4,4,cue*8,8);
      else if(mode==='rotate')add(tick*4,4);
      else if(mode==='mix'||mode==='blind'||mode==='fallback'){
        if(champion!==null)ids.add(champion);
        const useCue=mode==='mix'||(mode==='fallback'&&(tick<16||(champion!==null&&(champion>>3)===cue)));
        if(useCue)add(tick*2,2,cue*8,8);
        add(tick*(useCue?1:3),4-ids.size);
      }else throw Error('unknown mode');
      pending=[...ids].map(id=>[id,call(id)]);
      return pending.map(([id])=>id);
    },
    feedback(tick,action,ok){
      if(!pending||typeof ok!=='boolean')throw Error('missing probe');
      const observed=ok?action:1-action;
      for(const h of history)while(h.length&&h[0].tick<=tick-64)h.shift();
      for(const [id,v] of pending){
        const h=history[id];h.push({tick,ok:v===observed});if(h.length>10)h.shift();
      }
      pending=null;
      champion=best(history.keys().toArray());
    },
    choose(call){
      if(pending)throw Error('unverified probe');
      return {skill:champion,button:champion===null?null:call(champion)};
    }
  };
}
