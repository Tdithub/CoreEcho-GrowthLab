import {tools,worlds} from '../cross-canvas/environment.mjs';

// Original stress uses the old tool unmodified. Other worlds use the old
// normal maps, then translate destination coordinates point by point.
export const environments=['three','narrow','twoRows'].flatMap(condition=>
  [-2,1].map(dx=>({condition,dx}))).concat({condition:'intersection',dx:-2});
export function toolsFor({condition,dx},n) {
  if(condition==='three'&&dx===-2) return tools(n,worlds.find(w=>w.name==='stress'));
  const normal=tools(n,{});
  return {...normal,a:x=>{
    const y=normal.a(x);
    const count=x.toString(2).split('1').length-1;
    const occupied=Array.from({length:n},(_,r)=>x & (((1<<n)-1)<<(n*r))).filter(Boolean).length;
    const trigger={three:count===3,narrow:n===3,twoRows:occupied===2,intersection:count===3&&occupied===2};
    if(count<2||!trigger[condition]) return y;
    let z=0;
    for(let i=0;i<n*n;i++) if(y&(1<<i)) z|=1<<(i-i%n+(i%n+n+dx)%n);
    return z;
  }};
}
