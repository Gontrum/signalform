#!/usr/bin/env node
// Structural guard for hover-revealed controls that some users never see:
// 1. group-hover:opacity-* without a focus counterpart is invisible to
//    keyboard users.
// 2. A bare opacity-0 on an interactive element is invisible on touch, where
//    hover never fires; it belongs behind [@media(hover:hover)]:.
// Neither axe nor a testid-bound Playwright test can catch a *new* occurrence
// in a not-yet-written component.
//
// ponytail: regex-based, not an AST/Tailwind-class parser. It reads only
// classes written inline in the template, not ones composed in a computed, and
// rule 2 knows native elements and roles, not components such as RouterLink.
// Upgrade path: parse SFCs with `@vue/compiler-sfc`.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const SRC_DIR = join(import.meta.dirname, "..", "packages", "frontend", "src");
const CLASS_ATTR = /:?class="([\s\S]*?)"/g;
const COUNTERPARTS = [
  "group-focus-within:opacity-",
  "focus:opacity-",
  "focus-within:opacity-",
];

const NON_TEMPLATE =
  /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g;
// Quoted values are consumed whole, so a `>` inside one does not end the tag.
const OPENING_TAG = /<([A-Za-z][\w.-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;
const ATTRIBUTE =
  /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const CLASS_NAMES = ["class", ":class", "v-bind:class"];
const INTERACTIVE_TAGS = ["button", "a", "input", "select", "textarea"];
const INTERACTIVE_ROLE = /(?:^|['"`\s])(?:button|switch|link)(?:$|['"`\s])/;
const NON_NEGATIVE_INTEGER = /(?<![-\w.])\d/;
const BARE_OPACITY_0 = /(?<![\w:-])opacity-0(?![\w./-])/;

const RULES = {
  focus: {
    title:
      "group-hover:opacity-* without a focus counterpart (invisible to keyboard users)",
    hint: "Add a group-focus-within:opacity-*/focus:opacity-* class alongside group-hover:opacity-* so the element stays visible on keyboard focus.",
  },
  touch: {
    title: "bare opacity-0 on an interactive element (invisible on touch)",
    hint: "Hide it only where hover exists: [@media(hover:hover)]:opacity-0 instead of opacity-0.",
  },
};

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.name.endsWith(".vue") ? [path] : [];
  });

const lineOf = (content, index) => content.slice(0, index).split("\n").length;

const findMissingFocusCounterparts = (file, content) =>
  [...content.matchAll(CLASS_ATTR)]
    .filter(
      ([, classValue]) =>
        classValue.includes("group-hover:opacity-") &&
        !COUNTERPARTS.some((counterpart) => classValue.includes(counterpart)),
    )
    .map((match) => ({
      rule: "focus",
      file,
      line: lineOf(content, match.index),
      classValue: match[1].trim(),
    }));

const isInteractive = (tag, attributes) =>
  INTERACTIVE_TAGS.includes(tag) ||
  attributes.some(
    ({ name, value }) =>
      (/^(?:v-bind)?:?role$/.test(name) && INTERACTIVE_ROLE.test(value)) ||
      (/^(?:v-bind)?:?tabindex$/.test(name) &&
        NON_NEGATIVE_INTEGER.test(value)),
  );

const findHiddenOnTouch = (file, content) => {
  const template = content.replace(NON_TEMPLATE, (block) =>
    block.replace(/[^\n]/g, " "),
  );
  return [...template.matchAll(OPENING_TAG)].flatMap((match) => {
    const [, tag, source] = match;
    const sourceStart = match.index + 1 + tag.length;
    const attributes = [...source.matchAll(ATTRIBUTE)].map((attribute) => ({
      name: attribute[1],
      value: attribute[2] ?? attribute[3] ?? attribute[4] ?? "",
      index: sourceStart + attribute.index,
    }));
    if (!isInteractive(tag, attributes)) return [];
    return attributes
      .filter(
        ({ name, value }) =>
          CLASS_NAMES.includes(name) && BARE_OPACITY_0.test(value),
      )
      .map(({ value, index }) => ({
        rule: "touch",
        file,
        line: lineOf(content, index),
        classValue: value.trim(),
      }));
  });
};

export const findViolations = (file, content) => [
  ...findMissingFocusCounterparts(file, content),
  ...findHiddenOnTouch(file, content),
];

const main = () => {
  const violations = walk(SRC_DIR).flatMap((file) =>
    findViolations(file, readFileSync(file, "utf-8")),
  );

  if (violations.length === 0) {
    console.log("check:hover-focus-opacity — no violations");
    return;
  }

  for (const [rule, { title, hint }] of Object.entries(RULES)) {
    const found = violations.filter((violation) => violation.rule === rule);
    if (found.length === 0) continue;
    console.error(`${title}:\n`);
    for (const { file, line, classValue } of found) {
      console.error(`  ${file}:${line}\n    ${classValue}\n`);
    }
    console.error(`${hint}\n`);
  }
  process.exit(1);
};

if (import.meta.main) main();
