'use strict';
// Match inputs to ingredient predicates one-to-one. Keep upstream's ordering:
// claim singleton predicates as they are discovered, then try unused inputs in
// order for each remaining predicate.
function findRecipeMatches(inputs, predicates, apply) {
  const size = inputs.length;
  if (size !== predicates.length) return null;
  const result = new Int32Array(size).fill(-1);
  const options = [];
  const used = new Uint8Array(size);
  const assigned = new Uint8Array(size);
  function claim(first) {
    const pending = [first];
    for (let index = 0; index < pending.length; index++) {
      const test = pending[index];
      if (assigned[test]) continue;
      const choices = options[test].filter(input => !used[input]);
      if (!choices.length) return false;
      const input = choices[0];
      used[input] = assigned[test] = 1;
      result[input] = test;
      for (let i = 0; i < options.length; i++) {
        if (assigned[i] || !options[i].includes(input)) continue;
        const remaining = options[i].filter(other => !used[other]).length;
        if (!remaining) return false;
        if (remaining === 1) pending.push(i);
      }
    }
    return true;
  }
  for (let i = 0; i < size; i++) {
    const choices = [];
    for (let j = 0; j < size; j++) if (!used[j] && apply(predicates[i], inputs[j])) choices.push(j);
    options.push(choices);
    if (!choices.length || choices.length === 1 && !claim(i)) return null;
  }
  // Use a bipartite feasibility check for the remaining graph. This preserves
  // ordered tie-breaking without exponential backtracking on modded recipes.
  function possible(start) {
    const owner = new Int32Array(size).fill(-1);
    function augment(test, visited) {
      for (const input of options[test]) {
        if (used[input] || visited[input]) continue;
        visited[input] = 1;
        if (owner[input] < 0 || augment(owner[input], visited)) { owner[input] = test; return true; }
      }
      return false;
    }
    for (let i = start; i < size; i++) if (!assigned[i] && !augment(i, new Uint8Array(size))) return false;
    return true;
  }
  for (let test = 0; test < size; test++) {
    if (assigned[test]) continue;
    let found = false;
    for (const input of options[test]) {
      if (used[input]) continue;
      used[input] = 1;
      if (possible(test + 1)) { result[input] = test; found = true; break; }
      used[input] = 0;
    }
    if (!found) return null;
  }
  return Array.from(result);
}
module.exports = { findRecipeMatches };
