// Only observed examples enter this module. A and B have separate directions.
function fits(rows){
  const found=new Map();
  if(!rows.length)return found;
  for(let i=0;i<8;i++)for(let j=i+1;j<8;j++){
    const directions=new Set(rows.map(([x,y])=>y^((x>>i)&1)^((x>>j)&1)));
    if(directions.size===1)found.set(2**i+2**j,[...directions][0]);
  }
  return found;
}
export function fit(a,b,allow){
  const A=fits(a),B=fits(b),common=[...A.keys()].filter(k=>B.has(k));
  const join=allow&&common.length>0;
  const key=join?common[0]:A.keys().next().value;
  const other=join?key:B.keys().next().value;
  return {a:[key,A.get(key)],b:B.size?[other,B.get(other)]:null,join,overlap:common.length};
}
export function predict([mask,bias],x){
  let y=bias;
  for(let i=0;i<8;i++)if(mask&(1<<i))y^=(x>>i)&1;
  return y;
}
export function calibrate(mask,example){
  if(!example)return null;
  const [x,y]=example;return [mask,y^predict([mask,0],x)];
}
