import sys

hits = []


def guard(event, args):
    if event.startswith(('socket.', 'subprocess.', 'os.system', 'os.exec',
                         'os.spawn', 'os.posix_spawn', 'os.fork')):
        hits.append(event)
        raise RuntimeError(event)


sys.addaudithook(guard)
import os
from collections import Counter
from itertools import product

os.environ.pop('LC_CTYPE', None)
keys = set('HOME USERPROFILE DSH_HOME TMP TEMP TMPDIR'.split())
if set(os.environ) != keys or set(os.environ.values()) != {os.getcwd()} or os.listdir('.'):
    raise RuntimeError('expected six environment variables pointing to an empty cwd')


def byte_stream(state):
    while True:
        state = (1664525 * state + 1013904223) % (1 << 32)
        yield state >> 24


def predict(counts, x, a):
    zero, one = counts[x, a, 0], counts[x, a, 1]
    return None if zero == one else int(one > zero)


def choose(counts, x, goal, fallback):
    matches = [a for a in (0, 1) if predict(counts, x, a) == goal]
    return matches[0] if len(matches) == 1 else fallback


def worlds(x, a, d, b, t):
    hidden = a ^ ((x >> d) & 1) ^ b
    visible = hidden ^ int(t >= 64)
    return visible, hidden


phases = ((0, 32), (32, 40), (40, 64), (64, 72), (72, 96))


def run(limit):
    scores = {phase: Counter() for phase in phases}
    probes = {t: Counter() for t in (4, 32)}
    coverage = {key: Counter() for key in ('ever', 'retained')}
    for d, b, seed in product(range(3), range(2), range(1, 33)):
        draws = byte_stream(seed)
        history = []
        for phase in phases:
            score = scores[phase]
            for t in range(*phase):
                u, v, w = next(draws), next(draws), next(draws)
                x = u % 8
                counts = Counter(history if limit is None else history[-limit:])
                if t in probes:
                    unseen = set(range(8)) - {q for q, _, _ in history}
                    for q, candidate in product(unseen, (0, 1)):
                        pred = predict(counts, q, candidate)
                        truth, _ = worlds(q, candidate, d, b, t)
                        label = 'unknown' if pred is None else ('correct' if pred == truth else 'wrong')
                        probes[t][label] += 1

                goal = None if t < 32 else v % 2
                a = v % 2 if goal is None else choose(counts, x, goal, w % 2)
                visible, hidden = worlds(x, a, d, b, t)
                score['total'] += 1
                if goal is not None:
                    score['rule_flip'] += visible == goal
                    score['feedback_flip'] += hidden == goal
                if 32 <= t < 40:
                    for key, rows in (('ever', history), ('retained', counts)):
                        seen = any((x, a, y) in rows for y in (0, 1))
                        coverage[key]['seen' if seen else 'unseen'] += 1
                history.append((x, a, visible))

    name = 'all' if limit is None else f'recent{limit}'
    print(name, 'phase trials rule_flip_hits feedback_flip_hits')
    for (start, stop), c in scores.items():
        assert c['total'] == 192 * (stop - start)
        if start >= 32:
            assert c['rule_flip'] == (c['feedback_flip'] if start < 64 else c['total'] - c['feedback_flip'])
        print(f'{start}:{stop}', c['total'], c.get('rule_flip', '-'), c.get('feedback_flip', '-'))
    print('32:40 chosen_pair_before_update seen unseen')
    for key, c in coverage.items():
        assert c.total() == 192 * 8
        print(key, c['seen'], c['unseen'])
    print('frozen_never_seen_x_both_actions total correct wrong unknown')
    for t, c in probes.items():
        assert c.total() == c['unknown']
        print(t, c.total(), c['correct'], c['wrong'], c['unknown'])


test = Counter({(0, 0, 1): 2, (0, 0, 0): 1})
assert predict(test, 0, 1) is None and choose(test, 0, 1, 1) == 0
assert choose(test, 0, 0, 0) == 0 and choose(test, 1, 1, 1) == 1
test[0, 1, 1] += 1
assert choose(test, 0, 1, 1) == 1
test[0, 0, 0] += 1
assert predict(test, 0, 0) is None and choose(test, 0, 1, 0) == 1
print('192 paired settings per policy; descriptive counts. Zero-based half-open phases; no goal before 32.')
for window in (None, 12):
    run(window)
if hits or os.listdir('.'):
    raise RuntimeError('guard or cwd check failed')
print('guard hits', hits, 'empty cwd', True)
