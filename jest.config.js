module.exports = {
  preset: 'react-native',
  setupFiles: ['./jest.setup.js'],
  // react-native-tvos ships its own (untranspiled) virtualized-lists package
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-tvos|react-native-video|react-native-safe-area-context)/)',
  ],
};
