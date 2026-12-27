import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  type AuditLogEntry,
  type ChangeRequest,
  type DoctorNote,
  type PatientComment,
  type PublicProfile,
} from '../types';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { cleanUsername, extractMentions, getTimestampMillis } from '../lib/utils';
import { createAnnouncement } from './labpassService';

// ─── Public Profiles (STRICTLY NO EMAIL / PASSWORD) ───

export async function fetchPublicProfile(userId: string): Promise<PublicProfile | null> {
  if (!userId) return null;
  try {
    const snap = await getDoc(doc(db, 'public_profiles', userId));
    if (!snap.exists()) return null;
    return snap.data() as PublicProfile;
  } catch {
    return null;
  }
}

export async function fetchPublicProfilesByIds(userIds: string[]): Promise<Record<string, PublicProfile>> {
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  const out: Record<string, PublicProfile> = {};
  await Promise.all(
    unique.map(async (uid) => {
      const p = await fetchPublicProfile(uid);
      if (p) out[uid] = p;
    })
  );
  return out;
}

export function subscribeAllPublicDoctors(
  onData: (profiles: PublicProfile[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'public_profiles'),
    where('role', 'in', ['doctor', 'owner']),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PublicProfile)
        .sort((a, b) => a.username.localeCompare(b.username));
      onData(list);
    },
    () => onData([])
  );
}

export async function savePublicProfile(
  user: User,
  input: {
    displayName: string;
    username: string;
    role: 'owner' | 'admin' | 'doctor';
    jobTitle: string;
    specialty?: string;
    graduationYear?: string;
    university?: string;
    photoBase64?: string;
  },
  previousUsernameLower?: string
): Promise<PublicProfile> {
  const usernameLower = cleanUsername(input.username);
  if (usernameLower.length < 3) {
    throw new Error('Username must be at least 3 characters (letters, numbers, dot, underscore).');
  }
  const displayName = input.displayName.trim().slice(0, 120);
  const jobTitle = input.jobTitle.trim().slice(0, 100);
  if (!displayName || !jobTitle) {
    throw new Error('Full name and job title are required.');
  }

  // Check unique username reservation
  const usernameRef = doc(db, 'usernames', usernameLower);
  try {
    const existing = await getDoc(usernameRef);
    if (existing.exists() && existing.data()?.userId !== user.uid) {
      throw new Error(`Username @${usernameLower} is already taken. Please choose another.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already taken')) {
      throw err;
    }
  }

  const profileData: Record<string, unknown> = {
    userId: user.uid,
    displayName,
    username: usernameLower,
    usernameLower,
    role: input.role,
    jobTitle,
    updatedAt: serverTimestamp(),
  };
  if (input.specialty?.trim()) profileData.specialty = input.specialty.trim().slice(0, 100);
  if (input.graduationYear?.trim()) profileData.graduationYear = input.graduationYear.trim().slice(0, 12);
  if (input.university?.trim()) profileData.university = input.university.trim().slice(0, 120);
  if (input.photoBase64) profileData.photoBase64 = input.photoBase64;

  const batch = writeBatch(db);
  batch.set(doc(db, 'public_profiles', user.uid), profileData, { merge: true });
  batch.set(usernameRef, { userId: user.uid, username: usernameLower, updatedAt: serverTimestamp() });
  if (previousUsernameLower && previousUsernameLower !== usernameLower) {
    batch.delete(doc(db, 'usernames', previousUsernameLower));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `public_profiles/${user.uid}`);
  }

  return {
    userId: user.uid,
    displayName,
    username: usernameLower,
    usernameLower,
    role: input.role,
    jobTitle,
    specialty: input.specialty?.trim() || undefined,
    graduationYear: input.graduationYear?.trim() || undefined,
    university: input.university?.trim() || undefined,
    photoBase64: input.photoBase64 || undefined,
    updatedAt: new Date(),
  };
}

// ─── Patient-Visible Doctor Report Comments ───

export function subscribePatientComments(
  groupId: string,
  resultId: string,
  onData: (items: PatientComment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'groups', groupId, 'lab_results', resultId, 'patient_comments'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PatientComment, 'id'>) }))
        .sort((a, b) => getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt));
      onData(items);
    },
    (err) => onError?.(err as Error)
  );
}

export async function addPatientComment(
  user: User,
  groupId: string,
  resultId: string,
  author: PublicProfile | null,
  authorRole: 'owner' | 'doctor' | 'admin',
  bodyText: string
): Promise<void> {
  const body = bodyText.trim().slice(0, 1500);
  if (!body) throw new Error('Please write a report note first.');

  const ref = doc(collection(db, 'groups', groupId, 'lab_results', resultId, 'patient_comments'));
  const payload: Record<string, unknown> = {
    groupId,
    resultId,
    authorUid: user.uid,
    authorName: author?.displayName || user.displayName || 'Doctor',
    authorUsername: author?.username || '',
    authorRole,
    body,
    createdAt: serverTimestamp(),
  };
  if (author?.jobTitle) payload.authorJobTitle = author.jobTitle;
  if (author?.specialty) payload.authorSpecialty = author.specialty;
  if (author?.photoBase64) payload.authorPhotoBase64 = author.photoBase64;

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `groups/${groupId}/lab_results/${resultId}/patient_comments/${ref.id}`
    );
  }
}

export async function deletePatientComment(
  groupId: string,
  resultId: string,
  commentId: string
): Promise<void> {
  try {
    await deleteDoc(
      doc(db, 'groups', groupId, 'lab_results', resultId, 'patient_comments', commentId)
    );
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `groups/${groupId}/lab_results/${resultId}/patient_comments/${commentId}`
    );
  }
}

// ─── STRICTLY PRIVATE Doctor-to-Doctor Notes with @username Mentions ───

export function subscribeDoctorNotes(
  groupId: string,
  resultId: string,
  onData: (items: DoctorNote[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'groups', groupId, 'lab_results', resultId, 'doctor_notes'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DoctorNote, 'id'>) }))
        .sort((a, b) => getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt));
      onData(items);
    },
    (err) => onError?.(err as Error)
  );
}

export async function addDoctorNote(
  user: User,
  groupId: string,
  groupName: string,
  resultId: string,
  patientLabel: string,
  author: PublicProfile | null,
  bodyText: string
): Promise<void> {
  const body = bodyText.trim().slice(0, 1500);
  if (!body) throw new Error('Please write a message first.');

  const mentionedUsernames = extractMentions(body);
  const ref = doc(collection(db, 'groups', groupId, 'lab_results', resultId, 'doctor_notes'));
  const payload: Record<string, unknown> = {
    groupId,
    resultId,
    authorUid: user.uid,
    authorName: author?.displayName || user.displayName || 'Doctor',
    authorUsername: author?.username || '',
    body,
    mentionedUsernames,
    createdAt: serverTimestamp(),
  };
  if (author?.photoBase64) payload.authorPhotoBase64 = author.photoBase64;

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `groups/${groupId}/lab_results/${resultId}/doctor_notes/${ref.id}`
    );
  }

  // Send mention alerts to tagged doctors (non-blocking)
  if (mentionedUsernames.length > 0) {
    await Promise.all(
      mentionedUsernames.slice(0, 5).map(async (uname) => {
        try {
          const unameSnap = await getDoc(doc(db, 'usernames', uname));
          const targetUid = unameSnap.data()?.userId as string | undefined;
          if (!targetUid || targetUid === user.uid) return;
          await createAnnouncement(user, {
            title: `Mentioned by @${author?.username || 'doctor'}`.slice(0, 100),
            body: `In ${groupName} (${patientLabel}): "${body.slice(0, 240)}"`,
            priority: 'IMPORTANT',
            targetAudience: 'DOCTORS',
            targetGroupIds: [groupId],
            type: 'MENTION',
            relatedGroupId: groupId,
            relatedResultId: resultId,
            mentionedUserId: targetUid,
          });
        } catch {
          // ignore non-critical mention alert failure
        }
      })
    );
  }
}

export async function deleteDoctorNote(
  groupId: string,
  resultId: string,
  noteId: string
): Promise<void> {
  try {
    await deleteDoc(
      doc(db, 'groups', groupId, 'lab_results', resultId, 'doctor_notes', noteId)
    );
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `groups/${groupId}/lab_results/${resultId}/doctor_notes/${noteId}`
    );
  }
}

// ─── Owner-Only Audit Logs ───

export async function logAuditEvent(
  user: User,
  groupId: string,
  groupName: string,
  actorRole: 'owner' | 'admin' | 'doctor',
  action: string,
  summary: string,
  targetId?: string
): Promise<void> {
  try {
    const ref = doc(collection(db, 'groups', groupId, 'audit_logs'));
    await setDoc(ref, {
      groupId,
      groupName,
      actorUid: user.uid,
      actorName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
      actorRole,
      action,
      summary: summary.slice(0, 400),
      targetId: targetId || '',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging
  }
}

export function subscribeAuditLogs(
  groupId: string,
  onData: (entries: AuditLogEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'groups', groupId, 'audit_logs'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogEntry, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      onData(list);
    },
    (err) => onError?.(err as Error)
  );
}

export async function fetchAuditLogsAcrossGroups(
  groupIds: string[]
): Promise<AuditLogEntry[]> {
  const all: AuditLogEntry[] = [];
  await Promise.all(
    groupIds.slice(0, 20).map(async (gid) => {
      try {
        const snap = await getDocs(query(collection(db, 'groups', gid, 'audit_logs'), limit(40)));
        snap.docs.forEach((d) => {
          all.push({ id: d.id, ...(d.data() as Omit<AuditLogEntry, 'id'>) });
        });
      } catch {
        // skip groups where rules don't allow audit read yet
      }
    })
  );
  return all.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)).slice(0, 150);
}

// ─── Co-Admin Change Requests to Owner ───

export async function createChangeRequest(
  user: User,
  groupId: string,
  groupName: string,
  profile: PublicProfile | null,
  messageText: string
): Promise<void> {
  const message = messageText.trim().slice(0, 1000);
  if (message.length < 3) throw new Error('Please describe the requested change.');

  const ref = doc(collection(db, 'change_requests'));
  try {
    await setDoc(ref, {
      groupId,
      groupName,
      requesterUid: user.uid,
      requesterName: profile?.displayName || user.displayName || user.email?.split('@')[0] || 'Admin',
      requesterUsername: profile?.username || '',
      requesterJobTitle: profile?.jobTitle || '',
      message,
      status: 'OPEN',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `change_requests/${ref.id}`);
  }
}

export function subscribeAllChangeRequests(
  onData: (items: ChangeRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'change_requests'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ChangeRequest, 'id'>) }))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'OPEN' ? -1 : 1;
          return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
        });
      onData(items);
    },
    (err) => onError?.(err as Error)
  );
}

export function subscribeMyChangeRequests(
  userId: string,
  onData: (items: ChangeRequest[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'change_requests'),
    where('requesterUid', '==', userId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ChangeRequest, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      onData(items);
    },
    () => onData([])
  );
}

export async function resolveChangeRequest(requestId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'change_requests', requestId), {
      status: 'RESOLVED',
      resolvedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `change_requests/${requestId}`);
  }
}
