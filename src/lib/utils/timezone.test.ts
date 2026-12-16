import {describe, it, expect} from 'vitest';

import {formatKyivTime} from './timezone';

describe('Timezone utilities', () => {
  it('converts UTC Date to Kyiv Date correctly', () => {
    // 15:00 UTC -> 18:00 Kyiv (in July)
    const utcInput = new Date('2026-07-29T15:00:00.000Z');

    const formatted = formatKyivTime(utcInput, 'yyyy-MM-dd HH:mm');
    expect(formatted).toBe('2026-07-29 18:00');
  });

  it('formats dates in Kyiv timezone correctly', () => {
    // Winter time (EET) in Kyiv -> UTC+2
    const utcWinterInput = new Date('2026-01-15T15:00:00.000Z');
    const formatted = formatKyivTime(utcWinterInput, 'HH:mm');
    // 15:00 + 2 hours = 17:00
    expect(formatted).toBe('17:00');
  });
});
