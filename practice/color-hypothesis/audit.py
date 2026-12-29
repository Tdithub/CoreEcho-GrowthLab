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
from fractions import Fraction as F
from itertools import product
from pathlib import Path

os.environ.pop('LC_CTYPE', None)
keys = set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split())
if set(os.environ) != keys or set(os.environ.values()) != {os.getcwd()} or os.listdir('.'):
    raise RuntimeError('expected six environment variables pointing to an empty cwd')

A, B = 0x8e4895, 0x5b4ab4
grid = range(17)
odd = range(1, 16, 2)
worlds = ('linear', 'square', 'cube', 'bend', 'step', 'alias', 'hidden')


def rgb(color):
    return color.to_bytes(3, 'big')


def mix(t, left=A, right=B):
    channels = (a + (b - a) * t for a, b in zip(rgb(left), rgb(right)))
    return int.from_bytes(bytes(int(c + F(1, 2)) for c in channels), 'big')


def observe(world, k, z=0):
    t = F(k, 16)
    weight = {'linear': t, 'square': t**2, 'cube': t**3,
              'bend': (t + t**2) / 2, 'step': int(k >= 8),
              'alias': t if k % 2 == 0 else t**2, 'hidden': z}
    return mix(weight[world])


def library(rounds):
    ts = tuple(F(k, 16) for k in grid)
    # Keep exact weights for descendants; deduplicate on quantized RGB only.
    pool = {tuple(map(mix, ts)): ('t', ts)}
    for _ in range(rounds):
        previous = tuple(pool.values())
        for (a, u), (b, v) in product(previous, repeat=2):
            for op in ('*', '~'):
                weights = tuple(x * y if op == '*' else (x + y) / 2
                                for x, y in zip(u, v))
                pool.setdefault(tuple(map(mix, weights)), (f'({a}{op}{b})', weights))
    return {name: colors for colors, (name, _) in pool.items()}


def loss(colors, samples):
    return sum(abs(a - b) for k, y in samples for a, b in zip(rgb(colors[k]), rgb(y)))


def rank(pool, samples):
    errors = {name: loss(colors, samples) for name, colors in pool.items()}
    best = min(errors.values())
    return [name for name, error in errors.items() if error == best]


def replay(world):
    samples = [[k, observe(world, k, z)] for k, z in ((0, 0), (16, 1), (8, 0), (8, 1))]
    pool = library(0)
    if len(set(map(tuple, samples))) != len(dict(samples)):
        return samples, pool, [], []
    if not loss(pool['t'], samples):
        return samples, pool, ['t'], ['t']
    pool = library(2)
    initial = ties = rank(pool, samples)
    for _ in range(2):
        seen = dict(samples)
        diversity = {k: len({pool[name][k] for name in ties})
                     for k in range(0, 17, 2) if k not in seen}
        k = max(diversity, key=diversity.get)
        if diversity[k] <= 1:
            break
        samples.append([k, observe(world, k)])
        ties = rank(pool, samples)
    return samples, pool, initial, ties


def report(world, samples, pool, initial, ties):
    result = dict(world=world, extra_k=[k for k, _ in samples[4:]], library=len(pool),
                  initial=initial, final=ties, candidates=len(ties))
    if not ties:
        return dict(result, status='conflict: abstain')
    mid = dict(samples)[8]
    piecewise = tuple(mix(F(k, 8), A, mid) if k <= 8 else mix(F(k - 8, 8), mid, B)
                      for k in grid)
    frozen = [(k, observe(world, k)) for k in odd]

    def score(colors, seen):
        return dict(seen_L1=loss(colors, seen), odd_L1=loss(colors, frozen),
                    odd_exact=sum(colors[k] == y for k, y in frozen))

    distances = [min(loss(pool[name], [(k, y)]) for name in ties) for k, y in frozen]
    return dict(result, linear=score(pool['t'], samples), midpoint=score(piecewise, samples),
                initial_first=score(pool[initial[0]], samples[:4]),
                final_first=score(pool[ties[0]], samples),
                odd_covered=distances.count(0), odd_pointwise_min_L1=sum(distances),
                odd_single_model_covers_all=any(not loss(pool[name], frozen) for name in ties))


source = Path(__file__).with_name('results.json')
if source.is_symlink() or not source.is_file():
    raise ValueError('expected local regular results file')
rows = json.loads(source.read_bytes())
if type(rows) is not list or len(rows) != len(worlds):
    raise ValueError('expected seven ordered worlds')
verified = []
for world, row in zip(worlds, rows, strict=True):
    samples, pool, initial, ties = replay(world)
    expected = [world, samples, len(pool), ties]
    # JSON distinguishes true, 1 and 1.0, unlike Python list equality.
    if json.dumps(row) != json.dumps(expected):
        raise ValueError((world, 'expected', expected, 'actual', row))
    verified.append((world, samples, pool, initial, ties))
reports = [report(*run) for run in verified]
if hits or os.listdir('.'):
    raise RuntimeError('guard or cwd check failed')
print('verified rows', len(rows), 'guard hits', hits)
print('Frozen odd k: 8 per scored world. Coverage and pointwise minimum may switch models.')
for result in reports:
    print(json.dumps(result, separators=(',', ':')))
