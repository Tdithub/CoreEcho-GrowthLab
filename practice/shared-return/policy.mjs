// No environment, core, archive, or grader. Build all predicted edges from the D2c reader.
import assert from 'node:assert/strict';
import {read} from '../local-uncertainty/reader.mjs';
const codes=[...'abcd'];
export function policy(rows){
  const r=read(rows), initial=r.screen(r.models.map((_,i)=>i),r.facts);
  const pixels=new Map(r.facts.filter(f=>!(f.x&(f.x-1))).map(f=>[`${f.n}:${f.c}:${f.x}`,f.y]));
  assert.equal(pixels.size,136);
  const edges=new Map(),reverse=new Map(),maps=new Map();
  function graph(n,i){
    const key=`${n}/${i}`;
    if(!edges.has(key)){
      const next=new Map(),prev=new Map();
      const qs=[];
      for(let a=0;a<n*n;a++) for(let b=0;b<a;b++) for(let c=0;c<b;c++){
        const x=(1<<a)|(1<<b)|(1<<c);
        next.set(x,[]);prev.set(x,[]);
        for(const path of codes) qs.push({n,x,path});
      }
      // The historical forecast uses the cached pixel table internally; cross-check all union edges.
      if(i===initial.keep[0]) for(const [j,{answer}] of r.forecast('union',[],qs).entries()){
        const {x,path}=qs[j];let y=0;
        for(let bit=1;bit<=x;bit*=2) if(bit&x)y|=pixels.get(`${n}:${path}:${bit}`);
        assert.equal(answer,y);
      }
      for(const [j,{answer}] of r.forecast('rules',[i],qs).entries()){
        const {x}=qs[j];next.get(x).push(answer);prev.get(answer).push(x);
      }
      edges.set(key,next);reverse.set(key,prev);
    }
    return [edges.get(key),reverse.get(key)];
  }
  function shortest(n,x,target,i){
    const [next,prev]=graph(n,i),key=`${n}/${target}/${i}`;
    if(!maps.has(key)){
      const dist=new Map([[target,0]]),queue=[target];
      for(const y of queue) for(const v of prev.get(y)) if(!dist.has(v)){
        dist.set(v,dist.get(y)+1);queue.push(v);
      }
      maps.set(key,dist);
    }
    const d=maps.get(key),length=d.get(x)??null;
    return {i,length,first:length===null?'':codes.filter((_,j)=>d.get(next.get(x)[j])===length-1).join('')};
  }
  function vote(n,x,target,keep){
    const paths=keep.map(i=>shortest(n,x,target,i));
    const votes=codes.map(c=>paths.filter(p=>p.first.includes(c)).length),max=Math.max(...votes);
    return {paths,votes,c:max?codes[votes.indexOf(max)]:null};
  }
  function side(keep,used,reverseOrder){
    if(!keep.length)return {stop:'empty'};
    if(keep.length===1)return {stop:'unique'};
    const pool=[7,33,19].filter(x=>!used.includes(x)).map(x=>({n:x===19?3:5,x}));
    if(!pool.length)return {stop:'exhausted'};
    const decision=r.choose(keep,reverseOrder?pool.reverse():pool);
    return {decision,stop:decision.pick===null?'agree':null};
  }
  return {r,initial,vote,side,stats:()=>({graphs:edges.size,distances:maps.size,pixels:pixels.size})};
}
