import {read,steps} from '../local-uncertainty/reader.mjs';

// Only projections are accepted here. Pool order is the tie breaker.
export function decide(history,added,pool,first=false) {
  const r=read(history), ids=r.models.map((_,i)=>i);
  const initial=r.screen(ids,r.facts).keep;
  const screen=r.screen(initial,steps(added));
  const used=new Set(added.map(a=>`${a.n}:${a.x}`));
  const remaining=pool.filter(p=>!used.has(`${p.n}:${p.x}`));
  const {tool,options,pick}=r.choose(screen.keep,remaining);
  const stop=!screen.keep.length?'empty':screen.keep.length===1?'one':
    !remaining.length?'exhausted':pick===null?'same':null;
  const index=first?options.findIndex(o=>o.pairs>0):pick;
  return {screen,tool,options,stop,next:stop?null:options[index].x};
}
