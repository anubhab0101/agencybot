/**
 * Phone number sanitization, validation, and formatting utilities
 */

/**
 * Strips all formatting characters (spaces, dashes, parentheses, dots) leaving only digits and optional leading +
 */
export function sanitizePhoneNumber(phone: string): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digitsOnly = trimmed.replace(/\D/g, '');
  return hasLeadingPlus ? `+${digitsOnly}` : digitsOnly;
}

/**
 * Validates whether a phone number matches standard E.164 format (+ followed by 1-15 digits, first non-zero)
 */
export function isValidE164(phone: string): boolean {
  if (!phone) return false;
  return /^\+[1-9]\d{6,14}$/.test(phone.trim());
}

/**
 * Normalizes any phone number into canonical E.164 format (+[country][national])
 * If input lacks leading +, defaultCountryCode is prepended.
 */
export function formatE164(phone: string, defaultCountryCode = '1'): string {
  if (!phone) return '';
  let clean = phone.trim().replace(/[^\d+]/g, '');

  if (clean.startsWith('+')) {
    return clean;
  }

  // Handle leading 00 (international prefix replacement for +)
  if (clean.startsWith('00')) {
    return `+${clean.slice(2)}`;
  }

  // Strip leading zero if present for local numbers
  if (clean.startsWith('0')) {
    clean = clean.slice(1);
  }

  const cleanCountry = defaultCountryCode.replace(/\D/g, '');
  return `+${cleanCountry}${clean}`;
}

/**
 * Formats a phone number for Evolution / Baileys WhatsApp JID format
 * e.g. "+1 (555) 123-4567" -> "15551234567@s.whatsapp.net"
 */
export function formatWhatsAppJid(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return `${digits}@s.whatsapp.net`;
}

/**
 * Extracts normalized digits or phone from a WhatsApp JID
 * e.g. "15551234567@s.whatsapp.net" -> "+15551234567"
 */
export function extractPhoneFromJid(jid: string): string {
  if (!jid) return '';
  const digits = jid.split('@')[0]?.replace(/\D/g, '') ?? '';
  return digits ? `+${digits}` : '';
}
