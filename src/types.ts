import type { Timestamp } from 'firebase/firestore';

export const OWNER_EMAIL = 'hopehayder0@gmail.com';
export const DEFAULT_MAX_ADMINS = 5;
export const MAX_ALLOWED_ADMINS = 50;
export const MAX_ADMINS = DEFAULT_MAX_ADMINS; // kept for legacy imports
export const MAX_ATTACHMENTS = 3;
export const MAX_METRICS = 25;
export const MAX_SEARCH_TOKENS = 24;
export const MAX_BASE64_CHARS = 680000;
export const RULE_BASE64_LIMIT = 760000;
export const MAX_IMAGE_DIMENSION = 1280;
export const MAX_AVATAR_BASE64_CHARS = 120000;

export const VISITOR_QR_PREFIX = 'LABPASS:V:';
export const ADMIN_QR_PREFIX = 'LABPASS:A:';
export const DOCTOR_QR_PREFIX = 'LABPASS:D:';
export const WORKSTATION_QR_PREFIX = 'LABPASS:W:';

export const ANNOUNCEMENT_TITLE_MIN = 2;
export const ANNOUNCEMENT_TITLE_MAX = 100;
export const ANNOUNCEMENT_BODY_MIN = 2;
export const ANNOUNCEMENT_BODY_MAX = 1000;

export type MemberRole = 'admin' | 'visitor' | 'doctor' | 'workstation';
export type LabResultStatus = 'NORMAL' | 'ATTENTION' | 'CRITICAL' | 'PENDING';
export type PatientType = 'OUTPATIENT' | 'REGULAR';
export type MetricFlag = '' | 'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL';
export type AnnouncementPriority = 'NORMAL' | 'IMPORTANT' | 'URGENT';
export type AnnouncementAudience = 'ALL' | 'PATIENTS' | 'ADMINS' | 'DOCTORS';
export type AnnouncementType = 'ANNOUNCEMENT' | 'CRITICAL_RESULT' | 'MENTION' | 'CHANGE_REQUEST';

export type FirestoreTimestamp = Timestamp | Date | null | undefined;

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

/**
 * Public-facing professional profile for Doctors & Co-Admins.
 * Strictly NEVER contains email or password.
 */
export interface PublicProfile {
  userId: string;
  displayName: string;
  username: string;
  usernameLower: string;
  role: 'owner' | 'admin' | 'doctor';
  jobTitle: string;
  specialty?: string;
  graduationYear?: string;
  university?: string;
  photoBase64?: string;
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

export interface DoctorInviteDoc {
  groupId: string;
  groupName: string;
  createdBy: string;
  createdAt: FirestoreTimestamp;
}

export interface WorkstationInviteDoc {
  groupId: string;
  groupName: string;
  createdBy: string;
  createdAt: FirestoreTimestamp;
}

export interface PublicGroupEntry {
  groupId: string;
  name: string;
  isLocked: boolean;
  updatedAt?: FirestoreTimestamp;
}

export interface LabGroup {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  joinCode: string;
  adminUids: string[];
  adminCount: number;
  maxAdmins?: number;
  allowDoctors?: boolean;
  doctorUids?: string[];
  doctorCount?: number;
  memberCount: number;
  isLocked?: boolean;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface GroupMember {
  userId: string;
  groupId: string;
  displayName: string;
  username?: string;
  jobTitle?: string;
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
  patientType?: PatientType;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface PatientGroup {
  fileNumber: string;
  fileNumberLower: string;
  patientName: string;
  patientNameLower: string;
  visits: LabResult[]; // sorted newest -> oldest
  latest: LabResult;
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
  patientType?: PatientType;
}

export interface ParsedScanPayload {
  type: 'visitor' | 'admin' | 'doctor' | 'workstation' | 'unknown';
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
  targetAudience?: AnnouncementAudience;
  targetGroupIds?: string[]; // empty or undefined = all groups
  type?: AnnouncementType;
  relatedGroupId?: string;
  relatedResultId?: string;
  mentionedUserId?: string;
  createdAt: FirestoreTimestamp;
}

export interface AnnouncementInput {
  title: string;
  body: string;
  priority: AnnouncementPriority;
  targetAudience?: AnnouncementAudience;
  targetGroupIds?: string[];
  type?: AnnouncementType;
  relatedGroupId?: string;
  relatedResultId?: string;
  mentionedUserId?: string;
}

export interface PatientComment {
  id: string;
  groupId: string;
  resultId: string;
  authorUid: string;
  authorName: string;
  authorUsername: string;
  authorRole: 'owner' | 'doctor' | 'admin';
  authorJobTitle?: string;
  authorSpecialty?: string;
  authorPhotoBase64?: string;
  body: string;
  createdAt: FirestoreTimestamp;
}

export interface DoctorNote {
  id: string;
  groupId: string;
  resultId: string;
  authorUid: string;
  authorName: string;
  authorUsername: string;
  authorPhotoBase64?: string;
  body: string;
  mentionedUsernames: string[];
  createdAt: FirestoreTimestamp;
}

export interface AuditLogEntry {
  id: string;
  groupId: string;
  groupName?: string;
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin' | 'doctor';
  action: string;
  summary: string;
  targetId?: string;
  createdAt: FirestoreTimestamp;
}

export interface ChangeRequest {
  id: string;
  groupId: string;
  groupName: string;
  requesterUid: string;
  requesterName: string;
  requesterUsername?: string;
  requesterJobTitle?: string;
  message: string;
  status: 'OPEN' | 'RESOLVED';
  createdAt: FirestoreTimestamp;
  resolvedAt?: FirestoreTimestamp;
}
