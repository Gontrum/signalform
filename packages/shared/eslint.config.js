export default [
  // Inherit workspace root config
  ...(await import("../../eslint.config.js")).default,

  // Shared-specific overrides
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  {
    files: ["src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      complexity: ["error", 15],
      "max-depth": ["error", 3],
    },
  },

  // Ignore patterns
  {
    ignores: ["dist/", "node_modules/", "*.config.js"],
  },
];
