import { describe, expect, it } from 'vitest';
import {
  containsPIIPlaceholder,
  isValidLuhn,
  isValidThaiNationalId,
  maskPII,
  restorePII,
} from '../src/privacy.js';

function makeValidThaiId(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += (first12.charCodeAt(i) - 48) * (13 - i);
  }
  const check = (11 - (sum % 11)) % 10;
  return `${first12}${check}`;
}

describe('PII masking & validation', () => {
  it('validates Thai National ID mod-11 checksum', () => {
    const valid = makeValidThaiId('110070012345');
    expect(isValidThaiNationalId(valid)).toBe(true);
    const bad = `${valid.slice(0, 12)}${(Number(valid[12]) + 1) % 10}`;
    expect(isValidThaiNationalId(bad)).toBe(false);
    expect(isValidThaiNationalId('0123456789012')).toBe(false);
  });

  it('validates credit card Luhn checksum', () => {
    expect(isValidLuhn('4111 1111 1111 1111')).toBe(true);
    expect(isValidLuhn('4111 1111 1111 1112')).toBe(false);
  });

  it('masks and restores emails, Thai ID, phone, and API secrets losslessly', () => {
    const thaiId = makeValidThaiId('110070012345');
    const formattedId = `${thaiId[0]}-${thaiId.slice(1, 5)}-${thaiId.slice(5, 10)}-${thaiId.slice(10, 12)}-${thaiId[12]}`;
    const secret = 'sk-proj-1234567890abcdefghijklmnop';
    const original = `ติดต่อ test.user@example.com โทร 081-234-5678 บัตร ${formattedId} key=${secret}`;

    const { maskedText, map, count } = maskPII(original);
    expect(count).toBe(4);
    expect(maskedText).not.toContain('test.user@example.com');
    expect(maskedText).not.toContain('081-234-5678');
    expect(maskedText).not.toContain(formattedId);
    expect(maskedText).not.toContain(secret);
    expect(containsPIIPlaceholder(maskedText)).toBe(true);

    expect(restorePII(maskedText, map)).toBe(original);
  });
});
