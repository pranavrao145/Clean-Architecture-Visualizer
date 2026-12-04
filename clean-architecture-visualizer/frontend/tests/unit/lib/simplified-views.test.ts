import { describe, expect, it } from 'vitest';
import {
  SIMPLIFIED_VIEW_SPECS,
  simplifiedViewSpec,
} from '@/lib/simplified-views';

describe('simplifiedViewSpec', () => {
  it('returns the spec for a known view', () => {
    expect(simplifiedViewSpec('circle')).toBe(SIMPLIFIED_VIEW_SPECS.circle);
  });

  it('returns undefined when there is no view', () => {
    expect(simplifiedViewSpec(undefined)).toBeUndefined();
  });
});
