import type { OperatingHours, OperatingHourSlot } from '../types/business.types.js';

/**
 * Returns an ISO 8601 string from a Date, string, or number.
 */
export function formatIsoTimestamp(date: Date | string | number = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/**
 * Formats time for end-user display (e.g. "14:30" or "2:30 PM")
 */
export function formatDisplayTime(
  date: Date | string | number,
  timezone = 'UTC',
  locale = 'en-US'
): string {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone,
  }).format(d);
}

/**
 * Formats date for end-user display (e.g. "Nov 15, 2026")
 */
export function formatDisplayDate(
  date: Date | string | number,
  timezone = 'UTC',
  locale = 'en-US'
): string {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: timezone,
  }).format(d);
}

/**
 * Formats full date and time for end-user display
 */
export function formatDateTime(
  date: Date | string | number,
  timezone = 'UTC',
  locale = 'en-US'
): string {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone,
  }).format(d);
}

/**
 * Formats relative time elapsed (e.g., "just now", "5m ago", "2h ago", "3d ago")
 */
export function timeAgo(date: Date | string | number): string {
  const d = date instanceof Date ? date : new Date(date);
  const now = Date.now();
  const diffMs = now - d.getTime();

  if (diffMs < 0) return 'in the future';
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 4) return `${diffWeeks}w ago`;
  return formatDisplayDate(d);
}

/**
 * Parses "HH:mm" time string into minutes from midnight.
 */
export function timeStringToMinutes(timeStr: string): number {
  const [hoursStr, minutesStr] = timeStr.split(':');
  const hours = parseInt(hoursStr ?? '0', 10);
  const minutes = parseInt(minutesStr ?? '0', 10);
  return hours * 60 + minutes;
}

/**
 * Checks whether a given timestamp falls within business operating hours.
 */
export function isWithinOperatingHours(
  operatingHours?: OperatingHours | null,
  targetDate: Date = new Date()
): boolean {
  if (!operatingHours || !operatingHours.schedule || operatingHours.schedule.length === 0) {
    // If no operating hours configured, default to open 24/7
    return true;
  }

  const tz = operatingHours.timezone || 'UTC';

  // Format target date into local time components according to the business timezone
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });

  const parts = formatter.formatToParts(targetDate);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = parseInt(getPart('hour'), 10);
  const minute = parseInt(getPart('minute'), 10);
  const dateStr = `${year}-${month}-${day}`;

  // Check holiday closures
  if (operatingHours.holidays && operatingHours.holidays.length > 0) {
    const holiday = operatingHours.holidays.find((h) => h.date === dateStr);
    if (holiday) {
      if (holiday.isFullDay) {
        return false;
      }
      if (holiday.slots && holiday.slots.length > 0) {
        const currentMinutes = hour * 60 + minute;
        return isMinutesWithinSlots(currentMinutes, holiday.slots);
      }
      return false;
    }
  }

  // Get day of week (0 = Sunday ... 6 = Saturday)
  // Calculate based on formatted parts
  const localDateObj = new Date(Date.UTC(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10)));
  const dayOfWeek = localDateObj.getUTCDay();

  const daySchedule = operatingHours.schedule.find((s) => s.day === dayOfWeek);
  if (!daySchedule || !daySchedule.isOpen || !daySchedule.slots || daySchedule.slots.length === 0) {
    return false;
  }

  const currentMinutes = hour * 60 + minute;
  return isMinutesWithinSlots(currentMinutes, daySchedule.slots);
}

function isMinutesWithinSlots(minutes: number, slots: OperatingHourSlot[]): boolean {
  return slots.some((slot) => {
    const openMin = timeStringToMinutes(slot.open);
    const closeMin = timeStringToMinutes(slot.close);
    return minutes >= openMin && minutes < closeMin;
  });
}
