// No environment, score, world identifier or access to the archive.
export const codes = [...'abcd'];
export const family = ['=', ...codes.flatMap(c=>[c+'-2', c+'+1'])];
export const order = reverse => reverse ? [...codes].reverse() : [...codes];
export const paths = alphabet => [...alphabet, ...alphabet.flatMap(c=>alphabet.map(d=>c+d))];
const map = (keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
const same = (a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function learn(rows) {
  const table = new Map(rows.map(r=>[[r.context,r.path[0],r.input].join(':'),r]));
  function simulate({n,x,path},model,refs) {
    const steps = [x];
    for (const c of path) {
      const multi = x & (x-1);
      let y = 0;
      for (let bit=1;bit<=x;bit*=2) if (x & bit) {
        const row = table.get([n,c,bit].join(':'));
        y |= row.output;
        refs?.push(row.id);
      }
      x = y;
      if (multi && model[0]===c) {
        const k = (n+Number(model.slice(1)))%n, mask = (1<<n)-1;
        x = 0;
        for (let i=0;i<n*n;i+=n) {
          const line = (y>>>i)&mask;
          x |= (((line<<k)|(line>>>(n-k)))&mask)<<i;
        }
      }
      steps.push(x);
    }
    return steps;
  }
  function opening({n,x,y}) {
    const forecasts = paths(codes).map(path=>{
      const refs = [], steps = simulate({n,x,path},'union',refs);
      return {path,steps,refs};
    });
    const [pick,...unused] = forecasts.filter(r=>r.steps.at(-1)===y).map(r=>r.path);
    return {pick,unused,forecasts};
  }
  function filter(models,{task,seen}) {
    const expected = map(models,m=>{
      const steps = simulate(task,m);
      if ('steps' in seen) return {steps};
      if ('output' in seen) return {output:steps.at(-1)};
      return {met:steps.at(-1)===task.y};
    });
    const keep = models.filter(m=>same(expected[m],seen));
    return {expected,keep,contradicted:models.filter(m=>!keep.includes(m))};
  }
  function choose(models,pool,alphabet,policy) {
    const options = map(alphabet,path=>{
      const outputs = map(models,m=>simulate({...pool,path},m).at(-1));
      const ys = Object.values(outputs);
      const pairs = ys.reduce((s,y,i)=>s+ys.slice(i+1).filter(other=>other!==y).length,0);
      return {outputs,pairs};
    });
    const max = Math.max(...alphabet.map(c=>options[c].pairs));
    const pick = policy==='max' ? (max ? alphabet.find(c=>options[c].pairs===max) : null)
      : policy==='stop' ? null : policy;
    return {policy,pool,options,pick,unused:alphabet.filter(c=>c!==pick)};
  }
  function predict(models,tests,alphabet) {
    return tests.map(({n,x,tools,goals})=>{
      const routes = goals.length ? paths(alphabet) : tools;
      const expected = map(routes,path=>map(models,m=>simulate({n,x,path},m).slice(1)));
      const single = map(tools,c=>{
        const values = new Set(Object.values(expected[c]).map(r=>r[0]));
        return values.size===1 ? [...values][0] : null;
      });
      const draws = map(goals,y=>{
        const common = routes.filter(path=>models.length && Object.values(expected[path]).every(s=>s.at(-1)===y));
        const [pick=null,...unused] = common;
        return {pick,unused};
      });
      return {expected,single,draws};
    });
  }
  return {simulate,opening,filter,choose,predict};
}
