export default { test: { include: ['access.test.mjs'], fileParallelism: false, sequence: { concurrent: false }, retry: 0, testTimeout: 30_000 } };
