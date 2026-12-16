#!/usr/bin/env node
// Structural guard for dark mode: a numbered palette colour (text-neutral-500)
// has one value for both colour schemes, so it stays light on a dark page. Only
// the semantic tokens of src/assets/main.css switch. The same holds for bg-white.
//
// Not checked: text-white, black, arbitrary values (bg-[#fff]), main.css itself.
//
// ponytail: regex-based, not a Tailwind class parser. A class name put together
// at runtime (`bg-${name}-500`) is not seen, and one named in a comment is.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const SRC_DIR = join(import.meta.dirname, "..", "packages", "frontend", "src");

const PALETTES = [
  "accent",
  "amber",
  "blue",
  "cyan",
  "emerald",
  "fuchsia",
  "gray",
  "green",
  "indigo",
  "lime",
  "mauve",
  "mist",
  "neutral",
  "olive",
  "orange",
  "pink",
  "purple",
  "red",
  "rose",
  "sky",
  "slate",
  "stone",
  "taupe",
  "teal",
  "violet",
  "yellow",
  "zinc",
];

// White is deliberate here: on a cover, on the artist photo, on a switched-off knob.
const WHITE_ALLOWED_IN = [
  "/domains/library/ui/AlbumCard.vue",
  "/domains/artist/ui/UnifiedArtistView.vue",
  "/domains/settings/ui/SettingsView.vue",
  "/platform/ui/skeleton.ts",
];

const OPACITY_SUFFIX = String.raw`(?![\w-])(?:\/[\w.%[\]()-]+)?`;
const WHITE_CLASS = new RegExp(
  String.raw`(?<![\w-])bg-white${OPACITY_SUFFIX}`,
  "g",
);

// Covers every utility prefix (bg-, border-x-, ring-offset-, ...) and the
// variables themselves (--color-red-500). A bare `red-500` is no class.
const PALETTE_CLASS = new RegExp(
  String.raw`(?<![\w-])(?:--)?[a-z]+(?:-[a-z]+)*-(?:${PALETTES.join("|")})-\d{2,3}${OPACITY_SUFFIX}`,
  "g",
);

const isSource = (name) =>
  /\.(?:vue|ts)$/.test(name) && !/\.(?:test|spec)\.ts$/.test(name);

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return isSource(entry.name) ? [path] : [];
  });

export const findViolations = (file, content) => {
  const patterns = WHITE_ALLOWED_IN.some((path) => file.endsWith(path))
    ? [PALETTE_CLASS]
    : [PALETTE_CLASS, WHITE_CLASS];
  return content.split("\n").flatMap((text, index) =>
    patterns.flatMap((pattern) =>
      [...text.matchAll(pattern)].map(([className]) => ({
        file,
        line: index + 1,
        className,
      })),
    ),
  );
};

export const scan = (dir) =>
  walk(dir).flatMap((file) =>
    findViolations(file, readFileSync(file, "utf-8")),
  );

const main = () => {
  const violations = scan(process.argv[2] ?? SRC_DIR);

  if (violations.length === 0) {
    console.log("check:colour-classes — no violations");
    return;
  }

  console.error("fixed colours (do not follow dark mode):\n");
  for (const { file, line, className } of violations) {
    console.error(`  ${file}:${line}\n    ${className}\n`);
  }
  console.error(
    "Use a semantic token of packages/frontend/src/assets/main.css instead, e.g. text-text-muted or bg-surface.\n",
  );
  process.exit(1);
};

if (import.meta.main) main();
