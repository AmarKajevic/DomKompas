module.exports = {
  displayName: 'api',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }]
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/apps/api',
  // Spec fajlovi jedan za drugim: dele tabelu rate_limits i istu IP adresu (::1),
  // pa bi paralelno jedan drugom brisali/punili brojače prijava.
  maxWorkers: 1
};
