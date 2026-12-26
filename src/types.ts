import type { Timestamp } from 'firebase/firestore';

export const OWNER_EMAIL = 'hopehayder0@gmail.com';
export const MAX_ADMINS = 5;
export const MAX_ATTACHMENTS = 3;
export const MAX_METRICS = 25;
export const MAX_SEARCH_TOKENS = 24;
export const MAX_BASE64_CHARS = 680000;
export const RULE_BASE64_LIMIT = 760000;
export const MAX_IMAGE_DIMENSION = 1280;

export const VISITOR_QR_PREFIX = 'LABPASS:V:';
export const ADMIN_QR_PREFIX = 'LABPASS:A:';

export const ANNOUNCEMENT_TITLE_MIN = 2;
export const ANNOUNCEMENT_TITLE_MAX = 100;
export const ANNOUNCEMENT_BODY_MIN = 2;
export const ANNOUNCEMENT_BODY_MAX = 1000;

export type MemberRole = 'admin' | 'visitor';
export type LabResultStatus = 'NORMAL' | 'ATTENTION' | 'CRITICAL' | 'PENDING';
export type MetricFlag = '' | 'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL';
export type AnnouncementPriority = 'NORMAL' | 'IMPORTANT' | 'URGENT';

export type FirestoreTimestamp = Timestamp | Date | null | undefined;

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface Membership {
  userId: string;
  groupId: string;
  groupName: string;
  role: MemberRole;
  joinCode: string;
  joinedAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface JoinCodeDoc {
  groupId: string;
  groupName: string;
  createdBy: string;
  createdAt: FirestoreTimestamp;
}

export interface AdminInviteDoc {
  groupId: string;
  groupName: string;
  createdBy: string;
  createdAt: FirestoreTimestamp;
}

export interface LabGroup {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  joinCode: string;
  adminUids: string[];
  adminCount: number;
  memberCount: number;
  isLocked?: boolean;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface GroupMember {
  userId: string;
  groupId: string;
  displayName: string;
  role: MemberRole;
  joinCode?: string;
  inviteCode?: string;
  joinedAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface LabMetric {
  name: string;
  value: string;
  unit: string;
  referenceRange: string;
  flag: string;
}

export interface LabResult {
  id: string;
  groupId: string;
  fileNumber: string;
  fileNumberLower: string;
  patientName: string;
  patientNameLower: string;
  searchTokens: string[];
  testName: string;
  category: string;
  status: LabResultStatus;
  summary: string;
  metrics: LabMetric[];
  testDate: string;
  attachmentCount: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface LabAttachment {
  id: string;
  groupId: string;
  resultId: string;
  fileName: string;
  mimeType: 'image/jpeg';
  base64Data: string;
  uploadedBy: string;
  createdAt: FirestoreTimestamp;
}

export interface LabResultInput {
  fileNumber: string;
  patientName: string;
  testName: string;
  category: string;
  status: LabResultStatus;
  summary: string;
  metrics: LabMetric[];
  testDate: string;
}

export interface ParsedScanPayload {
  type: 'visitor' | 'admin' | 'unknown';
  code: string;
  raw: string;
}

export interface JoinOutcome {
  groupId: string;
  groupName: string;
  role: MemberRole;
  joinCode: string;
  alreadyMember: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  senderUid: string;
  senderName: string;
  createdAt: FirestoreTimestamp;
}

export interface AnnouncementInput {
  title: string;
  body: string;
  priority: AnnouncementPriority;
}
