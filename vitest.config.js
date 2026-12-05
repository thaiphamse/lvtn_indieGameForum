module.exports = {
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.{js,ts}'],
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 15000,
    env: {
      DB_NAME: 'indiegameforum_test',
      NODE_ENV: 'test',
    },
  },
};
