import { describe, expect, it } from 'vitest';
import { lastPostedVerdict, shouldPost } from '../../src/incident/posting';

describe('shouldPost', () => {
  it('posts on first, never on never', () => {
    expect(shouldPost('first', 'partial', 'partial')).toBe(true);
    expect(shouldPost('never', null, 'likely-upstream')).toBe(false);
  });

  it('compares if-changed with the last posted verdict, not the last stored one', () => {
    expect(shouldPost('if-changed', 'partial', 'partial')).toBe(false);
    expect(shouldPost('if-changed', 'partial', 'no-vendor-issue')).toBe(true);
    expect(shouldPost('if-changed', null, 'partial')).toBe(true);
  });
});

describe('lastPostedVerdict', () => {
  it('ignores verdicts stored by a Rovo lookup that posted nothing', () => {
    expect(lastPostedVerdict({ verdict: 'no-vendor-issue', commentId: '10', postedVerdict: 'partial' })).toBe('partial');
    expect(lastPostedVerdict({ verdict: 'partial', commentId: null, postedVerdict: null })).toBeNull();
  });

  it('reads records saved before postedVerdict existed', () => {
    expect(lastPostedVerdict({ verdict: 'partial', commentId: '10' })).toBe('partial');
    expect(lastPostedVerdict({ verdict: 'partial', commentId: null })).toBeNull();
    expect(lastPostedVerdict(undefined)).toBeNull();
  });
});
