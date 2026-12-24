import { callProp } from 'riocuru';

/** Regular expressions as stages: whether the text matches, and the match or null. */
export const matches = (pattern) => (text) => pattern.test(text);
export const execute = (pattern) => (text) => pattern.exec(text);

export const trim = callProp('trim');
export const toLowerCase = callProp('toLowerCase');
