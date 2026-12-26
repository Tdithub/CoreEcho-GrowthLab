const button=(name,x)=>name==='A'?x>>3:(x>>2)&1;
export function policy(mode){
 let current='A',remaining=24,pending=null;
 const history=[],table=new Map();
 return {
  get strategy(){return current;},
  choose(x){
   if(pending)throw Error('feedback required');
   let kind='use',action;
   if(current!=='table') action=button(current,x);
   else if(table.has(x))action=table.get(x);
   else if(remaining>0){kind='learn';remaining--;action=0;}
   else return {kind:'skip',action:null};
   pending={x,action};return {kind,action};
  },
  feedback(ok){
   if(!pending||typeof ok!=='boolean')throw Error('no action or invalid feedback');
   const {x,action}=pending;pending=null;const side=ok?action:1-action;
   history.push({x,side});
   if(mode==='stay')return;
   if(mode==='flip'){if(!ok)current=current==='A'?'B':'A';return;}
   if(current==='table'){
    if(table.has(x)&&table.get(x)!==side)table.delete(x);else table.set(x,side);
   }
   const recent=history.slice(-12);
   const losses=['A','B'].map(s=>recent.filter(e=>button(s,e.x)!==e.side).length);
   const best=losses[0]<=losses[1]?0:1;
   if(recent.length>=8&&Math.min(...losses)>=3){current='table';return;}
   if(losses[best]<=1&&losses[1-best]-losses[best]>=3)current=['A','B'][best];
  }
 };
}
