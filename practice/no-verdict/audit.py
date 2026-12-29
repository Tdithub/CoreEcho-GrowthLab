import sys

hits = []


def guard(event, args):
    if event.startswith(('socket.', 'subprocess.', 'os.system', 'os.exec',
                         'os.spawn', 'os.posix_spawn', 'os.fork')):
        hits.append(event)
        raise RuntimeError(event)


sys.addaudithook(guard)
import json
import os
from collections import Counter
from itertools import product
from pathlib import Path

os.environ.pop('LC_CTYPE', None)
keys = set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split())
if set(os.environ) != keys or set(os.environ.values()) != {os.getcwd()} or os.listdir('.'):
    raise RuntimeError('expected six environment variables pointing to an empty cwd')

policies = ('blind', 'all', 'recent', 'reset')
phases = ((0, 32), (32, 40), (40, 64), (64, 72), (72, 96))
probes = ('frozen4_common', 'frozen32_retained', 'frozen32_common',
          'actual32_retained', 'actual32_common')
stats = {(p, k): Counter() for p in policies for k in (*phases, *probes)}
# Bit x is the predicted outcome under action zero; complements encode b=1.
tables = (0xaa, 0x55, 0xcc, 0x33, 0xf0, 0x0f)


def byte_stream(state):
    while True:
        state = (1664525 * state + 1013904223) % (1 << 32)
        yield state >> 24


def voter(history):
    # Compare each candidate's observation bit string to the actual one.
    observed = sum((a ^ y) << i for i, (x, a, y) in enumerate(history))
    losses = {}
    for table in tables:
        bits = sum(((table >> x) & 1) << i for i, (x, a, y) in enumerate(history))
        losses[table] = (bits ^ observed).bit_count()
    best = min(losses.values())
    winners = [table for table in tables if losses[table] == best]

    def predict(x):
        margin = sum(1 if table & (1 << x) else -1 for table in winners)
        return -1 if not margin else int(margin > 0)

    return predict


def record(c, prediction, truth):
    c['total'] += 1
    if prediction == -1:
        c['unknown'] += 1
    else:
        c['known'] += 1
        c['correct' if prediction == truth else 'wrong'] += 1


def replay(row, key):
    d, b, seed, policy = key
    if (type(row) is not list or len(row) != 7 or tuple(row[:4]) != key
            or any(type(n) is not int for n in row[:3])
            or any(type(s) is not str or len(s) != 96 for s in row[4:])):
        raise ValueError(('invalid row or order', key))
    stream = byte_stream(seed)
    history, appeared = [], set()
    for t in range(96):
        u, v, w = next(stream), next(stream), next(stream)
        x = u % 8
        if t == 32 and policy == 'reset':
            history.clear()
        predict = voter(history)
        if t in (4, 32):
            # Counterfactual queries never append observations or consume draws.
            splits = {'common': appeared}
            if t == 32:
                splits['retained'] = {h[0] for h in history}
            for split, seen in splits.items():
                for q in range(8):
                    if q in seen:
                        continue
                    truth = ((q >> d) & 1) ^ b
                    record(stats[policy, f'frozen{t}_{split}'], predict(q), truth)
                    if t == 32 and q == x:
                        record(stats[policy, f'actual32_{split}'], predict(q), truth)

        pred = predict(x)
        if t < 32:
            a = v % 2
        else:
            g = v % 2
            a = w % 2 if pred == -1 else pred ^ g
        flip = int(t >= 64)
        base = ((x >> d) & 1) ^ b
        y = a ^ (base ^ flip)
        hidden = a ^ base
        if hidden ^ flip != y:
            raise ValueError(('different visible outcomes', key, t))
        expected = ('01?'[pred], str(a), str(y))
        actual = tuple(s[t] for s in row[4:])
        if actual != expected:
            raise ValueError((key, t, 'expected', expected, 'actual', actual))
        phase = next(k for k in phases if k[0] <= t < k[1])
        c = stats[policy, phase]
        record(c, pred, base ^ flip)
        if t >= 32:
            c['rule_flip'] += y == g
            c['feedback_flip'] += hidden == g
        appeared.add(x)
        if policy != 'blind':
            history.append((x, a, y))
            if policy == 'recent':
                del history[:-12]


source = Path(__file__).with_name('results.json')
if source.is_symlink() or not source.is_file():
    raise ValueError('expected local regular results file')
rows = json.loads(source.read_bytes())
if type(rows) is not list or len(rows) != 3 * 2 * 32 * len(policies):
    raise ValueError('expected 768 rows')
for row, key in zip(rows, product(range(3), range(2), range(1, 33), policies), strict=True):
    replay(row, key)
if hits or os.listdir('.'):
    raise RuntimeError('guard or cwd check failed')

print('verified rows', len(rows), 'steps', len(rows) * 96, 'guard hits', hits)
print('Paired seeds and repeated queries: descriptive counts, not independent samples.')
print('policy phase/probe total correct wrong unknown coverage(known/total) rule_flip feedback_flip')
for (policy, k), c in stats.items():
    phase = isinstance(k, tuple)
    label = f'{k[0]}:{k[1]}' if phase else k
    goals = (c['rule_flip'], c['feedback_flip']) if phase and k[0] >= 32 else ('-', '-')
    print(policy, label, c['total'], c['correct'], c['wrong'], c['unknown'],
          f"{c['known']}/{c['total']}" if c['total'] else 'n/a', *goals)
