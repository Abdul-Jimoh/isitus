import { describe, expect, it } from 'vitest';
import { writeIfChanged } from '../../src/storage/write-if-changed';

function store<T>(initial?: T) {
  let value = initial;
  let writes = 0;
  return {
    read: async () => value,
    write: async (v: T) => {
      value = v;
      writes += 1;
    },
    get writes() {
      return writes;
    },
  };
}

describe('writeIfChanged', () => {
  it('writes when nothing is stored', async () => {
    const s = store<number[]>();
    expect(await writeIfChanged(s.read, s.write, [1])).toBe(true);
    expect(s.writes).toBe(1);
  });

  it('skips a write when the stored value is the same', async () => {
    const s = store({ a: 1, b: [2, 3] });
    expect(await writeIfChanged(s.read, s.write, { a: 1, b: [2, 3] })).toBe(false);
    expect(s.writes).toBe(0);
  });

  it('writes when the value changed', async () => {
    const s = store({ a: 1 });
    expect(await writeIfChanged(s.read, s.write, { a: 2 })).toBe(true);
    expect(s.writes).toBe(1);
  });
});
