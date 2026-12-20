import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { internalComment } from '../../src/jira/comment';

const SRC = new URL('../../src/', import.meta.url);

describe('internalComment', () => {
  it('marks the comment as internal, so customers never see service names or vendor findings', () => {
    expect(internalComment({ type: 'doc' })).toEqual({
      body: { type: 'doc' },
      properties: [{ key: 'sd.public.comment', value: { internal: true } }],
    });
  });

  it('is used by every place that posts a comment', () => {
    const posting = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts'))
      .map((f) => ({ f, text: readFileSync(new URL(f, SRC), 'utf8') }))
      .filter(({ text }) => /\/comment`, \{\s*method: 'POST'/.test(text));
    expect(posting.map(({ f }) => f).sort()).toEqual(['handlers/rovo.ts', 'incident/run.ts']);
    for (const { f, text } of posting) expect(text, f).toContain('JSON.stringify(internalComment(');
  });
});
