import type { BusinessStatus, DayOfWeek, PolicyType } from '../constants/index.js';

export interface OperatingHourSlot {
  open: string;  // e.g. "09:00"
  close: string; // e.g. "18:00"
}

export interface OperatingDayHours {
  day: DayOfWeek | number; // 0 (Sunday) - 6 (Saturday)
  isOpen: boolean;
  slots: OperatingHourSlot[];
}

export interface HolidayClosure {
  date: string; // YYYY-MM-DD
  name: string;
  isFullDay: boolean;
  slots?: OperatingHourSlot[];
}

export interface OperatingHours {
  timezone: string;
  schedule: OperatingDayHours[];
  holidays?: HolidayClosure[];
}

export interface BusinessPolicy {
  id: string;
  businessId: string;
  title: string;
  type: PolicyType;
  content: string;
  isActive: boolean;
  effectiveDate?: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface SocialLink {
  platform: 'INSTAGRAM' | 'FACEBOOK' | 'TWITTER' | 'TIKTOK' | 'LINKEDIN' | 'WEBSITE' | 'OTHER';
  url: string;
}

export interface BusinessProfile {
  industry?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  zipCode?: string;
  taxId?: string;
  socialLinks?: SocialLink[];
  toneOfVoice?: 'FORMAL' | 'FRIENDLY' | 'CASUAL' | 'EMPATHETIC' | 'ENTHUSIASTIC' | string;
  defaultLanguage?: string;
  supportedLanguages?: string[];
  fallbackMessage?: string;
  offHoursMessage?: string;
  welcomeMessage?: string;
  humanTakeoverNotice?: string;
  businessGoals?: string[];
}

export interface BusinessSettings {
  autoReply: boolean;
  enableAiResponse: boolean;
  requireAgentApproval: boolean;
  maxResponseDelaySeconds: number;
  notificationEmail?: string;
  notificationPhone?: string;
}

export interface Business {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone?: string;
  website?: string;
  logoUrl?: string;
  timezone: string;
  currency: string;
  locale: string;
  status: BusinessStatus;
  ownerId: string;
  profile?: BusinessProfile;
  operatingHours?: OperatingHours;
  policies?: BusinessPolicy[];
  settings?: BusinessSettings;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface CreateBusinessInput {
  name: string;
  slug?: string;
  email: string;
  phone?: string;
  website?: string;
  timezone?: string;
  currency?: string;
  locale?: string;
  profile?: BusinessProfile;
  operatingHours?: OperatingHours;
}

export interface UpdateBusinessInput {
  name?: string;
  slug?: string;
  email?: string;
  phone?: string;
  website?: string;
  logoUrl?: string;
  timezone?: string;
  currency?: string;
  locale?: string;
  status?: BusinessStatus;
  profile?: Partial<BusinessProfile>;
  operatingHours?: OperatingHours;
  settings?: Partial<BusinessSettings>;
}
