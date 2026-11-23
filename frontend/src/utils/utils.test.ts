import { describe, expect, it } from 'vitest';
import { cn } from './cn';
import { initials } from './labels';
import { formatTimeRange, isTime24, toMinutes } from './time';

describe('time utils', () => {
  it('formats 24-hour ranges with an en dash', () => {
    expect(formatTimeRange('08:30', '10:00')).toBe('08:30 – 10:00');
  });

  it('validates HH:MM', () => {
    expect(isTime24('13:30')).toBe(true);
    expect(isTime24('8.30')).toBe(false);
    expect(isTime24('24:00')).toBe(false);
  });

  it('converts to minutes', () => {
    expect(toMinutes('13:30')).toBe(810);
    expect(toMinutes('bad')).toBeNaN();
  });
});

describe('initials', () => {
  it('skips honorifics', () => {
    expect(initials('Dr. Farhan Shaikh')).toBe('FS');
    expect(initials('Engr. Imran Chandio')).toBe('IC');
    expect(initials('Admin Office')).toBe('AO');
    expect(initials('Ayesha')).toBe('A');
  });
});

describe('cn', () => {
  it('joins truthy class names', () => {
    expect(cn('btn', false, 'pri', undefined, null, '')).toBe('btn pri');
  });
});
