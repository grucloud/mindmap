/**
 * Throw an error from an expression. Invalid input has to throw synchronously:
 * render()(source) returns a string, not a promise that could be rejected.
 */
// eslint-disable-next-line riocuru/no-block-arrow -- a throw needs a block
export const raise = (error) => {
  // eslint-disable-next-line riocuru/no-imperative-control-flow -- the only throw of the package
  throw error;
};
