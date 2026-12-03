import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'dist-ssr']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    plugins: { react },
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: { ecmaVersion: 'latest', ecmaFeatures: { jsx: true }, sourceType: 'module' },
    },
    rules: {
      // Plain no-undef misses a JSX component that's used but never imported, so the build
      // passes and the browser throws. These two rules make the linter catch it.
      'react/jsx-no-undef': 'error',
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'off',
      // jsx-uses-vars marks a component used once JSX renders it; the capitalized patterns
      // go further and exempt anything named like a component, even if nothing renders it.
      'no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^[A-Z_]',
          argsIgnorePattern: '^[A-Z_]|^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      // Each context file exports its provider next to its context object, which hooks/ reads.
      // Listing the contexts keeps the fast refresh warning for exports that are really mistakes.
      'react-refresh/only-export-components': [
        'error',
        {
          allowConstantExport: true,
          allowExportNames: ['AuthContext', 'JournalContext', 'SignalsContext', 'ThemeContext'],
        },
      ],
    },
  },
  {
    files: ['*.config.js', 'api/**/*.js', 'lib/**/*.js', 'scripts/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/__tests__/**/*.js'],
    languageOptions: { globals: globals.node },
  },
])
