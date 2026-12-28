export interface MaskResult {
  maskedText: string;
  map: Map<string, string>;
  count: number;
}

const PLACEHOLDER_RE = /\[\[PII_[A-Z_]+_\d+\]\]/g;

/**
 * Validates credit card numbers using the Luhn checksum algorithm.
 */
export function isValidLuhn(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = digits.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Validates a 13-digit Thai National ID using the official mod-11 checksum.
 */
export function isValidThaiNationalId(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 13) return false;
  if (digits.startsWith('0')) return false;

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += (digits.charCodeAt(i) - 48) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === digits.charCodeAt(12) - 48;
}

const PII_PATTERNS: Array<{
  type: string;
  regex: RegExp;
  validate?: (match: string) => boolean;
}> = [
  {
    // API keys, bearer tokens, GitHub tokens, Google AI keys, OpenAI/OpenRouter keys
    type: 'SECRET',
    regex:
      /\b(?:Bearer\s+[A-Za-z0-9\-._~+/]+=*|sk-(?:proj-|or-v1-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,})/g,
  },
  {
    type: 'EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    type: 'CARD',
    regex: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
    validate: isValidLuhn,
  },
  {
    type: 'THAI_ID',
    regex: /(?<!\d)[1-8](?:-\d{4}-\d{5}-\d{2}-\d|\d{12})(?!\d)/g,
    validate: isValidThaiNationalId,
  },
  {
    // Thai mobile (+66 / 06 / 08 / 09), Bangkok landline (02), and general +intl numbers
    type: 'PHONE',
    regex:
      /(?<!\d)(?:\+66[-.\s]?(?:[689]\d|\d)[-.\s]?\d{3}[-.\s]?\d{4}|0[689]\d[-.\s]?\d{3}[-.\s]?\d{4}|02[-.\s]?\d{3}[-.\s]?\d{4})(?!\d)/g,
  },
];

/**
 * Masks sensitive PII tokens locally before any text leaves the user's device.
 */
export function maskPII(text: string): MaskResult {
  const map = new Map<string, string>();
  const reverse = new Map<string, string>();
  const counters = new Map<string, number>();

  let maskedText = text;
  let totalCount = 0;

  for (const pattern of PII_PATTERNS) {
    pattern.regex.lastIndex = 0;
    maskedText = maskedText.replace(pattern.regex, (match) => {
      // Never re-mask an existing placeholder
      if (match.startsWith('[[PII_')) return match;
      if (pattern.validate && !pattern.validate(match)) return match;

      const existing = reverse.get(match);
      if (existing) {
        totalCount++;
        return existing;
      }

      const nextIndex = (counters.get(pattern.type) ?? 0) + 1;
      counters.set(pattern.type, nextIndex);
      const placeholder = `[[PII_${pattern.type}_${nextIndex}]]`;
      map.set(placeholder, match);
      reverse.set(match, placeholder);
      totalCount++;
      return placeholder;
    });
  }

  return { maskedText, map, count: totalCount };
}

/**
 * Restores masked PII placeholders back to their original values.
 */
export function restorePII(text: string, map: Map<string, string>): string {
  if (map.size === 0) return text;
  let restored = text;
  for (const [placeholder, original] of map.entries()) {
    restored = restored.split(placeholder).join(original);
  }
  return restored;
}

export function containsPIIPlaceholder(text: string): boolean {
  PLACEHOLDER_RE.lastIndex = 0;
  return PLACEHOLDER_RE.test(text);
}
