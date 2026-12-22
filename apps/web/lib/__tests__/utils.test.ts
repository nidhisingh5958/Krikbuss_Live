import { describe, expect, it } from 'vitest';
import { cn } from '../cn';

describe('web utility helpers', () => {
  it('merges truthy class names and omits falsy values', () => {
    expect(cn('px-4', false, null, undefined, 'py-2')).toBe('px-4 py-2');
  });
});
