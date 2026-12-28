// A repeated skill can make several edit positions equivalent. Keep the first
// construction as a reproducible description, not a diagnosis of the cause.
export function variants(parent,skills,maxDepth){
  const choices=new Map(),rank=new Map(skills.map((s,i)=>[s,i]));
  function add(kind,at,count,...items){
    const path=parent.slice();
    path.splice(at,count,...items);
    const token=JSON.stringify(path);
    if(!choices.has(token))choices.set(token,{path,edit:{kind,at}});
  }
  for(let at=0;at<=parent.length;at++){
    if(parent.length<maxDepth)for(const s of skills)add('insert',at,0,s);
    if(at===parent.length)break;
    if(parent.length>1)add('delete',at,1);
    for(const s of skills)if(s!==parent[at])add('replace',at,1,s);
  }
  return [...choices.values()].sort(({path:a},{path:b})=>{
    if(a.length!==b.length)return a.length-b.length;
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])return rank.get(a[i])-rank.get(b[i]);
    return 0;
  });
}
