import type { User } from 'firebase/auth';
import {
  ADMIN_QR_PREFIX,
  DOCTOR_QR_PREFIX,
  MAX_AVATAR_BASE64_CHARS,
  MAX_BASE64_CHARS,
  MAX_IMAGE_DIMENSION,
  MAX_SEARCH_TOKENS,
  OWNER_EMAIL,
  VISITOR_QR_PREFIX,
  WORKSTATION_QR_PREFIX,
  type FirestoreTimestamp,
  type LabResult,
  type ParsedScanPayload,
  type PatientGroup,
} from '../types';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function isVerifiedOwner(user: User | null | undefined): boolean {
  if (!user) return false;
  return (user.email || '').trim().toLowerCase() === OWNER_EMAIL && user.emailVerified === true;
}

export function generateCode(length = 8): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return code;
}

export function cleanCodeInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function formatVisitorPayload(joinCode: string): string {
  return `${VISITOR_QR_PREFIX}${joinCode.trim().toUpperCase()}`;
}

export function formatAdminPayload(inviteCode: string): string {
  return `${ADMIN_QR_PREFIX}${inviteCode.trim().toUpperCase()}`;
}

export function formatDoctorPayload(inviteCode: string): string {
  return `${DOCTOR_QR_PREFIX}${inviteCode.trim().toUpperCase()}`;
}

export function formatWorkstationPayload(inviteCode: string): string {
  return `${WORKSTATION_QR_PREFIX}${inviteCode.trim().toUpperCase()}`;
}

export function cleanUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 32);
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9._-]{2,32})/g) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const u = raw.slice(1).toLowerCase();
    if (!seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

export function sortResultsNewestFirst(results: LabResult[]): LabResult[] {
  return [...results].sort((a, b) => {
    const dCmp = (b.testDate || '').localeCompare(a.testDate || '');
    if (dCmp !== 0) return dCmp;
    return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
  });
}

export function groupResultsByPatient(results: LabResult[]): PatientGroup[] {
  const map = new Map<string, LabResult[]>();
  for (const r of results) {
    const fileKey = (r.fileNumberLower || r.fileNumber.trim().toLowerCase()).trim();
    const nameKey = (r.patientNameLower || r.patientName.trim().toLowerCase()).trim();
    const key = fileKey ? `f:${fileKey}` : nameKey ? `n:${nameKey}` : `id:${r.id}`;
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  const groups: PatientGroup[] = [];
  for (const [key, list] of map.entries()) {
    const sorted = sortResultsNewestFirst(list);
    const latest = sorted[0];
    groups.push({
      fileNumber: latest.fileNumber,
      fileNumberLower: latest.fileNumberLower || latest.fileNumber.toLowerCase() || key,
      patientName: latest.patientName,
      patientNameLower: latest.patientNameLower || latest.patientName.toLowerCase(),
      visits: sorted,
      latest,
    });
  }
  return groups.sort((a, b) => {
    const dCmp = (b.latest.testDate || '').localeCompare(a.latest.testDate || '');
    if (dCmp !== 0) return dCmp;
    return getTimestampMillis(b.latest.createdAt) - getTimestampMillis(a.latest.createdAt);
  });
}

export function parseLabPassPayload(raw: string): ParsedScanPayload {
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (upper.startsWith(VISITOR_QR_PREFIX)) {
    return {
      type: 'visitor',
      code: cleanCodeInput(trimmed.slice(VISITOR_QR_PREFIX.length)),
      raw: trimmed,
    };
  }
  if (upper.startsWith(ADMIN_QR_PREFIX)) {
    return {
      type: 'admin',
      code: cleanCodeInput(trimmed.slice(ADMIN_QR_PREFIX.length)),
      raw: trimmed,
    };
  }
  if (upper.startsWith(DOCTOR_QR_PREFIX)) {
    return {
      type: 'doctor',
      code: cleanCodeInput(trimmed.slice(DOCTOR_QR_PREFIX.length)),
      raw: trimmed,
    };
  }
  if (upper.startsWith(WORKSTATION_QR_PREFIX)) {
    return {
      type: 'workstation',
      code: cleanCodeInput(trimmed.slice(WORKSTATION_QR_PREFIX.length)),
      raw: trimmed,
    };
  }
  return {
    type: 'unknown',
    code: cleanCodeInput(trimmed),
    raw: trimmed,
  };
}

export function normalizeSearchQuery(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Generates 1..24 lowercase tokens for Firestore array-contains queries.
 * Prioritizes exact full terms, stripped file numbers, individual words, and
 * leading prefixes so partial searches match cleanly on both Android and Web.
 */
export function buildSearchTokens(fileNumber: string, patientName: string): string[] {
  const tokens: string[] = [];
  const seen = new Set<string>();

  const add = (value: string) => {
    const clean = value.trim().toLowerCase();
    if (!clean || clean.length > 64 || seen.has(clean)) return;
    if (tokens.length >= MAX_SEARCH_TOKENS) return;
    seen.add(clean);
    tokens.push(clean);
  };

  const fileLower = fileNumber.trim().toLowerCase();
  const fileCompact = fileLower.replace(/[^a-z0-9]/g, '');
  const nameLower = patientName.trim().toLowerCase();
  const nameWords = nameLower.split(/[\s,._-]+/).filter(Boolean);
  const fileParts = fileLower.split(/[\s/_.-]+/).filter(Boolean);

  // Priority 1: Exact identifiers and whole words
  add(fileLower);
  add(fileCompact);
  add(nameLower);
  for (const part of fileParts) add(part);
  for (const word of nameWords) add(word);

  // Priority 2: File number prefixes (min length 2)
  for (let i = 2; i < Math.min(fileLower.length, 14); i++) {
    add(fileLower.slice(0, i));
  }
  if (fileCompact !== fileLower) {
    for (let i = 2; i < Math.min(fileCompact.length, 14); i++) {
      add(fileCompact.slice(0, i));
    }
  }

  // Priority 3: Patient name word prefixes (min length 2)
  for (const word of nameWords) {
    for (let i = 2; i < Math.min(word.length, 12); i++) {
      add(word.slice(0, i));
    }
  }

  // Priority 4: Fallback single-token guard
  if (tokens.length === 0) {
    add('record');
  }

  return tokens.slice(0, MAX_SEARCH_TOKENS);
}

export function getTimestampMillis(value: FirestoreTimestamp): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof (value as { seconds?: number }).seconds === 'number') {
    return (value as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function formatTimestampDate(value: FirestoreTimestamp): string {
  const ms = getTimestampMillis(value);
  if (!ms) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ms));
}

export function formatTestDate(dateStr: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toImageDataUrl(base64Data: string, mimeType = 'image/jpeg'): string {
  if (!base64Data || typeof base64Data !== 'string') return '';
  const trimmed = base64Data.trim();
  if (!trimmed) return '';

  const fallbackMime = (mimeType || 'image/jpeg').trim() || 'image/jpeg';

  if (/^data:/i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return '';
    const header = trimmed.slice(0, commaIdx).trim();
    const payload = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
    if (!payload) return '';
    if (!/^data:image\//i.test(header)) {
      return `data:${fallbackMime};base64,${payload}`;
    }
    return `${header},${payload}`;
  }

  const cleanBase64 = trimmed.replace(/\s+/g, '');
  if (!cleanBase64) return '';
  return `data:${fallbackMime};base64,${cleanBase64}`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode selected image.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export interface CompressedPhotoResult {
  fileName: string;
  mimeType: 'image/jpeg';
  base64Data: string; // raw base64 WITHOUT data URL prefix for 1:1 Android compatibility
  width: number;
  height: number;
  approxBytes: number;
}

/**
 * Resizes and compresses any image file on a canvas to JPEG
 * (max 1280px, raw base64 <= 680000 chars) compatible with Android LabPass.
 */
export async function compressImageToJpegBase64(file: File): Promise<CompressedPhotoResult> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(dataUrl);

  const dimensionCaps = [MAX_IMAGE_DIMENSION, 1024, 840, 680];
  const qualities = [0.82, 0.72, 0.62, 0.52, 0.42, 0.34];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is unavailable on this browser.');
  }

  for (const maxDim of dimensionCaps) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = targetW;
    canvas.height = targetH;

    // White background so transparent PNGs convert cleanly to JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of qualities) {
      const jpegUrl = canvas.toDataURL('image/jpeg', q);
      const rawBase64 = jpegUrl.replace(/^data:image\/jpeg;base64,/, '');
      if (rawBase64.length <= MAX_BASE64_CHARS) {
        const cleanName = (file.name || 'lab-photo.jpg').replace(/\.[^.]+$/, '') + '.jpg';
        return {
          fileName: cleanName.slice(0, 140),
          mimeType: 'image/jpeg',
          base64Data: rawBase64,
          width: targetW,
          height: targetH,
          approxBytes: Math.round((rawBase64.length * 3) / 4),
        };
      }
    }
  }

  throw new Error('Image is too large even after compression. Please choose a smaller photo.');
}

/**
 * Compresses a doctor/admin profile avatar to a small square JPEG (<= 120KB base64).
 */
export async function compressAvatarToBase64(file: File): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image compression is unavailable on this browser.');

  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;

  for (const dim of [320, 240, 180]) {
    canvas.width = dim;
    canvas.height = dim;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dim, dim);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, dim, dim);
    for (const q of [0.8, 0.65, 0.5]) {
      const raw = canvas.toDataURL('image/jpeg', q).replace(/^data:image\/jpeg;base64,/, '');
      if (raw.length <= MAX_AVATAR_BASE64_CHARS) {
        return raw;
      }
    }
  }
  throw new Error('Profile photo is too large. Please choose a smaller image.');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }
  const copied = await copyToClipboard(text);
  return copied ? 'copied' : 'failed';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
