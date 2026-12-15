import assert from "node:assert/strict";
import test from "node:test";

import { findViolations } from "./check-hover-focus-opacity.mjs";

const sfc = (template, script = "") =>
  `<script setup lang="ts">\n${script}\n</script>\n\n<template>\n${template}\n</template>\n`;

const rulesOf = (content) =>
  findViolations("Fixture.vue", content).map(({ rule }) => rule);

const OLD_ROW_BUTTONS = `  <div class="group flex" role="button" tabindex="0">
    <button
      type="button"
      data-testid="list-row-play-button"
      class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-accent-500 text-white opacity-0 transition-opacity hover:bg-accent-600 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-accent-400 group-hover:opacity-100"
      :aria-label="playAriaLabel"
      @click.stop="emit('click:play', album.id)"
    />
    <button
      type="button"
      data-testid="list-row-add-to-queue-button"
      class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-neutral-300 text-neutral-500 opacity-0 transition-opacity hover:border-accent-400 hover:text-accent-500 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-accent-400 group-hover:opacity-100"
      :aria-label="addToQueueAriaLabel"
      @click.stop="emit('click:add-to-queue', album.id)"
    />
  </div>`;

const NEW_ROW_BUTTONS = `  <div class="group flex" role="button" tabindex="0">
    <button
      type="button"
      data-testid="list-row-play-button"
      class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-accent-600 text-white transition-opacity hover:bg-accent-700 focus:outline-none focus:ring-2 focus:ring-accent-400 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
      :aria-label="playAriaLabel"
    />
    <button
      type="button"
      data-testid="list-row-add-to-queue-button"
      class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-neutral-300 text-neutral-600 transition-opacity hover:border-accent-400 hover:text-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-400 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
      :aria-label="addToQueueAriaLabel"
    />
  </div>`;

test("flags both old list row buttons at the line of their class", () => {
  const violations = findViolations("AlbumListRow.vue", sfc(OLD_ROW_BUTTONS));

  assert.deepEqual(
    violations.map(({ rule, file, line }) => ({ rule, file, line })),
    [
      { rule: "touch", file: "AlbumListRow.vue", line: 10 },
      { rule: "touch", file: "AlbumListRow.vue", line: 17 },
    ],
  );
  assert.match(violations[0].classValue, /bg-accent-500/);
  assert.match(violations[1].classValue, /border-neutral-300/);
});

test("accepts the new list row buttons", () => {
  assert.deepEqual(rulesOf(sfc(NEW_ROW_BUTTONS)), []);
});

test("still flags group-hover opacity without a focus counterpart", () => {
  for (const classValue of [
    "opacity-0 group-hover:opacity-100",
    "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
  ]) {
    assert.deepEqual(
      rulesOf(sfc(`  <div class="${classValue}" />`)),
      ["focus"],
      classValue,
    );
  }
});

test("accepts a non-interactive element with opacity-0", () => {
  for (const markup of [
    `<img :class="thumbnailLoaded ? 'opacity-100' : 'opacity-0'" />`,
    `<div class="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"><button class="p-2" /></div>`,
    `<div tabindex="-1" class="opacity-0" />`,
    `<li role="listitem" class="opacity-0" />`,
  ]) {
    assert.deepEqual(rulesOf(sfc(`  ${markup}`)), [], markup);
  }
});

test("flags every interactive element with a bare opacity-0", () => {
  for (const markup of [
    `<a href="/x" class="opacity-0" />`,
    `<input class="opacity-0" />`,
    `<select class="opacity-0" />`,
    `<textarea class="opacity-0" />`,
    `<div role="button" class="opacity-0" />`,
    `<div role="switch" class="opacity-0" />`,
    `<span role="link" class="opacity-0" />`,
    `<div class="opacity-0" tabindex="0" />`,
    `<div class="opacity-0" :tabindex="active ? 0 : -1" />`,
  ]) {
    assert.deepEqual(rulesOf(sfc(`  ${markup}`)), ["touch"], markup);
  }
});

test("flags a bound class on an interactive element", () => {
  for (const binding of [
    `visible ? 'opacity-100' : 'opacity-0'`,
    `{ 'opacity-0': !visible }`,
    `['p-2', visible || 'opacity-0 focus:opacity-100']`,
  ]) {
    assert.deepEqual(
      rulesOf(sfc(`  <button :class="${binding}" />`)),
      ["touch"],
      binding,
    );
  }
});

test("reads past a > inside a quoted attribute value", () => {
  const template = `  <button
    v-if="items.length > 0"
    @click="() => play()"
    class="opacity-0 focus:opacity-100"
  />`;

  assert.deepEqual(
    findViolations("Fixture.vue", sfc(template)).map(({ rule, line }) => ({
      rule,
      line,
    })),
    [{ rule: "touch", line: 9 }],
  );
});

test("ignores other opacities, comments and script text", () => {
  assert.deepEqual(
    rulesOf(
      sfc(
        `  <!-- <button class="opacity-0" /> -->\n  <button class="opacity-05 disabled:opacity-50" />`,
        `const markup = '<button class="opacity-0">'`,
      ),
    ),
    [],
  );
});
