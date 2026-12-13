module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    // lucide-react-native's package.json "react-native" export condition points
    // straight at its .mjs build; Jest's RN resolver honors that condition and
    // Node refuses to require() a .mjs file outright. Force the CJS build.
    '^lucide-react-native$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js',
  },
  testPathIgnorePatterns: ['/node_modules/', '/.expo/'],
  // jest-expo's own default (see node_modules/jest-expo/jest-preset.js), with
  // lucide-react-native appended — it ships ESM and isn't covered by default.
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|lucide-react-native))',
  ],
};
