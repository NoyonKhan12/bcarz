import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['.next/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { 'react-hooks': reactHooks },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Only the stable rules-of-hooks/exhaustive-deps checks; the plugin's "recommended" preset
      // also pulls in experimental React Compiler rules that would need a separate cleanup pass.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['next.config.mjs', 'eslint.config.js'],
    languageOptions: { globals: { process: 'readonly' } },
  },
);
