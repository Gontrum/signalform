import pluginVue from 'eslint-plugin-vue'
import pluginVueA11y from 'eslint-plugin-vuejs-accessibility'
import vueTsEslintConfig from '@vue/eslint-config-typescript'
import eslintConfigPrettier from 'eslint-config-prettier'
import functionalPlugin from 'eslint-plugin-functional'
import pluginBoundaries from 'eslint-plugin-boundaries'

const workspaceRootConfig = (await import('../../eslint.config.js')).default.map((config) => {
  if (!config.plugins) {
    return config
  }

  const {
    ['@typescript-eslint']: _tsPlugin,
    boundaries: _boundariesPlugin,
    functional: _functionalPlugin,
    ...remainingPlugins
  } = config.plugins

  return {
    ...config,
    plugins: remainingPlugins,
  }
})

export default [
  // Inherit workspace root config
  ...workspaceRootConfig,

  // Vue 3 recommended config
  ...pluginVue.configs['flat/recommended'],

  // Vue accessibility rules (a11y)
  ...pluginVueA11y.configs['flat/recommended'],

  // Vue TypeScript config
  ...vueTsEslintConfig(),

  // Frontend-specific overrides
  {
    files: ['**/*.vue', '**/*.ts', '**/*.tsx'],
    plugins: {
      boundaries: pluginBoundaries,
      functional: functionalPlugin,
    },
    languageOptions: {
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        // Auto-discovers the right tsconfig per file via TS's project service
        // (tsconfig.app.json / tsconfig.vitest.json), instead of a fixed list.
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.vue'],
      },
    },
    rules: {
      // Vue-specific overrides
      'vue/multi-word-component-names': 'off',
      'vue/require-default-prop': 'warn',
      // Relax rules for test files
      '@typescript-eslint/no-explicit-any': ['error', { ignoreRestArgs: true }],
      // Plugin default requires a label to BOTH wrap its control AND have a
      // matching for/id — but either one alone is a valid WCAG association.
      // `some` still flags labels with neither (the real bug), just stops
      // flagging correctly for/id-paired labels that aren't also nested.
      'vuejs-accessibility/label-has-for': ['error', { required: { some: ['nesting', 'id'] } }],
    },
  },

  // Functional/immutable-data: Vue refs require .value mutation for reactivity.
  // This is the idiomatic Vue pattern — exempt **.value and **.current from the rule.
  {
    files: ['**/*.ts'],
    rules: {
      'functional/immutable-data': [
        'error',
        {
          ignoreAccessorPattern: [
            '**.value', // Vue ref mutations (reactivity system requirement)
            '**.current', // Timer/ref container pattern (clearTimeout coordination)
          ],
        },
      ],
    },
  },

  // Enforces the Functional Core / Imperative Shell separation. One generic
  // block covers every domain, so adding a domain needs no edit here.
  {
    name: 'domain-boundaries',
    files: ['src/domains/**/*.{vue,ts,tsx}'],
    settings: {
      // Without a TypeScript-aware resolver the plugin falls back to node
      // resolution, which cannot follow an extensionless import or the `@/`
      // alias. Every dependency then reads as "unknown" and no policy matches,
      // so the rules below pass on everything — silently.
      'import/resolver': {
        typescript: { alwaysTryTypes: true, project: import.meta.dirname },
      },
      'boundaries/elements': [
        { type: 'app', pattern: 'src/app' },
        { type: 'platform-api', pattern: 'src/platform/api' },
        { type: 'ui', pattern: 'src/ui' },
        { type: 'domain-core', pattern: 'src/domains/*/core' },
        { type: 'domain-shell', pattern: 'src/domains/*/shell' },
        { type: 'domain-ui', pattern: 'src/domains/*/ui' },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'allow',
          message: 'FCIS violation: {{from.type}} must not depend on {{to.type}}.',
          policies: [
            {
              // Core must not import Shell, UI, or platform APIs
              from: { element: { type: 'domain-core' } },
              disallow: {
                to: {
                  element: {
                    type: ['app', 'platform-api', 'ui', 'domain-shell', 'domain-ui'],
                  },
                },
              },
            },
            {
              // Domain UI must not directly call platform APIs
              from: { element: { type: 'domain-ui' } },
              disallow: { to: { element: { type: ['platform-api'] } } },
            },
          ],
        },
      ],
    },
  },

  // Component tests mock platform/api on purpose to isolate the component.
  {
    name: 'domain-ui-tests',
    files: ['src/domains/*/ui/**/*.test.ts'],
    rules: {
      'boundaries/dependencies': 'off',
    },
  },

  // Domain core: no Vue imports, no try/throw, no platform API
  {
    name: 'domain-core-hardening',
    files: ['src/domains/*/core/**/*.{ts,tsx}'],
    rules: {
      'functional/no-throw-statements': 'error',
      'functional/no-try-statements': 'error',
      // Core must not perform I/O — fetch needs no import, so ban the global.
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Domain core must not perform I/O (FCIS).' },
      ],
      // Core must be synchronous — async signatures mean I/O has leaked in.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'AwaitExpression',
          message: 'Domain core must be synchronous — no await (FCIS).',
        },
        {
          selector: ':function[async=true]',
          message: 'Domain core must not declare async functions — move I/O to shell (FCIS).',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'vue', message: 'Domain core must stay Vue-free.' },
            { name: 'vue-router', message: 'Domain core must stay router-free.' },
            { name: 'pinia', message: 'Domain core must stay store-free.' },
          ],
          patterns: [
            {
              group: ['@/platform/api', '@/platform/api/*'],
              message: 'Domain core must not depend on platform APIs.',
            },
          ],
        },
      ],
    },
  },

  // Domain UI components must not fetch directly — data flows through the
  // domain shell (composables/stores) and platform/api.
  {
    name: 'domain-ui-hardening',
    files: ['src/domains/*/ui/**/*.{vue,ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message: 'Components must not fetch directly — use the domain shell / platform/api.',
        },
      ],
    },
  },

  {
    name: 'complexity-ceiling',
    files: ['src/**/*.{ts,vue}'],
    ignores: ['**/*.test.ts'],
    rules: {
      complexity: ['error', 15],
      'max-depth': ['error', 3],
    },
  },

  // Ignore patterns
  {
    ignores: [
      'dist/',
      'dev-dist/',
      'coverage/',
      'node_modules/',
      'e2e/**',
      'playwright-report/',
      'test-results/',
      'blob-report/',
      '*.config.ts',
      '*.config.js',
    ],
  },

  // Disable all ESLint rules that conflict with Prettier (MUST be last).
  // Fixes: vue/html-self-closing reverting Prettier's /> formatting on void elements.
  eslintConfigPrettier,
]
