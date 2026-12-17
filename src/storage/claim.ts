/** The part of the key-value store that claimOnce needs. */
export interface ClaimStore {
  set(key: string, value: unknown, options: { keyPolicy: 'FAIL_IF_EXISTS' }): Promise<void>;
  get(key: string): Promise<unknown>;
}

/**
 * Atomically claims a key: true for the first caller, false for anyone after. Used so that a
 * Jira event delivered twice, or retried after a timeout, cannot post the same comment twice.
 * A failed write that left no key behind is a real error and is rethrown.
 */
export async function claimOnce(store: ClaimStore, key: string, value: unknown): Promise<boolean> {
  try {
    await store.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
    return true;
  } catch (e) {
    if ((await store.get(key)) !== undefined) return false;
    throw e;
  }
}
