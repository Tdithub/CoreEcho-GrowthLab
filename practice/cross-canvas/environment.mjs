import assert from 'node:assert/strict';

// Destination coordinates, independent of the reader's bit-row rotation and tables.
function move(n,x,f) {
  let y=0;
  for(let i=0;i<n*n;i++) if(x & (1<<i)) {
    const [r,c]=f(Math.floor(i/n),i%n);
    y |= 1<<(((r+n)%n)*n+(c+n)%n);
  }
  return y;
}
const offset=(n,x,dr,dc)=>move(n,x,(r,c)=>[r+dr,c+dc]);
const bitmap=bits=>bits.reduce((a,i)=>a|(1<<i),0);
const codes=[...'abcd'];
export const worlds=[{name:'normal'},...['a','b'].flatMap(tool=>[-2,1].map(dx=>({name:tool+':'+dx,tool,dx}))),
  {name:'stress',tool:'a',dx:-2,threeOnly:true}];
export function tools(n,w) {
  const maps={a:(r,c)=>[r,c+1],b:(r,c)=>[r+1,c],c:(r,c)=>[c,n-1-r],d:(r,c)=>[r,n-1-c]};
  return Object.fromEntries(codes.map(c=>[c,x=>{
    const y=move(n,x,maps[c]);
    const count=x.toString(2).split('1').length-1;
    return c===w.tool && (w.threeOnly ? count===3 : count>1) ? offset(n,y,0,w.dx) : y;
  }]));
}
export const first={n:3,x:19,y:304};
export const pool={n:5,x:bitmap([0,1])};
export const tests=[
  ...[[0,6,12],[1,7,20],[4,10,23],[0,3,7,18]].map(bits=>{
    const x=bitmap(bits);
    const goals=[...new Set([[0,-1],[0,2],[1,0],[1,-2]].map(([r,c])=>offset(5,x,r,c)))].filter(y=>y!==x);
    return {group:'new'+bits.length,n:5,x,tools:['a','b'],goals};
  }),
  {group:'retry',n:first.n,x:first.x,tools:[],goals:[first.y]},
  ...[7,11,73].map(x=>({group:'other',n:3,x,tools:codes,goals:[]})),
  ...[3,5].flatMap(n=>Array.from({length:n*n},(_,i)=>({group:'pixel'+n,n,x:1<<i,tools:codes,goals:[]})))
];

// Fresh cores: the exhaustive reference and the submitted actions are distinct.
export function score(w,make,execute,arms,forecasts,union) {
  const truthCore=make(), truthCost={calls:0};
  const all=[...codes,...codes.flatMap(c=>codes.map(d=>c+d))];
  const truth=tests.map(({n,x,tools:single,goals,group},i)=>{
    const paths=goals.length ? all : single;
    const steps=Object.fromEntries(paths.map(p=>[p,execute(truthCore,tools(n,w),truthCost,`t${i}${p}`,n,x,p).steps]));
    for(const p of paths) {
      if (p.length===2) assert.equal(steps[p][1],steps[p[0]][1]);
      if(!w.tool || group.startsWith('pixel')) assert.deepEqual(steps[p].slice(1),union[i].expected[p].union);
    }
    const reachable=Object.fromEntries(goals.map(y=>[y,paths.filter(p=>steps[p].at(-1)===y)]));
    return {steps,reachable};
  });
  const physical={};
  for (const [i,t] of tests.entries()) for (const c of t.tools) {
    const row=physical[t.group]??={sameAsUnion:0,changed:0};
    row[truth[i].steps[c][1]===union[i].single[c]?'sameAsUnion':'changed']++;
  }
  const scores=arms.map(({forecast})=>{
    const model=forecasts[forecast], core=make(), cost={calls:0}, groups={}, submissions={};
    for(const [i,{n,x,group,tools:single,goals}] of tests.entries()) {
      const item=model[i], ref=truth[i], g=groups[group]??={};
      const judge=(kind,pick,ok)=>{
        const row=g[kind]??={right:0,wrong:0,defer:0,attempted:0,total:0};
        row.total++;
        if(pick===null) row.defer++;
        else {row.attempted++;row[ok?'right':'wrong']++;}
        return row;
      };
      for(const c of single) judge('single',item.single[c],item.single[c]===ref.steps[c][1]);
      for(const y of goals) {
        const p=item.draws[y].pick, possible=ref.reachable[y].length>0;
        let ok=false;
        if(p!==null) {
          const row=execute(core,tools(n,w),cost,`s${i}:${y}`,n,x,p,y);
          assert.deepEqual(row.steps,ref.steps[p]);
          assert.equal(row.met,ref.reachable[y].includes(p));
          submissions[`${i}:${y}`]={path:p,steps:row.steps,met:row.met};
          ok=row.met;
        }
        const r=judge('draw',p,ok);
        r.reachable=(r.reachable??0)+Number(possible);
        r.missed=(r.missed??0)+Number(possible && p===null);
        r.impossibleAttempts=(r.impossibleAttempts??0)+Number(!possible && p!==null);
      }
    }
    return {groups,submittedCalls:cost.calls,submissions};
  });
  return {truth,truthCalls:truthCost.calls,physical,scores};
}
