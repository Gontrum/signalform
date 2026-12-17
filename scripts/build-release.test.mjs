import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const SCRIPT = resolve(import.meta.dirname, "build-release.sh");

const STUBS = {
  uname: `[ "$1" = "-s" ] && echo Linux || echo x86_64`,
  pnpm: `
case "$*" in
  *deploy*)
    for target; do :; done
    mkdir -p "$target/dist" "$target/node_modules/dep"
    [ -z "$STUB_NATIVE" ] || touch "$target/node_modules/dep/binding.node"
    ;;
esac`,
  curl: `
for out; do :; done
name="$(basename "$out" .tar.gz)"
work="$(mktemp -d)"
mkdir -p "$work/$name/bin"
printf '#!/bin/sh\\ntouch "%s/node-was-run"\\necho v0\\n' "$PWD" > "$work/$name/bin/node"
tar -czf "$out" -C "$work" "$name"
rm -rf "$work"
echo "$name" > downloaded`,
};

const build = (t, args, env = {}) => {
  const cwd = mkdtempSync(join(tmpdir(), "build-release-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  const bin = join(cwd, "stubs");
  mkdirSync(bin);
  for (const [name, body] of Object.entries(STUBS)) {
    writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  mkdirSync(join(cwd, "packages/frontend/dist"), { recursive: true });

  const { status, stderr } = spawnSync(
    "bash",
    [SCRIPT, "--version", "1.2.3", "--output-dir", "out", ...args],
    {
      cwd,
      encoding: "utf8",
      env: { ...process.env, ...env, PATH: `${bin}:${process.env.PATH}` },
    },
  );
  const out = join(cwd, "out");
  return {
    cwd,
    status,
    stderr,
    tarballs: existsSync(out) ? readdirSync(out) : [],
    nodeWasRun: existsSync(join(cwd, "node-was-run")),
  };
};

const downloadedNode = (cwd) =>
  readFileSync(join(cwd, "downloaded"), "utf8").trim();

test("builds for the host and runs its node when no platform is given", (t) => {
  const result = build(t, []);

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.tarballs, ["signalform-v1.2.3-linux-x64.tar.gz"]);
  assert.match(downloadedNode(result.cwd), /-linux-x64$/);
  assert.equal(result.nodeWasRun, true);
});

test("embeds the target's node without running it when cross-building", (t) => {
  const result = build(t, ["--platform", "darwin-arm64"]);

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.tarballs, ["signalform-v1.2.3-darwin-arm64.tar.gz"]);
  assert.match(downloadedNode(result.cwd), /-darwin-arm64$/);
  assert.equal(result.nodeWasRun, false);
});

test("refuses to cross-build when a dependency ships a native module", (t) => {
  const result = build(t, ["--platform", "darwin-arm64"], { STUB_NATIVE: "1" });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /native modules found: .*binding\.node/);
  assert.deepEqual(result.tarballs, []);
});

test("allows a native module when building for the host", (t) => {
  const result = build(t, ["--platform", "linux-x64"], { STUB_NATIVE: "1" });

  assert.equal(result.status, 0, result.stderr);
});

test("rejects an unknown platform", (t) => {
  const result = build(t, ["--platform", "windows-x64"]);

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unsupported platform: windows-x64/);
});
