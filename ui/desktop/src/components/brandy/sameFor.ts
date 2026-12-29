/** Works something out once for all screens that ask with the same values, like one shared useMemo. */
export function sameFor<Values extends unknown[], Result>(work: (...values: Values) => Result) {
  let last: { values: Values; result: Result } | null = null;
  return (...values: Values): Result => {
    if (!last || values.some((value, i) => !Object.is(value, last!.values[i]))) {
      last = { values, result: work(...values) };
    }
    return last.result;
  };
}
