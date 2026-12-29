/**
 * Throw an error from an expression. Invalid input has to throw synchronously:
 * render()(source) returns a string, not a promise that could be rejected.
 */
export const raise = (error) => {
  throw error;
};
