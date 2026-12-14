/**
 * Last value this panel successfully wrote for the Codex "use credits after quota" setting.
 *
 * Scope boundary:
 * - Upstream has no read endpoint for the flag (`GET` answers 405), so nothing here is a live
 *   reading. Only a successful `PATCH` response from this panel may populate an entry, and every
 *   read must surface its observation time so the value is not mistaken for current account state.
 * - Entries are keyed per ChatGPT account, because the flag is account-level rather than
 *   per-credential; two credentials of one account share the recorded value.
 * - Storage failures degrade to in-memory only; they never block a write.
 */

const STORAGE_PREFIX = 'cpamp:codex-credit-consumption:v1:';

export interface CodexCreditConsumptionRecord {
  allowed: boolean;
  observedAtMs: number;
}

export type CodexCreditConsumptionStore = {
  get: (accountKey: string) => CodexCreditConsumptionRecord | null;
  set: (accountKey: string, record: CodexCreditConsumptionRecord) => void;
  /** Every recorded entry, for list/card surfaces that render many accounts at once. */
  getAll: () => Record<string, CodexCreditConsumptionRecord>;
};

const memoryRecords = new Map<string, CodexCreditConsumptionRecord>();

const resolveStorage = (): Storage | null => {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
};

const parseRecord = (raw: string | null): CodexCreditConsumptionRecord | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { allowed, observedAtMs } = parsed as Record<string, unknown>;
    if (typeof allowed !== 'boolean') return null;
    if (typeof observedAtMs !== 'number' || !Number.isFinite(observedAtMs)) return null;
    return { allowed, observedAtMs };
  } catch {
    return null;
  }
};

export const createCodexCreditConsumptionStore = (
  storage: Storage | null = resolveStorage()
): CodexCreditConsumptionStore => {
  const storageKey = (accountKey: string) => `${STORAGE_PREFIX}${accountKey}`;

  return {
    get: (accountKey) => {
      const inMemory = memoryRecords.get(accountKey);
      if (inMemory) return inMemory;
      if (!storage) return null;
      try {
        return parseRecord(storage.getItem(storageKey(accountKey)));
      } catch {
        return null;
      }
    },
    set: (accountKey, record) => {
      memoryRecords.set(accountKey, record);
      if (!storage) return;
      try {
        storage.setItem(storageKey(accountKey), JSON.stringify(record));
      } catch {
        // Quota or security errors only cost persistence, never the write itself.
      }
    },
    getAll: () => {
      const entries: Record<string, CodexCreditConsumptionRecord> = {};
      for (const [key, record] of memoryRecords) entries[key] = record;
      if (!storage) return entries;
      try {
        for (let index = 0; index < storage.length; index += 1) {
          const rawKey = storage.key(index);
          if (!rawKey || !rawKey.startsWith(STORAGE_PREFIX)) continue;
          const accountKey = rawKey.slice(STORAGE_PREFIX.length);
          if (entries[accountKey]) continue;
          const parsed = parseRecord(storage.getItem(rawKey));
          if (parsed) entries[accountKey] = parsed;
        }
      } catch {
        // Fall back to whatever memory already holds.
      }
      return entries;
    },
  };
};

/** Test seam: drops every in-memory record so suites stay independent. */
export const __resetCodexCreditConsumptionMemory = () => {
  memoryRecords.clear();
};
