// Lines represent (a*x+b)/d. No tool, world, scoring code or core handle here.
export function freeze(x){
  if(x && typeof x==='object' && !Object.isFrozen(x)){
    Object.values(x).forEach(freeze); Object.freeze(x);
  }
  return x;
}
export const keyed=(keys,f)=>Object.fromEntries([...keys].map(k=>[k,f(k)]));
export const meter=()=>({fits:0,fitChecks:0,functionChecks:0,probeChecks:0});
export function apply(line,x,round=false){
  if(!line)return null;
  const [a,b,d]=line, y=(a*x+b)/d;
  return round?Math.round(y):Number.isSafeInteger(y)?y:null;
}
function through(l,r,m){
  m.fits++;
  const d=r.x-l.x, a=r.y-l.y;
  if(d<=0)throw Error('distinct ascending inputs required');
  return [a,l.y*d-a*l.x,d];
}
export function tail(points,m){
  const [l,r]=points.slice(-2);
  return {line:through(l,r,m),above:r.x,points:[l,r]};
}
export function pooled(points,m){
  const line=through(points[0],points[1],m);
  const misses=points.filter(p=>{m.fitChecks++;return apply(line,p.x)!==p.y;});
  return {line:misses.length?null:line,trial:line,misses,points};
}
export function relearn(six,probe,m,mode){
  if(mode==='copy')return {line:[0,probe.y,1],points:[probe]};
  const points=[...six,probe];
  if(mode==='tail')return tail(points,m);
  if(mode!=='origin')throw Error(mode);
  m.fits++;
  return {points,above:probe.x,line:[points.reduce((s,p)=>s+p.x*p.y,0),0,points.reduce((s,p)=>s+p.x*p.x,0)],round:true};
}
const eligible=(rule,x)=>rule.above===undefined || x>rule.above;
export function expect(pair,x){
  return freeze({x,forecasts:keyed('OX',k=>({applicable:eligible(pair[k],x),value:apply(pair[k].line,x)}))});
}
export function choose(pair,prior,reading,m){
  const [a,b,d]=pair.O.line,[u,v,w]=pair.X.line;
  m.functionChecks++;
  if(a*w===u*d && b*w===v*d)return {use:'O',why:'same'};
  const both=['O','X'];
  if(!both.every(k=>prior.forecasts[k].applicable))return {use:null,why:'outside joint domain'};
  const matches=both.filter(k=>{m.probeChecks++;return prior.forecasts[k].value===reading;});
  return matches.length===1?{use:matches[0],why:'unique match'}:{use:null,why:'not unique'};
}
export function predict(A,B,path,x){
  const steps=[x],via=[];
  for(const tool of path){
    const input=steps.at(-1);
    const rule=tool==='A'?A:B.guard && input<=B.max?B.guard:B;
    via.push(rule.id);
    const y=eligible(rule,input)?apply(rule.line,input,rule.round):null;
    steps.push(y);
    if(y===null)break;
  }
  return freeze({steps,via});
}
