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
from itertools import product
from pathlib import Path

os.environ.pop('LC_CTYPE', None)
keys = set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split())
if set(os.environ) != keys or set(os.environ.values()) != {os.getcwd()} or os.listdir('.'):
    raise RuntimeError('expected six environment variables pointing to an empty cwd')

ends = (0x8e4895, 0x5b4ab4)
worlds = ('linear', 'curve', 'hidden')


def channels(color):
    return color.to_bytes(3, 'big')


def distance(a, b):
    return sum(abs(i - j) for i, j in zip(channels(a), channels(b)))


def mix(pair, n, denominator):
    # Round the nonnegative weighted channel, not the signed change.
    a, b = map(channels, pair)
    rgb = bytes((i * (denominator - n) + j * n + denominator // 2) // denominator
                for i, j in zip(a, b))
    return int.from_bytes(rgb, 'big')


def outcome(world, d, point, z):
    if world == 'hidden':
        return ends[z]
    h = point[d]
    return mix(ends, h * h, 64) if world == 'curve' else mix(ends, h, 8)


def lines(pair, point):
    return tuple(mix(pair, h, 8) for h in point)


def frozen(history):
    pair = tuple(color for _, color in history[:2])
    loss = [sum(distance(lines(pair, point)[axis], color) for point, color in history)
            for axis in range(2)]
    winners = [axis for axis, error in enumerate(loss) if error == min(loss)]

    def predict(point):
        colors = lines(pair, point)
        best = {colors[axis] for axis in winners}
        return {'x': {colors[0]}, 'both': set(colors), 'best': best,
                'best+ends': best.union(pair)}

    return predict


def score(world, d, history):
    predict = frozen(history)
    seen = {point for point, _ in history}
    totals = {}
    for point in product(range(1, 8), repeat=2):
        if point in seen:
            raise ValueError(('probe was observed', world, d, point))
        predictions = predict(point)
        for z in range(2 if world == 'hidden' else 1):
            target = outcome(world, d, point, z)
            for method, colors in predictions.items():
                counts = totals.setdefault(method, [0, 0, 0, 0])
                counts[0] += 1
                counts[1] += target in colors
                counts[2] += len(colors)
                counts[3] += min(distance(c, target) for c in colors)
    return totals


def replay(row, world, d):
    if (type(row) is not list or len(row) != 4 or row[:2] != [world, d]
            or type(row[1]) is not int or type(row[2]) is not list or len(row[2]) != 4):
        raise ValueError(('invalid row or order', world, d))
    history, ids = [], set()
    points = [(0, 0), (8, 8)]
    for t, entry in enumerate(row[2]):
        if t == 2:
            pair = tuple(color for _, color in history)
            # product is lexicographic and max retains the first tied point.
            probe = max(product(range(9), repeat=2), key=lambda p: distance(*lines(pair, p)))
            points.extend((probe, probe))
        point = points[t]
        output = outcome(world, d, point, t % 2)
        expected = history[2][1] if t == 3 else None
        different = output != expected if t == 3 else None
        wanted = [*point, output, expected, different]
        if (type(entry) is not list or len(entry) != 6 or type(entry[0]) is not str
                or not entry[0] or entry[0] in ids or entry[1:] != wanted
                or any(type(a) is not type(b) for a, b in zip(entry[1:], wanted))):
            raise ValueError((world, d, t, 'expected unique id then', wanted, 'got', entry))
        ids.add(entry[0])
        history.append((point, entry[3]))
    state = 'conflict' if history[2][1] != history[3][1] else 'known'
    if row[3] != state:
        raise ValueError((world, d, 'expected state', state, 'got', row[3]))
    return score(world, d, history)


source = Path(__file__).with_name('results.json')
if source.is_symlink() or not source.is_file():
    raise ValueError('expected local regular results file')
rows = json.loads(source.read_bytes())
if type(rows) is not list or len(rows) != 6:
    raise ValueError('expected six rows')
reports = {(world, d): replay(row, world, d)
           for row, (world, d) in zip(rows, product(worlds, range(2)), strict=True)}
if hits or os.listdir('.'):
    raise RuntimeError('guard or cwd check failed')

print('verified rows', len(rows), 'steps', len(rows) * 4, 'guard hits', hits)
print('world d method covered/total mean_distinct_colors nearest_RGB_L1_sum')
for (world, d), report in reports.items():
    for method, (n, covered, size, error) in report.items():
        print(world, d, method, f'{covered}/{n}', f'{size / n:.6f}', error)
print('Set coverage is not selection. Nearest error uses the target only for scoring.')
print('Curve: endpoint agreement does not establish linear interpolation between endpoints.')
print('Hidden: both z values share one prediction set; d is a duplicate condition.')
