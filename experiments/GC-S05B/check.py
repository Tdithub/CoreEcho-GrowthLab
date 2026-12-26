import json,itertools
from pathlib import Path
from statistics import mean
D=json.loads(Path(__file__).with_name('results.json').read_bytes())
def simulate(mode,seed,start,method,off=0):
 z=seed*7919
 def draw(n):
  nonlocal z
  z=(z*1664525+1013904223)%2**32;return z*n//2**32
 next_change=3+draw(8); seq=[];hist=[];loss=[];streak=0;selected=[0]*5;out=[];prev=start
 for t in range(120):
  noise=draw(10)==0;signal=t>0 and draw(6)==0;coin=draw(2)
  if mode=='random':truth=start^coin if t else start
  elif mode in ('fixed5','fixed12','noise'):truth=start^(((t+off)//(12 if mode=='fixed12' else 5))%2)
  elif mode=='change':truth=start^((t//5 if t<60 else 12+(t-60)//12)%2)
  elif mode=='variable':
   truth=prev^(t==next_change)
   if t==next_change:next_change+=3+draw(8)
  elif mode=='success':
   truth=prev^(streak==6)
   if streak==6:streak=0
  else:truth=prev^signal
  seen=signal and mode=='signal';last=hist[-1] if hist else 0
  runs=[len(list(g)) for _,g in itertools.groupby(hist)]
  votes=[int(sum(hist)>len(hist)/2),last,last^int(len(runs)>2 and runs[-1]==runs[-2]),last^int(seen),int(sum(hist[-3:])>1) if t>=3 else last]
  if method=='memorized5':act=(hist[0] if t else 0)^((t//5)%2)
  else:
   scores=[sum(v[j] for v in loss[-24:])+int(method=='experienced' and j!=2) for j in range(5)]
   j={'stay':1,'rhythm':2}.get(method,scores.index(min(scores)));selected[j]+=1;act=votes[j]
  wrong=int(act!=truth);streak=0 if wrong else streak+1
  target=truth^(mode=='noise' and noise);hist.append(target);loss.append([int(x!=target) for x in votes]);out.append(wrong);seq.append(truth);prev=truth
 flips=[i for i in range(1,120) if seq[i]!=seq[i-1]];miss=sum(out[i] for i in flips)
 return dict(errors=sum(out),first24=sum(out[:24]),last60=sum(out[60:]),flips=len(flips),missedFlip=miss,wrongOtherwise=sum(out)-miss,selected=selected),list(map(sum,zip(*loss)))
for period in (5,7):
 losses=[]
 for start in (0,1):
  hist=[];l=[0]*5
  for t in range(120):
   y=start^((t//period)%2);last=hist[-1] if t else 0;v=[int(sum(hist)>t/2),last,last^int(t>=3*period and t%period==0),last,int(sum(hist[-3:])>1) if t>=3 else last];l=[k+int(g!=y) for k,g in zip(l,v)];hist.append(y)
  losses.append(l)
 assert list(map(sum,zip(*losses)))==D['practice'+str(period)]['loss']
for mode,methods in D['results'].items():
 for m,ref in methods.items():
  rows=[simulate(mode,seed,start,m)[0] for seed in range(1,33) for start in (0,1)]
  for k,v in ref.items():assert (list(map(sum,zip(*(row[k] for row in rows)))) if k=='selected' else sum(row[k] for row in rows))==v,(mode,m,k)
for row in D['phase']:
 p,o,b=row['period'],row['offset'],row['initial'];fixed=[simulate('fixed'+str(p),1,b,m,o)[0]['errors'] for m in ('cold','experienced','stay')]
 assert row['errors']==fixed+[b+sum((i+o)//p!=i//p for i in range(1,120)),b]
for p in (5,12):print(p,[mean(a) for a in zip(*(v['errors'] for v in D['phase'] if v['period']==p))])
print('verified practice, 40 policies and 34 phase rows')
