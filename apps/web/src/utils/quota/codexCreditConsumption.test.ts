import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetCodexCreditConsumptionMemory,
  createCodexCreditConsumptionStore,
} from './codexCreditConsumption';

const createMemoryStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, value),
  };
};

describe('codexCreditConsumption store', () => {
  beforeEach(() => {
    __resetCodexCreditConsumptionMemory();
  });

  it('returns nothing before any write', () => {
    const store = createCodexCreditConsumptionStore(createMemoryStorage());
    expect(store.get('acct-1')).toBeNull();
  });

  it('round-trips a recorded value with its observation time', () => {
    const storage = createMemoryStorage();
    createCodexCreditConsumptionStore(storage).set('acct-1', {
      allowed: false,
      observedAtMs: 1_700_000_000_000,
    });

    expect(createCodexCreditConsumptionStore(storage).get('acct-1')).toEqual({
      allowed: false,
      observedAtMs: 1_700_000_000_000,
    });
  });

  it('keeps accounts apart', () => {
    const storage = createMemoryStorage();
    const store = createCodexCreditConsumptionStore(storage);
    store.set('acct-1', { allowed: true, observedAtMs: 1 });
    store.set('acct-2', { allowed: false, observedAtMs: 2 });

    expect(store.get('acct-1')?.allowed).toBe(true);
    expect(store.get('acct-2')?.allowed).toBe(false);
  });

  it('ignores a corrupted stored entry instead of throwing', () => {
    const storage = createMemoryStorage();
    storage.setItem('cpamp:codex-credit-consumption:v1:acct-1', '{"allowed":"yes"}');
    expect(createCodexCreditConsumptionStore(storage).get('acct-1')).toBeNull();

    storage.setItem('cpamp:codex-credit-consumption:v1:acct-1', 'not json');
    expect(createCodexCreditConsumptionStore(storage).get('acct-1')).toBeNull();
  });

  it('still records in memory when storage throws', () => {
    const throwing = createMemoryStorage();
    throwing.setItem = vi.fn(() => {
      throw new Error('QuotaExceededError');
    });
    throwing.getItem = vi.fn(() => {
      throw new Error('SecurityError');
    });

    const store = createCodexCreditConsumptionStore(throwing);
    expect(() => store.set('acct-1', { allowed: true, observedAtMs: 5 })).not.toThrow();
    expect(store.get('acct-1')).toEqual({ allowed: true, observedAtMs: 5 });
  });

  it('works without any storage available', () => {
    const store = createCodexCreditConsumptionStore(null);
    store.set('acct-1', { allowed: true, observedAtMs: 9 });
    expect(store.get('acct-1')).toEqual({ allowed: true, observedAtMs: 9 });
  });
});
