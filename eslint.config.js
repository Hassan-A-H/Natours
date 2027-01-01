const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['public/build/**', '.parcel-cache/**', '.cache/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: {
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^(req|res|next|val|_)$' },
      ],
    },
  },
  {
    files: ['public/js/*.js'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.browser, mapboxgl: 'readonly' },
    },
  },
];
