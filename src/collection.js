import { all, assign, callProp, find, get, isEmpty, pipe, reduce, switchCase, tap } from 'riocuru';

const stateOf = get('state');

/**
 * Walk a list while carrying a state. `step({ state, item, index })` returns
 * `{ state, items }`: the next state and the items to collect, if any.
 * The result is `{ state, items }`: the last state and every collected item.
 */
export const scan = ({ initial, step }) => reduce(
  ({ state, items: collected }, item, index) => pipe(
    { state, item, index },
    step,
    tap(({ items = [] }) => collected.push(...items)),
    all({ state: stateOf, items: collected }),
  ),
  () => ({ state: initial, items: [] }),
);

/**
 * Merge neighbours: `merge({ previous, item })` replaces two consecutive items
 * for which `same({ previous, item })` is true.
 */
export const mergeAdjacent = ({ same, merge }) => pipe(
  scan({
    initial: [],
    step: pipe(
      all({ state: get('state'), previous: get('state.0'), item: get('item') }),
      switchCase(
        pipe(get('state'), isEmpty), ({ item }) => ({ state: [item] }),
        same, (pair) => ({ state: [merge(pair)] }),
        ({ state, item }) => ({ state: [item], items: state }),
      ),
    ),
  }),
  ({ state, items }) => [...items, ...state],
);

/** Index of the last item that passes the test, or -1. */
export const findLastIndex = (test) => callProp('findLastIndex', test);

/** The first rule whose `pattern` matches the text, with its `match`. */
export const findRule = (rules) => (text) => pipe(
  rules,
  find(({ pattern }) => pattern.test(text)),
  assign({ match: ({ pattern }) => pattern.exec(text) }),
);
