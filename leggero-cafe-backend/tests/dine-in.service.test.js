import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isWithinDineInSessionWindow } from '../src/services/dine-in.service.js';

describe('dine-in table session window', () => {
  it('allows ordering before the three-hour expiry', () => {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const openedAt = new Date(now - (3 * 60 * 60 * 1000) + 1).toISOString();
    assert.equal(isWithinDineInSessionWindow(openedAt, now), true);
  });

  it('rejects ordering at or after three hours and rejects future or invalid times', () => {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const expiredAt = new Date(now - 3 * 60 * 60 * 1000).toISOString();
    const futureAt = new Date(now + 1).toISOString();
    assert.equal(isWithinDineInSessionWindow(expiredAt, now), false);
    assert.equal(isWithinDineInSessionWindow(futureAt, now), false);
    assert.equal(isWithinDineInSessionWindow('invalid-date', now), false);
  });
});
