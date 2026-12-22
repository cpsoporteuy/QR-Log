export type ThemeMode = 'light' | 'dark' | 'system';

export type CameraPreference = 'environment' | 'user' | string;

export interface QrSettings {
  cameraPreference: CameraPreference;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  autoCopy: boolean;
  continuousScan: boolean;
  autoRotate: boolean;
  securityWarnings: boolean;
  saveHistory: boolean;
  theme: ThemeMode;
}

export type QrKind =
  | 'url'
  | 'email'
  | 'phone'
  | 'sms'
  | 'wifi'
  | 'geo'
  | 'vcard'
  | 'text'
  | 'unsafe';

export interface SecurityNotice {
  level: 'safe' | 'warning' | 'danger';
  title: string;
  detail: string;
}

export type SafetyVerdict = 'safe' | 'warning' | 'danger' | 'unknown';
export type SafetySourceStatus = 'clean' | 'flagged' | 'unavailable';

export interface CheckedSafetySource {
  id: 'cloudflare' | 'openphish';
  name: string;
  status: SafetySourceStatus;
  detail: string;
}

export interface UrlSafetyReport {
  verdict: SafetyVerdict;
  summary: string;
  checkedSources: CheckedSafetySource[];
  warnings: SecurityNotice[];
  checkedAt: number;
}

export interface WifiDetails {
  ssid: string;
  password: string;
  security: string;
  hidden: boolean;
}

export interface VCardDetails {
  fullName: string;
  organization: string;
  phone: string;
  email: string;
  url: string;
}

export interface ParsedQr {
  raw: string;
  kind: QrKind;
  kindLabel: string;
  title: string;
  subtitle: string;
  displayTarget: string;
  openHref: string | null;
  openLabel: string | null;
  protocol: string | null;
  hostname: string | null;
  pathname: string | null;
  queryParams: Array<{ key: string; value: string }>;
  securityNotices: SecurityNotice[];
  wifi?: WifiDetails;
  vcard?: VCardDetails;
  emailTo?: string;
  emailSubject?: string;
  emailBody?: string;
  smsNumber?: string;
  smsBody?: string;
  phoneNumber?: string;
  geoCoords?: string;
}

export interface ScanHistoryItem {
  id: string;
  raw: string;
  timestamp: number;
  source: 'camera' | 'image';
}

export const DEFAULT_SETTINGS: QrSettings = {
  cameraPreference: 'environment',
  soundEnabled: true,
  vibrationEnabled: true,
  autoCopy: false,
  continuousScan: false,
  autoRotate: true,
  securityWarnings: true,
  saveHistory: true,
  theme: 'system',
};
