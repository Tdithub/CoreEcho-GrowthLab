// Inputs are only anonymous codes, observed single-step rows and bitmaps.
export function enumerate(codes) {
  return [...codes, ...codes.flatMap(a => codes.map(b => a + b))];
}

export function predict(codes, history, inputs, depth, offset = 0) {
  const tables = new Map(codes.map((code, i) => {
    const source = codes[(i + offset) % codes.length];
    const rows = history.filter(r => r.path.length === 1 && r.path[0] === source);
    return [code, new Map(rows.map(r => [r.input, {id:r.id, output:r.output}]))];
  }));
  const paths = enumerate(codes).filter(path => path.length <= depth);
  function simulate(input, path) {
    const refs = [], steps = [input];
    for (const code of path) {
      const ids = [];
      let union = 0;
      for (let bit = 1; bit <= 256; bit *= 2) {
        if (!(steps.at(-1) & bit)) continue;
        const row = tables.get(code).get(bit);
        if (!row) return null;
        union |= row.output;
        ids.push(row.id);
      }
      refs.push(ids);
      steps.push(union);
    }
    return {path, steps, refs};
  }
  return Object.fromEntries(inputs.map(input => [input, paths.map(path => simulate(input, path))]));
}

export function choose(candidates, target) {
  return candidates.filter(p => p && p.steps.at(-1) === target).map(p => p.path);
}
