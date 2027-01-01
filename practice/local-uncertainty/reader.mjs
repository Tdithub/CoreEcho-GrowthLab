// Inputs: projections of acts and public questions only. No core, archive or world.
const key=(n,c,x)=>`${n}:${c}:${x}`;
const unique=xs=>[...new Set(xs)];
function features(n,x) {
  const rows=new Set(),cols=new Set();
  let count=0;
  for(let i=0;i<n*n;i++) if(x&(1<<i)) {
    rows.add(Math.floor(i/n)); cols.add(i%n); count++;
  }
  return {count,width:n,rows:rows.size,cols:cols.size};
}
function shift(n,x,dx) {
  const k=(n+dx)%n, mask=(1<<n)-1;
  let y=0;
  for(let i=0;i<n*n;i+=n) {
    const line=(x>>>i)&mask;
    y|=((line<<k | line>>>(n-k))&mask)<<i;
  }
  return y;
}
export function steps(rows) {
  return rows.flatMap(({id,n,x,path,out})=>path.split('').map((c,i)=>({
    ref:`${id}/${i+1}`,n,c,x:i?out[i-1]:x,y:out[i]
  })));
}
export function read(rows) {
  const facts=steps(rows), exact=new Map(), pixels=new Map();
  for(const f of facts) {
    const k=key(f.n,f.c,f.x);
    if(exact.has(k)&&exact.get(k).y!==f.y) throw Error('non-deterministic observations');
    if(!exact.has(k)) exact.set(k,f);
    if(!(f.x&(f.x-1))) pixels.set(k,f);
  }
  function base(n,c,x,refs) {
    let y=0;
    for(let bit=1;bit<=x;bit*=2) if(x&bit) {
      const p=pixels.get(key(n,c,bit));
      y|=p.y; refs?.push(p.ref);
    }
    return y;
  }
  const discrepancies=[];
  for(const {ref,n,c,x,y} of facts) {
    const refs=[], expected=base(n,c,x,refs);
    if(expected!==y) discrepancies.push({ref,n,c,x,y,expected,refs,values:features(n,x)});
  }
  const affected=unique(discrepancies.map(f=>f.c));
  const models=[{}];
  for(const {c,values} of discrepancies) for(const [field,value] of Object.entries(values)) {
    for(const dx of [-2,1]) if(!models.some(m=>m.c===c&&m.field===field&&m.value===value&&m.dx===dx))
      models.push({c,field,value,dx});
  }
  function apply(i,n,c,x) {
    const m=models[i], y=base(n,c,x);
    return c===m.c && (x&(x-1)) && features(n,x)[m.field]===m.value ? shift(n,y,m.dx) : y;
  }
  // The complement of each rejection list in `tested` is its exact support.
  function screen(ids,observations) {
    const rejected={},keep=[];
    for(const i of ids) {
      const misses=[];
      for(const {ref,n,c,x,y} of observations) {
        const predicted=apply(i,n,c,x);
        if(predicted!==y) misses.push([ref,predicted]);
      }
      if(misses.length) rejected[i]=misses; else keep.push(i);
    }
    return {tested:observations.map(f=>f.ref),rejected,keep};
  }
  function choose(ids,pool) {
    const options=pool.map(({n,x})=>{
      const outputs=ids.map(i=>apply(i,n,affected[0],x));
      const pairs=outputs.reduce((s,y,j)=>s+outputs.slice(j+1).filter(v=>v!==y).length,0);
      return {n,x,outputs,pairs};
    });
    const max=Math.max(...options.map(o=>o.pairs));
    return {tool:affected[0]??null,ids,options,pick:max?options.findIndex(o=>o.pairs===max):null};
  }
  function forecast(mode,ids,questions,extra=[]) {
    const memory=new Map(exact);
    for(const f of extra) {
      const k=key(f.n,f.c,f.x);
      if(!memory.has(k)) memory.set(k,f);
    }
    if(mode==='rules'&&!ids.length) mode='fallback';
    const routes=mode==='rules'?ids:[0];
    return questions.map(({n,x,path})=>{
      const hits=new Set();
      const runs=routes.map(i=>{
        let v=x;
        return [...path].map((c,j)=>{
          if(v===null||mode==='empty') return v=null;
          const f=memory.get(key(n,c,v));
          if(f) hits.add(`${j+1}:${f.ref}`);
          if(mode==='exact'||((mode==='mask'||mode==='fallback')&&affected.includes(c))) return v=f?.y??null;
          return v=apply(i,n,c,v);
        });
      });
      const finals=unique(runs.map(r=>r.at(-1)));
      const middle=path.length>1 && unique(runs.map(r=>r[0])).length>1;
      const answer=finals.length===1?finals[0]:null;
      const why=answer!==null?null:mode==='empty'?'global':finals.length>1?'split':mode==='exact'?'unseen':'blocked';
      return {answer,middle,why,hits:[...hits],runs};
    });
  }
  return {facts,discrepancies,affected,models,screen,choose,forecast};
}
