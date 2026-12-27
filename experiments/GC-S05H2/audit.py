import json,sys
from pathlib import Path
from collections import Counter,defaultdict
r=json.loads(Path(sys.argv[1]).read_bytes()); rows=defaultdict(Counter); sub=defaultdict(Counter)
assert len(r['cases'])==384
for case in r['cases']:
    scene,truth,o=case['scene'],case['truth'],case['outcomes']
    assert len(o)==10
    for name,v in o.items():
        pick=v['pick']; check='/' in name
        score='abstain' if pick is None else 'falseAccept' if truth is None else 'correct' if pick==truth else 'wrong'
        assert v['outcome']==score
        rows[name,scene].update([score]);rows[name,scene].update(n=1,scored=v['scored'],calls=int(check))
        if check:
            field=v['field'];orig=case['proto'][field];channel=name.split('/')[1]
            assert v['scored']==2*o['wide']['scored']
            assert v['field']==o[name.split('/')[0]+'/reliable']['field']
            if channel=='reliable':assert v['value']==orig
            elif channel=='wrong':assert v['value']!=orig
            else:assert v['value'] is None and pick==o['wide']['pick']
    for method in ('directed','random'):
        for channel in ('reliable','wrong','unavailable'):
            src=method+'/'+channel
            ask=o['wide']['pick'] is None
            v=o[src] if ask else o['wide']
            c=sub[src];c['calls']+=int(ask);c['scored']+=v['scored'];c[v['outcome'] if truth is not None else 'absent_'+v['outcome']]+=1
            if not ask and truth is not None:
                c['lostCorrect']+=int(o['wide']['outcome']=='correct' and o[src]['outcome']!='correct')
                c['fixedWrong']+=int(o['wide']['outcome']=='wrong' and o[src]['outcome']=='correct')
for (m,s),counts in rows.items():
    for k in ['n','scored','calls','correct','wrong','abstain','falseAccept']:assert counts[k]==r['report'][m][s][k]
print(json.dumps(sub,indent=2))
