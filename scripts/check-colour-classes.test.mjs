import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { findViolations, scan } from "./check-colour-classes.mjs";

const SCRIPT = join(import.meta.dirname, "check-colour-classes.mjs");

const classesOf = (content) =>
  findViolations("Fixture.vue", content).map(({ className }) => className);

const withFiles = (files, run) => {
  const dir = mkdtempSync(join(tmpdir(), "colour-classes-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(join(dir, name, ".."), { recursive: true });
      writeFileSync(join(dir, name), content);
    }
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("flags every class with its own line", () => {
  assert.deepEqual(
    findViolations(
      "Row.vue",
      `<template>\n  <p class="p-2 text-neutral-500">\n    <b :class="active ? 'bg-accent-600' : 'bg-blue-50'" />\n  </p>\n</template>\n`,
    ),
    [
      { file: "Row.vue", line: 2, className: "text-neutral-500" },
      { file: "Row.vue", line: 3, className: "bg-accent-600" },
      { file: "Row.vue", line: 3, className: "bg-blue-50" },
    ],
  );
});

test("flags every palette", () => {
  for (const palette of [
    ...["accent", "neutral", "gray", "slate", "zinc", "stone", "red"],
    ...["orange", "amber", "yellow", "lime", "green", "emerald", "teal"],
    ...["cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia"],
    ...["pink", "rose", "mauve", "mist", "olive", "taupe"],
  ]) {
    const className = `text-${palette}-950`;
    assert.deepEqual(classesOf(`class="${className}"`), [className]);
  }
});

test("flags every colour utility, with variants, opacity and variables", () => {
  for (const [source, className] of [
    ["border-x-gray-200", "border-x-gray-200"],
    ["ring-offset-slate-50", "ring-offset-slate-50"],
    ["from-sky-400", "from-sky-400"],
    ["accent-accent-500", "accent-accent-500"],
    ["inset-shadow-zinc-900", "inset-shadow-zinc-900"],
    ["hover:text-accent-700", "text-accent-700"],
    ["dark:md:hover:bg-red-500", "bg-red-500"],
    ["[&>svg]:fill-stone-300", "fill-stone-300"],
    ["bg-accent-100/60", "bg-accent-100/60"],
    ["bg-black/50 bg-red-500/[0.08]", "bg-red-500/[0.08]"],
    ["!bg-red-500", "bg-red-500"],
    ["bg-red-500!", "bg-red-500"],
    ["bg-(--color-red-500)", "--color-red-500"],
    ["fill-[var(--color-neutral-400)]", "--color-neutral-400"],
  ]) {
    assert.deepEqual(classesOf(`class="${source}"`), [className], source);
  }
});

test("accepts semantic tokens, fixed colours and other numbers", () => {
  for (const source of [
    "bg-surface text-text-muted border-border-strong",
    "bg-accent text-accent-strong bg-accent-tint-strong/60 ring-accent-marker/10",
    "text-white bg-black/50 bg-transparent text-cover-ink",
    "bg-error/10 text-error-content",
    "z-50 duration-200 font-500 min-h-11 max-w-3xl",
    "red-500",
    "bg-red-5000 bg-red-500-soft",
  ]) {
    assert.deepEqual(classesOf(`class="${source}"`), [], source);
  }
});

test("flags bg-white with variants and opacity", () => {
  for (const [source, className] of [
    ["bg-white", "bg-white"],
    ["hover:bg-white", "bg-white"],
    ["md:focus:bg-white/80", "bg-white/80"],
    ["bg-white/[0.08]", "bg-white/[0.08]"],
    ["bg-white!", "bg-white"],
  ]) {
    assert.deepEqual(classesOf(`class="${source}"`), [className], source);
  }
  assert.deepEqual(classesOf(`class="bg-whitesmoke bg-white-soft"`), []);
});

test("allows bg-white only in the listed files, palettes nowhere", () => {
  const source = `<i class="bg-white/90 hover:bg-white text-red-500" />`;
  for (const file of [
    "/src/domains/library/ui/AlbumCard.vue",
    "/src/domains/artist/ui/UnifiedArtistView.vue",
    "/src/domains/settings/ui/SettingsView.vue",
    "/src/platform/ui/skeleton.ts",
  ]) {
    assert.deepEqual(
      findViolations(file, source).map(({ className }) => className),
      ["text-red-500"],
      file,
    );
  }
  assert.deepEqual(
    findViolations("/src/domains/library/ui/AlbumListRow.vue", source).map(
      ({ className }) => className,
    ),
    ["text-red-500", "bg-white/90", "bg-white"],
  );
});

test("reads .vue and .ts in subdirectories, but no tests", () => {
  const source = `export const A = 'text-red-500'\n`;
  withFiles(
    {
      "a/One.vue": source,
      "a/b/two.ts": source,
      "a/two.test.ts": source,
      "a/two.spec.ts": source,
      "a/notes.md": source,
    },
    (dir) => {
      assert.deepEqual(
        scan(dir)
          .map(({ file }) => file)
          .sort(),
        [join(dir, "a/One.vue"), join(dir, "a/b/two.ts")].sort(),
      );
    },
  );
});

test("exits 1 and names file and line, exits 0 without a finding", () => {
  withFiles({ "Bad.vue": `\n<p class="text-red-500" />\n` }, (dir) => {
    const { status, stderr } = spawnSync(process.execPath, [SCRIPT, dir], {
      encoding: "utf-8",
    });
    assert.equal(status, 1);
    assert.ok(stderr.includes(`${join(dir, "Bad.vue")}:2\n    text-red-500`));
  });
  withFiles({ "Good.vue": `<p class="text-text" />\n` }, (dir) => {
    assert.equal(spawnSync(process.execPath, [SCRIPT, dir]).status, 0);
  });
});
