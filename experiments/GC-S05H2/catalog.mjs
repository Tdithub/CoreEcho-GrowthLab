import A from 'node:assert/strict';
function rng(z){return n=>{z=(Math.imul(1664525,z)+1013904223)>>>0;return Math.floor(z*n/2**32);};}
const scenes=['normal','wrongContext','similar','absent','misleading'];
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
export function generate(n){
  const draw=rng(713+n),skills=[],outside=[];
  // Each family supplies ten library members and a withheld eleventh variant.
  for(let j=0;j<n/10;j++){
    const op=draw(16),item=draw(32),ctx=draw(8);
    const codes=new Set();while(codes.size<11)codes.add(draw(64));
    for(const code of codes){
      const s={op,item,format:code>>3,tag:code%8,ctx:draw(4)?ctx:draw(8)};
      if(skills.length===j*10+10)outside.push(s);else skills.push(s);
    }
  }
  // Random catalog order: IDs only break ties and link records.
  for(let i=n-1;i>0;i--){const j=draw(i+1);[skills[i],skills[j]]=[skills[j],skills[i]];}
  skills.forEach((s,id)=>{s.id=id;Object.freeze(s);});
  const signature=s=>[s.op,s.item,s.format,s.tag,s.ctx].join();
  const known=new Set(skills.map(signature)),missing=outside.filter(s=>!known.has(signature(s)));
  A(missing.length>0);
  const past=rng(91873),profiles=Array.from({length:16},(_,op)=>{
    const events=Array.from({length:11},()=>past(10)<6?op:past(16));
    const counts=Array(16).fill(0);for(const e of events)counts[e]++;
    return counts.indexOf(Math.max(...counts));
  });
  const tests=[];
  for(let i=0;i<64;i++){
    const target=skills[draw(n)],absent=missing[draw(missing.length)];
    const wrong=(target.ctx+1+draw(7))%8;
    let other=(target.op+1+draw(15))%16;
    while(profiles[other]===target.op)other=(other+1)%16;
    const rival=skills.find(s=>s.op===target.op&&s.item===target.item&&s.format===target.format&&s.tag!==target.tag)
      ??skills.find(s=>s.op===target.op&&s.item===target.item&&s.tag!==target.tag);
    const tag=rival.tag;
    for(const scene of scenes){
      const s=scene==='absent'?absent:target;
      const q=Object.freeze({op:s.op,item:s.item,format:s.format,tag:scene==='similar'?tag:s.tag,
        ctx:scene==='wrongContext'?wrong:s.ctx,prior:profiles[scene==='misleading'?other:s.op]});
      tests.push({scene,q,truth:s.id??null,prototype:s});
    }
  }
  return {skills,tests,profiles};
}
