// One database, so cases must run one at a time and are never retried.
export default {
  test: {
    include: ['parity.test.mjs'],
    fileParallelism: false,
    sequence: { concurrent: false },
    retry: 0,
  },
};
