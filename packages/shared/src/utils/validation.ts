/**
 * Data validation, formatting, and sanitization utilities
 */

/**
 * Validates standard email address format
 */
export function isValidEmail(email: string): boolean {
  if (!email) return false;
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(email.trim());
}

/**
 * Validates web URL format (http / https)
 */
export function isValidUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates UUID v4 format
 */
export function isValidUuid(id: string): boolean {
  if (!id) return false;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(id.trim());
}

/**
 * Validates whether string is URL-safe slug
 */
export function isValidSlug(slug: string): boolean {
  if (!slug) return false;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/**
 * Converts any text into a clean URL-safe slug
 */
export function generateSlug(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacritics
    .replace(/[^a-z0-9]+/g, '-')     // replace non-alphanumeric with hyphens
    .replace(/^-+|-+$/g, '')         // trim leading/trailing hyphens
    .slice(0, 80);
}

/**
 * Truncates text safely with an ellipsis suffix
 */
export function truncate(text: string, maxLength: number, suffix = '...'): string {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.slice(0, Math.max(0, maxLength - suffix.length)).trimEnd() + suffix;
}

/**
 * Strips dangerous control characters and trims excess whitespace
 */
export function sanitizeText(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // remove ASCII control characters
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if a value is a finite, non-negative number
 */
export function isNonNegativeNumber(val: unknown): val is number {
  return typeof val === 'number' && !isNaN(val) && isFinite(val) && val >= 0;
}

/**
 * Formats a monetary amount into a localized currency string
 */
export function formatCurrency(
  amount: number,
  currency = 'USD',
  locale = 'en-US'
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(amount);
}

/**
 * Checks for missing required properties on an object
 */
export function validateRequired<T extends Record<string, unknown>>(
  data: Partial<T>,
  requiredKeys: (keyof T)[]
): { isValid: boolean; missing: (keyof T)[] } {
  const missing = requiredKeys.filter((key) => {
    const val = data[key];
    return val === undefined || val === null || val === '';
  });

  return {
    isValid: missing.length === 0,
    missing,
  };
}
