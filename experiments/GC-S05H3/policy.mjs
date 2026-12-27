export function selector(method, catalog) {
  let pool, active, previous;
  const base = catalog.filter(s=>s.kind==='base');
  const spec = catalog.filter(s=>s.kind==='spec');
  return q => {
    let scored=0, rollback=false;
    function rank(items, cue) {
      return items.map(s=>{
        scored++;
        const score=s.kind==='base' ? 20*Number(s.medium===cue.medium)
          : 10*Number(s.subject===cue.subject)+5*Number(s.phase===cue.phase)
            +2*Number(s.phase===cue.phase+1);
        return {s,score};
      }).sort((a,b)=>b.score-a.score||a.s.id-b.s.id).map(r=>r.s);
    }
    if(!active){
      pool=rank(catalog,q).slice(0,6);
      active=pool.slice(0,4); previous=q;
    } else if(method==='pool') active=rank(pool,q).slice(0,4);
    else if(method==='full') active=rank(catalog,q).slice(0,4);
    else if(method==='retain') {
      // Reject weak changes to established attributes, but follow the current phase.
      rollback=q.weak && (previous.medium!==q.medium||previous.subject!==q.subject);
      const cue=rollback?{...previous,phase:q.phase}:q;
      const anchors=cue.medium===previous.medium?active.slice(0,2):rank(base,cue).slice(0,2);
      active=anchors.concat(rank(spec,cue).slice(0,2)); previous=cue;
    }
    return {ids:active.map(s=>s.id),scored,rollback};
  };
}
