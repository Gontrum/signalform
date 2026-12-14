type CacheLookup<T> =
  | { readonly hit: true; readonly value: T | undefined }
  | { readonly hit: false };

export type ResolutionCache<T> = {
  readonly get: (key: string) => CacheLookup<T>;
  readonly set: (key: string, value: T | undefined) => void;
  readonly entries: () => readonly (readonly [string, Entry<T>])[];
  readonly restore: (entries: readonly (readonly [string, Entry<T>])[]) => void;
};

export type ResolutionCacheOptions = {
  readonly maxEntries: number;
  readonly positiveTtlMs: number;
  readonly negativeTtlMs: number;
};

type Entry<T> = {
  readonly value: T | undefined;
  readonly expiresAt: number;
};

export const createResolutionCache = <T>(
  options: ResolutionCacheOptions,
): ResolutionCache<T> => {
  const ref = {
    current: new Map<string, Entry<T>>() as ReadonlyMap<string, Entry<T>>,
  };

  const withoutKey = (key: string): readonly (readonly [string, Entry<T>])[] =>
    [...ref.current].filter(([existing]) => existing !== key);

  const get = (key: string): CacheLookup<T> => {
    const entry = ref.current.get(key);
    if (entry === undefined) {
      return { hit: false };
    }
    if (Date.now() >= entry.expiresAt) {
      ref.current = new Map(withoutKey(key));
      return { hit: false };
    }
    return { hit: true, value: entry.value };
  };

  const set = (key: string, value: T | undefined): void => {
    const ttl =
      value === undefined ? options.negativeTtlMs : options.positiveTtlMs;
    const next = [
      ...withoutKey(key),
      [key, { value, expiresAt: Date.now() + ttl }] as const,
    ];
    ref.current = new Map(
      next.slice(Math.max(0, next.length - options.maxEntries)),
    );
  };

  const entries = (): readonly (readonly [string, Entry<T>])[] => [
    ...ref.current.entries(),
  ];

  const restore = (
    restored: readonly (readonly [string, Entry<T>])[],
  ): void => {
    ref.current = new Map(restored);
  };

  return { get, set, entries, restore };
};
