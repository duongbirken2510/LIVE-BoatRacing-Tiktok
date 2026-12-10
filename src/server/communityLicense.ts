/**
 * Cổng Kích Hoạt Bản Cộng Đồng Miễn Phí Vĩnh Viễn (0đ) & Đồng Bộ Lead CRM (Offline-Safe)
 * Dành cho Đua Ghe 34 Tỉnh Thành (appCode: "live-boat-racing" · Port 3010)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import {
  CRM_SYNC_TIMEOUT_MS,
  CRM_WEBHOOK_BASE_URL,
  VN_PHONE_FAKE_LIST,
  VN_PHONE_PREFIX_RE,
  VN_PHONE_REPEAT_7_RE,
  ZALO_COMMUNITY_GROUP_URL,
  normalizeVnPhoneInput,
  sanitizeTiktokHandle,
  validateVnZaloPhone,
  type PhoneValidationResult,
} from '../live/phoneValidator.js';

export {
  CRM_SYNC_TIMEOUT_MS,
  CRM_WEBHOOK_BASE_URL,
  VN_PHONE_FAKE_LIST,
  VN_PHONE_PREFIX_RE,
  VN_PHONE_REPEAT_7_RE,
  ZALO_COMMUNITY_GROUP_URL,
  normalizeVnPhoneInput,
  sanitizeTiktokHandle,
  validateVnZaloPhone,
  type PhoneValidationResult,
};

export const COMMUNITY_APP_CODE = 'live-boat-racing';
export const COMMUNITY_APP_NAME = 'Đua Ghe 34 Tỉnh Thành';

export interface CommunityLicenseRecord {
  activated: boolean;
  tier: 'FREE_COMMUNITY_FOREVER';
  appCode: string;
  phone: string;
  tiktok: string;
  hwid: string;
  platform: 'win' | 'mac' | 'android' | 'linux';
  licenseCode: string;
  activatedAt: string;
  synced: boolean;
  syncedAt?: string;
}

export interface SharedCommunityUserDraft {
  phone: string;
  tiktok: string;
  updatedAt: string;
  lastApp?: string;
}

export function detectPlatformTag(): 'win' | 'mac' | 'linux' {
  if (process.platform === 'win32') return 'win';
  if (process.platform === 'darwin') return 'mac';
  return 'linux';
}

let cachedHwid: string | null = null;

export function getDeviceHwid(): string {
  if (cachedHwid) return cachedHwid;
  let rawId = '';
  try {
    if (process.platform === 'win32') {
      const out = execSync(
        'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
        { encoding: 'utf8', timeout: 2500, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const m = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
      if (m?.[1]) rawId = m[1].trim();
    } else if (process.platform === 'darwin') {
      const out = execSync(
        'ioreg -rd1 -c IOPlatformExpertDevice | grep IOPlatformUUID',
        { encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const m = out.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/i);
      if (m?.[1]) rawId = m[1].trim();
    }
  } catch {}

  if (!rawId) {
    const nets = os.networkInterfaces();
    let firstMac = '';
    for (const list of Object.values(nets)) {
      if (!list) continue;
      for (const item of list) {
        if (!item.internal && item.mac && item.mac !== '00:00:00:00:00:00') {
          firstMac = item.mac;
          break;
        }
      }
      if (firstMac) break;
    }
    rawId = `${os.hostname()}|${os.platform()}|${os.arch()}|${firstMac}`;
  }

  const hash = crypto.createHash('sha256').update(`birken:${rawId}`).digest('hex').slice(0, 16).toUpperCase();
  const prefix = process.platform === 'win32' ? 'WIN' : process.platform === 'darwin' ? 'MAC' : 'LNX';
  cachedHwid = `${prefix}-${hash}`;
  return cachedHwid;
}

export function getSharedCommunityUserPath(): string {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'BirkenShared', 'community-user.json');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'BirkenShared', 'community-user.json');
  }
  return path.join(os.homedir(), '.config', 'BirkenShared', 'community-user.json');
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const json = JSON.stringify(data, null, 2);
  const tmp = `${filePath}.tmp`;
  try {
    fs.writeFileSync(tmp, json, 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {
    fs.writeFileSync(filePath, json, 'utf8');
  }
}

export function readSharedCommunityDraft(): SharedCommunityUserDraft | null {
  try {
    const p = getSharedCommunityUserPath();
    if (!fs.existsSync(p)) return null;
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    const check = validateVnZaloPhone(String(parsed?.phone || ''));
    if (!check.valid) return null;
    return {
      phone: check.cleanPhone,
      tiktok: sanitizeTiktokHandle(parsed?.tiktok),
      updatedAt: String(parsed?.updatedAt || ''),
      lastApp: typeof parsed?.lastApp === 'string' ? parsed.lastApp : undefined,
    };
  } catch {
    return null;
  }
}

export function saveSharedCommunityDraft(phone: string, tiktok: string): void {
  try {
    const p = getSharedCommunityUserPath();
    writeJsonAtomic(p, {
      phone,
      tiktok,
      lastApp: COMMUNITY_APP_CODE,
      updatedAt: new Date().toISOString(),
    });
  } catch {}
}

export function makeLocalCommunityLicenseCode(phone: string, hwid: string): string {
  const sig = crypto
    .createHash('sha256')
    .update(`FREE_COMMUNITY|${COMMUNITY_APP_CODE}|${phone}|${hwid}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `FREE-${COMMUNITY_APP_CODE.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)}-${sig}`;
}

export function createCommunityLicenseManager(dataDir: string) {
  const licensePath = path.join(dataDir, 'free-community-license.json');

  function loadLicense(): CommunityLicenseRecord | null {
    try {
      if (!fs.existsSync(licensePath)) return null;
      const raw = JSON.parse(fs.readFileSync(licensePath, 'utf8'));
      if (!raw || raw.activated !== true) return null;
      const phoneCheck = validateVnZaloPhone(String(raw.phone || ''));
      if (!phoneCheck.valid) return null;
      return {
        activated: true,
        tier: 'FREE_COMMUNITY_FOREVER',
        appCode: String(raw.appCode || COMMUNITY_APP_CODE),
        phone: phoneCheck.cleanPhone,
        tiktok: sanitizeTiktokHandle(raw.tiktok),
        hwid: String(raw.hwid || getDeviceHwid()),
        platform: (raw.platform as CommunityLicenseRecord['platform']) || detectPlatformTag(),
        licenseCode: String(raw.licenseCode || makeLocalCommunityLicenseCode(phoneCheck.cleanPhone, getDeviceHwid())),
        activatedAt: String(raw.activatedAt || new Date().toISOString()),
        synced: Boolean(raw.synced),
        syncedAt: typeof raw.syncedAt === 'string' ? raw.syncedAt : undefined,
      };
    } catch {
      return null;
    }
  }

  function saveLicense(record: CommunityLicenseRecord): void {
    writeJsonAtomic(licensePath, record);
  }

  function isActivated(): boolean {
    return Boolean(loadLicense()?.activated);
  }

  function getStatusPayload() {
    const license = loadLicense();
    const sharedDraft = !license ? readSharedCommunityDraft() : null;
    return {
      ok: true,
      activated: Boolean(license?.activated),
      appCode: COMMUNITY_APP_CODE,
      appName: COMMUNITY_APP_NAME,
      hwid: getDeviceHwid(),
      platform: detectPlatformTag(),
      zaloGroupUrl: ZALO_COMMUNITY_GROUP_URL,
      license: license
        ? {
            phone: license.phone,
            tiktok: license.tiktok,
            licenseCode: license.licenseCode,
            activatedAt: license.activatedAt,
            synced: license.synced,
          }
        : null,
      prefill: sharedDraft
        ? {
            phone: sharedDraft.phone,
            tiktok: sharedDraft.tiktok,
          }
        : null,
    };
  }

  async function callCrmRegisterFreeCommunity(params: {
    phone: string;
    tiktok: string;
    hwid: string;
    platform: 'win' | 'mac' | 'linux';
  }): Promise<{ ok: boolean; invalidPhone?: boolean; error?: string; synced: boolean; licenseCode?: string }> {
    const qs = new URLSearchParams({
      action: 'register_free_community',
      app: COMMUNITY_APP_CODE,
      app_name: COMMUNITY_APP_NAME,
      hwid: params.hwid,
      phone: params.phone,
      platform: params.platform,
    });
    if (params.tiktok) qs.set('tiktok', params.tiktok);

    const url = `${CRM_WEBHOOK_BASE_URL}?${qs.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CRM_SYNC_TIMEOUT_MS);
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) {
        return { ok: true, synced: false };
      }
      const data: any = await resp.json().catch(() => null);
      if (data?.invalidPhone === true) {
        return {
          ok: false,
          invalidPhone: true,
          synced: false,
          error:
            typeof data.error === 'string' && data.error.trim()
              ? data.error.trim()
              : 'Số điện thoại Zalo không hợp lệ. Vui lòng nhập đúng SĐT Zalo thật gồm 10 chữ số.',
        };
      }
      const serverCode =
        typeof data?.licenseCode === 'string' && data.licenseCode.trim()
          ? data.licenseCode.trim()
          : typeof data?.key === 'string' && data.key.trim()
            ? data.key.trim()
            : undefined;
      return {
        ok: true,
        synced: Boolean(data && data.ok !== false),
        licenseCode: serverCode,
      };
    } catch {
      clearTimeout(timer);
      // Offline-Safe: mất mạng hoặc timeout 4500ms -> vẫn cấp quyền local và tự đồng bộ bù ngầm ở lần mở sau
      return { ok: true, synced: false };
    }
  }

  async function activateWithPhone(rawPhone: string, rawTiktok?: string) {
    const check = validateVnZaloPhone(rawPhone);
    if (!check.valid) {
      return {
        ok: false,
        invalidPhone: true,
        error: check.error || 'Số điện thoại Zalo không hợp lệ.',
      };
    }

    const tiktok = sanitizeTiktokHandle(rawTiktok);
    const hwid = getDeviceHwid();
    const platform = detectPlatformTag();

    const crmRes = await callCrmRegisterFreeCommunity({
      phone: check.cleanPhone,
      tiktok,
      hwid,
      platform,
    });

    if (crmRes.invalidPhone) {
      return {
        ok: false,
        invalidPhone: true,
        error: crmRes.error || 'Số điện thoại Zalo không hợp lệ.',
      };
    }

    const nowIso = new Date().toISOString();
    const record: CommunityLicenseRecord = {
      activated: true,
      tier: 'FREE_COMMUNITY_FOREVER',
      appCode: COMMUNITY_APP_CODE,
      phone: check.cleanPhone,
      tiktok,
      hwid,
      platform,
      licenseCode: crmRes.licenseCode || makeLocalCommunityLicenseCode(check.cleanPhone, hwid),
      activatedAt: nowIso,
      synced: crmRes.synced,
      ...(crmRes.synced ? { syncedAt: nowIso } : {}),
    };

    saveLicense(record);
    saveSharedCommunityDraft(record.phone, record.tiktok);

    return {
      ok: true,
      activated: true,
      synced: record.synced,
      zaloGroupUrl: ZALO_COMMUNITY_GROUP_URL,
      license: {
        phone: record.phone,
        tiktok: record.tiktok,
        licenseCode: record.licenseCode,
        activatedAt: record.activatedAt,
        synced: record.synced,
      },
    };
  }

  async function retryPendingSyncIfNeeded(): Promise<void> {
    const existing = loadLicense();
    if (!existing || !existing.activated || existing.synced) return;
    const platform = existing.platform === 'mac' ? 'mac' : existing.platform === 'linux' ? 'linux' : 'win';
    const crmRes = await callCrmRegisterFreeCommunity({
      phone: existing.phone,
      tiktok: existing.tiktok,
      hwid: existing.hwid || getDeviceHwid(),
      platform,
    });
    if (crmRes.ok && crmRes.synced) {
      saveLicense({
        ...existing,
        licenseCode: crmRes.licenseCode || existing.licenseCode,
        synced: true,
        syncedAt: new Date().toISOString(),
      });
    }
  }

  return {
    licensePath,
    loadLicense,
    isActivated,
    getStatusPayload,
    activateWithPhone,
    retryPendingSyncIfNeeded,
  };
}
