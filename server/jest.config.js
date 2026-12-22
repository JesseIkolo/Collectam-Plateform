module.exports = {
    testEnvironment: 'node',
    testMatch: ['**/tests/**/*.test.js'],
    setupFiles: ['<rootDir>/tests/setupEnv.js'],
    // Le premier lancement télécharge le binaire MongoDB en mémoire.
    testTimeout: 120000,
};
