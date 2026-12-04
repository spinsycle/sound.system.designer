// The 3D camera follows a big change of size within one view (a starting point loaded), and ignores small edits.
import { describe, expect, it } from 'vitest';
import { sizeJumped } from '../src/Scene3D';

describe('3D reframing', () => {
  it('follows a jump either way, not an edit', () => {
    expect(sizeJumped(0.32, 1)).toBe(true);
    expect(sizeJumped(1, 0.32)).toBe(true);
    expect(sizeJumped(1, 1)).toBe(false);
    expect(sizeJumped(1, 1.4)).toBe(false);
    expect(sizeJumped(1, 0.7)).toBe(false);
  });
});
