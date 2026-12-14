import { err, fromThrowable, ok, type Result } from "@signalform/shared";

export type PersistedEntry<T> = readonly [
  key: string,
  entry: { readonly value?: T; readonly expiresAt: number },
];

export type CacheSnapshot = Readonly<
  Record<string, readonly PersistedEntry<unknown>[]>
>;

const SNAPSHOT_VERSION = 1;
const MAX_ENTRIES_PER_NAMESPACE = 2000;

const byExpiryThenKey = <T>(
  a: PersistedEntry<T>,
  b: PersistedEntry<T>,
): number => a[1].expiresAt - b[1].expiresAt || a[0].localeCompare(b[0]);

const keepLastPerKey = <T>(
  sorted: readonly PersistedEntry<T>[],
): readonly PersistedEntry<T>[] => {
  const lastIndexByKey: ReadonlyMap<string, number> = new Map(
    sorted.map(([key], index) => [key, index]),
  );
  return sorted.filter(([key], index) => lastIndexByKey.get(key) === index);
};

export const pruneEntries = <T>(
  entries: readonly PersistedEntry<T>[],
  nowMs: number,
  maxEntries: number,
): readonly PersistedEntry<T>[] => {
  const latestPerKey = keepLastPerKey(
    entries
      .filter(([, entry]) => entry.expiresAt > nowMs)
      .sort(byExpiryThenKey),
  );
  const retentionLimit = Math.max(
    0,
    Math.min(MAX_ENTRIES_PER_NAMESPACE, maxEntries),
  );
  return latestPerKey.slice(Math.max(0, latestPerKey.length - retentionLimit));
};

export const serializeCacheSnapshot = (snapshot: CacheSnapshot): string =>
  JSON.stringify({ version: SNAPSHOT_VERSION, namespaces: snapshot });

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toPersistedEntry = (raw: unknown): readonly PersistedEntry<unknown>[] => {
  if (!Array.isArray(raw) || raw.length !== 2) {
    return [];
  }
  const [key, entry]: readonly unknown[] = raw;
  if (
    typeof key !== "string" ||
    !isRecord(entry) ||
    typeof entry["expiresAt"] !== "number" ||
    !Number.isFinite(entry["expiresAt"])
  ) {
    return [];
  }
  const expiresAt = entry["expiresAt"];
  return [
    "value" in entry
      ? [key, { value: entry["value"], expiresAt }]
      : [key, { expiresAt }],
  ];
};

const parseNamespaces = (
  namespaces: Readonly<Record<string, unknown>>,
  nowMs: number,
  maxEntries: number,
): Result<CacheSnapshot, string> => {
  const raw = Object.entries(namespaces);
  const valid = raw.flatMap(([namespace, entries]) =>
    Array.isArray(entries) ? [{ namespace, entries }] : [],
  );
  if (valid.length !== raw.length) {
    return err("snapshot namespace is not an array");
  }
  return ok(
    Object.fromEntries(
      valid.map(({ namespace, entries }) => [
        namespace,
        pruneEntries(
          entries.flatMap(toPersistedEntry),
          nowMs,
          Math.min(maxEntries, MAX_ENTRIES_PER_NAMESPACE),
        ),
      ]),
    ),
  );
};

export const parseCacheSnapshot = (
  raw: string,
  nowMs: number,
  maxEntries: number,
): Result<CacheSnapshot, string> => {
  const parsed = fromThrowable<unknown, string>(
    () => JSON.parse(raw),
    () => "invalid JSON",
  );
  if (!parsed.ok) {
    return parsed;
  }
  const document = parsed.value;
  if (!isRecord(document)) {
    return err("snapshot is not an object");
  }
  if (document["version"] !== SNAPSHOT_VERSION) {
    return err(`unsupported snapshot version: ${String(document["version"])}`);
  }
  const namespaces = document["namespaces"];
  return isRecord(namespaces)
    ? parseNamespaces(namespaces, nowMs, maxEntries)
    : err("snapshot namespaces is not an object");
};

export const restoreEntries = <T>(
  entries: readonly PersistedEntry<unknown>[],
  isValue: (value: unknown) => value is T,
): readonly PersistedEntry<T>[] =>
  entries.flatMap(([key, entry]): readonly PersistedEntry<T>[] => {
    const { value, expiresAt } = entry;
    if (value === undefined) {
      return [[key, { expiresAt }]];
    }
    return isValue(value) ? [[key, { value, expiresAt }]] : [];
  });
