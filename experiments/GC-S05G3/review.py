import json,collections,sys
from pathlib import Path
D=json.loads(Path(sys.argv[1]).read_bytes());c=collections.defaultdict(collections.Counter)
for r in D['runs']:
 if r['group'] not in ('shared','unrelated','conflict'):continue
 z=r['seed']*7919
 def draw(n):
  global z
  z=(1664525*z+1013904223)%2**32;return z*n//2**32
 xs=list(range(256))
 for i in range(255,0,-1):j=draw(i+1);xs[i],xs[j]=xs[j],xs[i]
 keys=[2**i+2**j for i in range(8) for j in range(i+1,8)]
 a=keys[draw(28)];draw(15);draw(12);direction=draw(2);truth=[a,direction];pre=r['pre'];model=r['pool']['m']['a'];join=r['pool']['m']['join']
 def err(m,x):return ((x&(a^m[0])).bit_count()+m[1]+direction)%2
 assert sum(err(model,x) for x in xs[9:41])==r['pool']['after']['A'][1]
 for k in (2,4,8):
  s=c[r['group'],k];cur=model;rev=False
  for x in xs[8:8+k]:
   s['verify']+=err(pre,x);s['temp']+=err(cur,x)
   if join and not rev and err(cur,x):rev=True;cur=pre
  direct=next([key,b] for key in keys for b in [0,1] if not any(err([key,b],x) for x in xs[:4]+xs[8:8+k]))
  loss=lambda m:sum(err(m,x) for x in xs[32:64]);s.update(revoke=int(rev),end=32-loss(cur),direct=32-loss(direct),harm=int(loss(cur)>loss(pre)),wrongAfter=int(join and not rev and cur!=truth),old=32-loss(pre),share=32-loss(model),kept=int(join and not rev),same=int(join and model==pre and rev))
print(json.dumps({f'{g}/{k}':v for (g,k),v in c.items()},indent=2))
