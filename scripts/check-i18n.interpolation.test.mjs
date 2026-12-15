import assert from "node:assert/strict";
import test from "node:test";

import { findInterpolationViolations } from "./check-i18n.mjs";

const sfc = (script, template) =>
  `<script setup lang="ts">\n${script}\n</script>\n\n<template>\n${template}\n</template>\n`;

const report = (template, script = "") =>
  findInterpolationViolations("Panel.vue", sfc(script, template)).map(
    (violation) => `${violation.line}:${violation.expression}`,
  );

test("rule 8 flags literals in a ternary", () => {
  assert.deepEqual(
    report(
      [
        `  <button>`,
        `    <span v-if="busy" aria-hidden="true">↻</span>`,
        `    {{ busy ? 'Connecting…' : 'Retry' }}`,
        `  </button>`,
      ].join("\n"),
    ),
    [`8:{{ busy ? 'Connecting…' : 'Retry' }}`],
  );
});

test("rule 8 flags the one untranslated branch, on its own line", () => {
  assert.deepEqual(
    report(
      [
        `  <p>`,
        `    {{`,
        `      busy ? t('common.loading') : 'Retry'`,
        `    }}`,
        `  </p>`,
      ].join("\n"),
    ),
    [`8:{{ busy ? t('common.loading') : 'Retry' }}`],
  );
});

test("rule 8 flags fallbacks and template literals", () => {
  assert.deepEqual(
    report(
      [
        `  <p>{{ artist ?? 'Unknown Artist' }}</p>`,
        "  <p>{{ `${count} tracks` }}</p>",
      ].join("\n"),
    ),
    [`6:{{ artist ?? 'Unknown Artist' }}`, "7:{{ `${count} tracks` }}"],
  );
});

test("rule 8 accepts t() in both branches of a ternary", () => {
  assert.deepEqual(
    report(
      `  <p>{{ busy ? t('nowPlaying.lmsConnecting') : t('common.tryAgain') }}</p>`,
    ),
    [],
  );
});

test("rule 8 accepts keys, placeholders, proper nouns and glyphs", () => {
  assert.deepEqual(
    report(
      [
        `  <p>{{ t(busy ? 'common.loading' : 'common.tryAgain') }}</p>`,
        `  <p>{{ t('home.playTrack').replace('{title}', title) }}</p>`,
        `  <p>{{ isTidal ? 'Tidal' : '—' }}</p>`,
      ].join("\n"),
    ),
    [],
  );
});

test("rule 8 accepts a literal that is only compared", () => {
  for (const comparison of [
    `state === 'playing'`,
    `state !== 'playing'`,
    `state == 'playing'`,
    `state != 'playing'`,
    `'playing' === state`,
    `'playing' !== state`,
    `state.startsWith('playing')`,
  ]) {
    assert.deepEqual(
      report(`  <p>{{ ${comparison} ? t('nowPlaying.pause') : '' }}</p>`),
      [],
      comparison,
    );
  }
});

test("rule 8 ignores quotes in a comment, but not the literal after it", () => {
  assert.deepEqual(
    report(
      [
        `  <p>{{ t('common.back') /* "Go back" isn't ideal */ }}</p>`,
        `  <p>{{ /* isn't translated */ 'Go back' }}</p>`,
      ].join("\n"),
    ),
    [`7:{{ /* isn't translated */ 'Go back' }}`],
  );
});

test("rule 8 still flags what a comparison chooses between", () => {
  assert.deepEqual(
    report(`  <p>{{ state === 'playing' ? 'Pause' : 'Play' }}</p>`),
    [`6:{{ state === 'playing' ? 'Pause' : 'Play' }}`],
  );
});

test("rule 8 reads neither the script block, attributes nor comments", () => {
  assert.deepEqual(
    report(
      [
        `  <!-- {{ busy ? 'Connecting' : 'Retry' }} -->`,
        `  <p data-hint="{{ 'Retry' }}">{{ label }}</p>`,
      ].join("\n"),
      "const label = `{{ busy ? 'Connecting' : 'Retry' }}`",
    ),
    [],
  );
});
