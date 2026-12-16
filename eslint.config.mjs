// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import astro from 'eslint-plugin-astro';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['dist/', '.astro/', 'node_modules/', 'docs/', 'public/', 'src/content/', '.editorial/'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      // Leading underscore marks an argument kept for its position.
      // `const { omitted, ...rest } = value` drops a field on purpose.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true, caughtErrors: 'none' },
      ],
      'no-unused-vars': 'off',
      // Errors here are reported by message; adding `cause` everywhere is a behaviour change for no reader benefit.
      'preserve-caught-error': 'off',
    },
  },
  {
    // Code that runs in the browser: the desk editor and the site's inline scripts.
    files: [
      'scripts/desk-editor.js',
      'scripts/desk/client/**',
      'scripts/publishing/doc-citations.mjs',
      'src/**/*.astro',
      'src/**/*.ts',
    ],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Inline <script is:inline> blocks are shipped as written; the GA snippet must push `arguments` itself.
    files: ['src/**/*.astro', 'src/**/*.astro/*.js', 'src/**/*.astro/*.ts'],
    rules: { 'no-var': 'off', 'prefer-rest-params': 'off' },
  },
);
