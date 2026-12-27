import type { User } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_BODY_MIN,
  ANNOUNCEMENT_TITLE_MAX,
  ANNOUNCEMENT_TITLE_MIN,
  DEFAULT_MAX_ADMINS,
  MAX_ALLOWED_ADMINS,
  MAX_ATTACHMENTS,
  MAX_BASE64_CHARS,
  MAX_METRICS,
  type AdminInviteDoc,
  type Announcement,
  type AnnouncementInput,
  type DoctorInviteDoc,
  type GroupMember,
  type JoinCodeDoc,
  type JoinOutcome,
  type LabAttachment,
  type LabGroup,
  type LabMetric,
  type LabResult,
  type LabResultInput,
  type MemberRole,
  type Membership,
  type PatientType,
  type PublicGroupEntry,
  type WorkstationInviteDoc,
} from '../types';
import {
  db,
  handleFirestoreError,
  isPermissionDeniedError,
  OperationType,
} from '../lib/firebase';
import {
  buildSearchTokens,
  cleanCodeInput,
  generateCode,
  getTimestampMillis,
  isVerifiedOwner,
  normalizeSearchQuery,
} from '../lib/utils';

export async function upsertUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'LabPass User').slice(0, 120);
  const email = (user.email || '').slice(0, 200);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        userId: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeMemberships(
  userId: string,
  onData: (items: Membership[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/memberships`;
  const q = query(collection(db, 'users', userId, 'memberships'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: Membership[] = snap.docs
        .map((d) => d.data() as Membership)
        .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeGroup(
  groupId: string,
  onData: (group: LabGroup | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `groups/${groupId}`;
  return onSnapshot(
    doc(db, 'groups', groupId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<LabGroup, 'id'>) });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeCurrentMember(
  groupId: string,
  userId: string,
  onData: (member: GroupMember | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `groups/${groupId}/members/${userId}`;
  return onSnapshot(
    doc(db, 'groups', groupId, 'members', userId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as GroupMember);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function syncOwnMembershipSummary(
  userId: string,
  groupId: string,
  updates: { groupName?: string; role?: MemberRole; joinCode?: string }
): Promise<void> {
  const path = `users/${userId}/memberships/${groupId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'memberships', groupId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal background sync
    console.warn('Could not sync membership summary at', path);
  }
}

async function generateUniqueJoinCode(): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const candidate = generateCode(8);
    try {
      const existing = await getDoc(doc(db, 'join_codes', candidate));
      if (!existing.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return generateCode(10);
}

async function generateUniqueAdminInviteCode(): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const candidate = generateCode(8);
    try {
      const existing = await getDoc(doc(db, 'admin_invites', candidate));
      if (!existing.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return generateCode(10);
}

async function generateUniqueDoctorInviteCode(): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const candidate = generateCode(8);
    try {
      const existing = await getDoc(doc(db, 'doctor_invites', candidate));
      if (!existing.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return generateCode(10);
}

async function generateUniqueWorkstationInviteCode(): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const candidate = generateCode(8);
    try {
      const existing = await getDoc(doc(db, 'workstation_invites', candidate));
      if (!existing.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return generateCode(10);
}

export async function createLabGroup(
  user: User,
  name: string,
  description: string,
  options?: { maxAdmins?: number; allowDoctors?: boolean }
): Promise<LabGroup> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner account can create new lab groups.');
  }

  const cleanName = name.trim().slice(0, 120);
  const cleanDescription = description.trim().slice(0, 500);
  if (!cleanName) {
    throw new Error('Please enter a lab group name.');
  }

  const requestedMax = Math.round(Number(options?.maxAdmins ?? DEFAULT_MAX_ADMINS));
  const maxAdmins = Math.min(MAX_ALLOWED_ADMINS, Math.max(1, Number.isFinite(requestedMax) ? requestedMax : DEFAULT_MAX_ADMINS));
  const allowDoctors = options?.allowDoctors !== false;

  const groupRef = doc(collection(db, 'groups'));
  const groupId = groupRef.id;
  const joinCode = await generateUniqueJoinCode();
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Owner').slice(0, 120);

  const batch = writeBatch(db);
  batch.set(groupRef, {
    ownerId: user.uid,
    name: cleanName,
    description: cleanDescription,
    joinCode,
    adminUids: [user.uid],
    adminCount: 1,
    maxAdmins,
    allowDoctors,
    doctorUids: [],
    doctorCount: 0,
    memberCount: 1,
    isLocked: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'groups', groupId, 'members', user.uid), {
    userId: user.uid,
    groupId,
    displayName,
    role: 'admin',
    joinCode,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', user.uid, 'memberships', groupId), {
    userId: user.uid,
    groupId,
    groupName: cleanName,
    role: 'admin',
    joinCode,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'join_codes', joinCode), {
    groupId,
    groupName: cleanName,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'public_groups', groupId), {
    groupId,
    name: cleanName,
    isLocked: false,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `groups/${groupId}`);
  }

  return {
    id: groupId,
    ownerId: user.uid,
    name: cleanName,
    description: cleanDescription,
    joinCode,
    adminUids: [user.uid],
    adminCount: 1,
    memberCount: 1,
    isLocked: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function joinGroupAsVisitor(user: User, rawCode: string): Promise<JoinOutcome> {
  const code = cleanCodeInput(rawCode);
  if (code.length < 4 || code.length > 32) {
    throw new Error('Enter a valid visitor join code.');
  }

  let joinDoc: JoinCodeDoc | null = null;
  try {
    const snap = await getDocFromServer(doc(db, 'join_codes', code));
    if (snap.exists()) {
      joinDoc = snap.data() as JoinCodeDoc;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `join_codes/${code}`);
  }

  if (!joinDoc || !joinDoc.groupId) {
    throw new Error('Visitor join code not found. Double-check the code or ask the lab for a current QR pass.');
  }

  const { groupId, groupName } = joinDoc;
  const memberRef = doc(db, 'groups', groupId, 'members', user.uid);
  const membershipRef = doc(db, 'users', user.uid, 'memberships', groupId);

  // Fresh server read on the group doc when readable to detect locked state early.
  let currentGroup: LabGroup | null = null;
  try {
    const gSnap = await getDocFromServer(doc(db, 'groups', groupId));
    if (gSnap.exists()) {
      currentGroup = { id: gSnap.id, ...(gSnap.data() as Omit<LabGroup, 'id'>) };
    }
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, `groups/${groupId}`);
    }
  }

  // Check if users/{uid}/memberships/{groupId} already exists BEFORE writing
  // using a fresh server read so immutable joinedAt is strictly preserved on rejoin.
  let membershipExists = false;
  try {
    const existingMembership = await getDocFromServer(membershipRef);
    membershipExists = existingMembership.exists();
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}/memberships/${groupId}`);
    }
  }

  try {
    const existingMember = await getDocFromServer(memberRef);
    if (existingMember.exists()) {
      const mData = existingMember.data() as GroupMember;
      if (membershipExists) {
        await updateDoc(membershipRef, {
          groupName,
          role: mData.role,
          joinCode: code,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(membershipRef, {
          userId: user.uid,
          groupId,
          groupName,
          role: mData.role,
          joinCode: code,
          joinedAt: mData.joinedAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return {
        groupId,
        groupName,
        role: mData.role,
        joinCode: code,
        alreadyMember: true,
      };
    }
  } catch (error) {
    // Continue to join batch if get failed due to non-member read restriction
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, `groups/${groupId}/members/${user.uid}`);
    }
  }

  if (currentGroup?.isLocked === true && !isVerifiedOwner(user)) {
    throw new Error('This lab group is temporarily locked by the owner. Please try again later.');
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Visitor').slice(0, 120);
  const batch = writeBatch(db);
  batch.set(memberRef, {
    userId: user.uid,
    groupId,
    displayName,
    role: 'visitor',
    joinCode: code,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  if (membershipExists) {
    batch.update(membershipRef, {
      groupName,
      role: 'visitor',
      joinCode: code,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(membershipRef, {
      userId: user.uid,
      groupId,
      groupName,
      role: 'visitor',
      joinCode: code,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(doc(db, 'groups', groupId), {
    memberCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      throw new Error(
        'This lab group is temporarily locked or unavailable for new joins. Please contact the lab administrator.'
      );
    }
    handleFirestoreError(error, OperationType.WRITE, `groups/${groupId}`);
  }

  return {
    groupId,
    groupName,
    role: 'visitor',
    joinCode: code,
    alreadyMember: false,
  };
}

export async function joinGroupAsAdmin(user: User, rawInviteCode: string): Promise<JoinOutcome> {
  const inviteCode = cleanCodeInput(rawInviteCode);
  if (inviteCode.length < 4 || inviteCode.length > 32) {
    throw new Error('Enter a valid admin invite code.');
  }

  let inviteDoc: AdminInviteDoc | null = null;
  try {
    const snap = await getDocFromServer(doc(db, 'admin_invites', inviteCode));
    if (snap.exists()) {
      inviteDoc = snap.data() as AdminInviteDoc;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admin_invites/${inviteCode}`);
  }

  if (!inviteDoc || !inviteDoc.groupId) {
    throw new Error('Admin invite code not found or no longer active.');
  }

  const { groupId, groupName } = inviteDoc;
  let currentGroup: LabGroup | null = null;
  try {
    const gSnap = await getDocFromServer(doc(db, 'groups', groupId));
    if (gSnap.exists()) {
      currentGroup = { id: gSnap.id, ...(gSnap.data() as Omit<LabGroup, 'id'>) };
    }
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, `groups/${groupId}`);
    }
  }

  const resolvedJoinCode = currentGroup?.joinCode || inviteCode;
  const memberRef = doc(db, 'groups', groupId, 'members', user.uid);
  const membershipRef = doc(db, 'users', user.uid, 'memberships', groupId);

  // Check if users/{uid}/memberships/{groupId} already exists BEFORE writing
  // using a fresh server read so immutable joinedAt is strictly preserved on rejoin or promotion.
  let membershipExists = false;
  try {
    const existingMembership = await getDocFromServer(membershipRef);
    membershipExists = existingMembership.exists();
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}/memberships/${groupId}`);
    }
  }

  let existingMember: GroupMember | null = null;
  try {
    const mSnap = await getDocFromServer(memberRef);
    if (mSnap.exists()) {
      existingMember = mSnap.data() as GroupMember;
    }
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.GET, `groups/${groupId}/members/${user.uid}`);
    }
  }

  if (existingMember?.role === 'admin') {
    if (membershipExists) {
      await updateDoc(membershipRef, {
        groupName,
        role: 'admin',
        joinCode: resolvedJoinCode,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(membershipRef, {
        userId: user.uid,
        groupId,
        groupName,
        role: 'admin',
        joinCode: resolvedJoinCode,
        joinedAt: existingMember.joinedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      groupId,
      groupName,
      role: 'admin',
      joinCode: resolvedJoinCode,
      alreadyMember: true,
    };
  }

  if (currentGroup?.isLocked === true && !isVerifiedOwner(user)) {
    throw new Error('This lab group is temporarily locked by the owner. Please try again later.');
  }

  const groupAdminLimit = currentGroup?.maxAdmins || DEFAULT_MAX_ADMINS;
  if (currentGroup && currentGroup.adminCount >= groupAdminLimit && !currentGroup.adminUids.includes(user.uid)) {
    throw new Error(`This lab group already has the maximum of ${groupAdminLimit} admins.`);
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Admin').slice(0, 120);
  const batch = writeBatch(db);

  if (existingMember) {
    batch.update(memberRef, {
      displayName,
      role: 'admin',
      inviteCode,
      updatedAt: serverTimestamp(),
    });
    if (membershipExists) {
      batch.update(membershipRef, {
        groupName,
        role: 'admin',
        joinCode: resolvedJoinCode,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(membershipRef, {
        userId: user.uid,
        groupId,
        groupName,
        role: 'admin',
        joinCode: resolvedJoinCode,
        joinedAt: existingMember.joinedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'groups', groupId), {
      adminUids: arrayUnion(user.uid),
      adminCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(memberRef, {
      userId: user.uid,
      groupId,
      displayName,
      role: 'admin',
      inviteCode,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (membershipExists) {
      batch.update(membershipRef, {
        groupName,
        role: 'admin',
        joinCode: resolvedJoinCode,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(membershipRef, {
        userId: user.uid,
        groupId,
        groupName,
        role: 'admin',
        joinCode: resolvedJoinCode,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'groups', groupId), {
      adminUids: arrayUnion(user.uid),
      adminCount: increment(1),
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      throw new Error(
        'This lab group is temporarily locked or the admin invite is no longer valid.'
      );
    }
    handleFirestoreError(error, OperationType.WRITE, `groups/${groupId}`);
  }

  return {
    groupId,
    groupName,
    role: 'admin',
    joinCode: resolvedJoinCode,
    alreadyMember: false,
  };
}

export async function regenerateJoinCode(
  user: User,
  group: LabGroup
): Promise<string> {
  const newCode = await generateUniqueJoinCode();
  const batch = writeBatch(db);

  batch.set(doc(db, 'join_codes', newCode), {
    groupId: group.id,
    groupName: group.name,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'groups', group.id), {
    joinCode: newCode,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', user.uid, 'memberships', group.id), {
    joinCode: newCode,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `groups/${group.id}`);
  }

  // Clean up previous join code if rules permit
  if (group.joinCode && group.joinCode !== newCode) {
    try {
      await deleteDoc(doc(db, 'join_codes', group.joinCode));
    } catch {
      console.warn('Previous join code could not be deleted automatically.');
    }
  }

  return newCode;
}

export async function createAdminInvite(
  user: User,
  group: LabGroup
): Promise<string> {
  const limitCount = group.maxAdmins || DEFAULT_MAX_ADMINS;
  if (group.adminCount >= limitCount) {
    throw new Error(`Maximum of ${limitCount} admins reached for this group.`);
  }
  const inviteCode = await generateUniqueAdminInviteCode();
  const path = `admin_invites/${inviteCode}`;
  try {
    await setDoc(doc(db, 'admin_invites', inviteCode), {
      groupId: group.id,
      groupName: group.name,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return inviteCode;
}

export async function revokeAdminInvite(inviteCode: string): Promise<void> {
  const path = `admin_invites/${inviteCode}`;
  try {
    await deleteDoc(doc(db, 'admin_invites', inviteCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createDoctorInvite(
  user: User,
  group: LabGroup
): Promise<string> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner can create doctor invites.');
  }
  if (group.allowDoctors === false) {
    throw new Error('Enable Doctor Access in group settings before creating a doctor invite.');
  }
  const inviteCode = await generateUniqueDoctorInviteCode();
  const path = `doctor_invites/${inviteCode}`;
  try {
    await setDoc(doc(db, 'doctor_invites', inviteCode), {
      groupId: group.id,
      groupName: group.name,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return inviteCode;
}

export async function revokeDoctorInvite(inviteCode: string): Promise<void> {
  const path = `doctor_invites/${inviteCode}`;
  try {
    await deleteDoc(doc(db, 'doctor_invites', inviteCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function joinGroupAsDoctor(
  user: User,
  rawCode: string
): Promise<JoinOutcome> {
  const inviteCode = cleanCodeInput(rawCode);
  if (!inviteCode) {
    throw new Error('Please enter a valid doctor invite code.');
  }

  let inviteDoc: DoctorInviteDoc | null = null;
  try {
    const snap = await getDocFromServer(doc(db, 'doctor_invites', inviteCode));
    if (snap.exists()) inviteDoc = snap.data() as DoctorInviteDoc;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      throw new Error('Doctor invite code was not found or access was denied. Verify the Firestore rules include doctor_invites.');
    }
    handleFirestoreError(error, OperationType.GET, `doctor_invites/${inviteCode}`);
  }
  if (!inviteDoc?.groupId) {
    throw new Error('No lab group matches that doctor invite code.');
  }

  const groupId = inviteDoc.groupId;
  const groupName = inviteDoc.groupName || 'Lab Group';
  const memberRef = doc(db, 'groups', groupId, 'members', user.uid);
  const membershipRef = doc(db, 'users', user.uid, 'memberships', groupId);

  let currentGroup: LabGroup | null = null;
  try {
    const gSnap = await getDocFromServer(doc(db, 'groups', groupId));
    if (gSnap.exists()) currentGroup = { id: gSnap.id, ...(gSnap.data() as Omit<LabGroup, 'id'>) };
  } catch {
    // proceed with invite fallback
  }

  if (currentGroup && currentGroup.allowDoctors === false && !isVerifiedOwner(user)) {
    throw new Error('Doctor access is currently disabled for this lab group.');
  }
  if (currentGroup?.isLocked === true && !isVerifiedOwner(user)) {
    throw new Error('This lab group is temporarily locked by the owner. Please try again later.');
  }

  const resolvedJoinCode = currentGroup?.joinCode || '';
  let existingMember: GroupMember | null = null;
  let membershipExists = false;
  try {
    const mSnap = await getDocFromServer(memberRef);
    if (mSnap.exists()) existingMember = mSnap.data() as GroupMember;
  } catch {
    existingMember = null;
  }
  try {
    const memSnap = await getDocFromServer(membershipRef);
    membershipExists = memSnap.exists();
  } catch {
    membershipExists = false;
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Doctor').slice(0, 120);
  const batch = writeBatch(db);
  if (existingMember?.role === 'doctor') {
    if (membershipExists) {
      batch.update(membershipRef, {
        groupName,
        role: 'doctor',
        joinCode: resolvedJoinCode,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(membershipRef, {
        userId: user.uid,
        groupId,
        groupName,
        role: 'doctor',
        joinCode: resolvedJoinCode,
        joinedAt: existingMember.joinedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { groupId, groupName, role: 'doctor', joinCode: resolvedJoinCode, alreadyMember: true };
  }

  if (existingMember) {
    batch.update(memberRef, {
      displayName,
      role: 'doctor',
      inviteCode,
      updatedAt: serverTimestamp(),
    });
    const groupUpdate: Record<string, unknown> = {
      doctorUids: arrayUnion(user.uid),
      doctorCount: increment(1),
      updatedAt: serverTimestamp(),
    };
    if (existingMember.role === 'admin') {
      groupUpdate.adminUids = arrayRemove(user.uid);
      groupUpdate.adminCount = increment(-1);
    }
    batch.update(doc(db, 'groups', groupId), groupUpdate);
  } else {
    batch.set(memberRef, {
      userId: user.uid,
      groupId,
      displayName,
      role: 'doctor',
      inviteCode,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', groupId), {
      doctorUids: arrayUnion(user.uid),
      doctorCount: increment(1),
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  if (membershipExists) {
    batch.update(membershipRef, {
      groupName,
      role: 'doctor',
      joinCode: resolvedJoinCode,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(membershipRef, {
      userId: user.uid,
      groupId,
      groupName,
      role: 'doctor',
      joinCode: resolvedJoinCode,
      joinedAt: existingMember?.joinedAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `groups/${groupId}`);
  }

  return { groupId, groupName, role: 'doctor', joinCode: resolvedJoinCode, alreadyMember: false };
}

export async function createWorkstationInvite(
  user: User,
  group: LabGroup
): Promise<string> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner can create lab workstation invites.');
  }
  const inviteCode = await generateUniqueWorkstationInviteCode();
  const path = `workstation_invites/${inviteCode}`;
  try {
    await setDoc(doc(db, 'workstation_invites', inviteCode), {
      groupId: group.id,
      groupName: group.name,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return inviteCode;
}

export async function revokeWorkstationInvite(inviteCode: string): Promise<void> {
  const path = `workstation_invites/${inviteCode}`;
  try {
    await deleteDoc(doc(db, 'workstation_invites', inviteCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function joinGroupAsWorkstation(
  user: User,
  rawCode: string
): Promise<JoinOutcome> {
  const inviteCode = cleanCodeInput(rawCode);
  if (!inviteCode) {
    throw new Error('Please enter a valid lab workstation invite code.');
  }

  let inviteDoc: WorkstationInviteDoc | null = null;
  try {
    const snap = await getDocFromServer(doc(db, 'workstation_invites', inviteCode));
    if (snap.exists()) inviteDoc = snap.data() as WorkstationInviteDoc;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      throw new Error('Workstation invite code was not found or access was denied.');
    }
    handleFirestoreError(error, OperationType.GET, `workstation_invites/${inviteCode}`);
  }
  if (!inviteDoc?.groupId) {
    throw new Error('No lab group matches that workstation invite code.');
  }

  const groupId = inviteDoc.groupId;
  const groupName = inviteDoc.groupName || 'Lab Group';
  const memberRef = doc(db, 'groups', groupId, 'members', user.uid);
  const membershipRef = doc(db, 'users', user.uid, 'memberships', groupId);

  let currentGroup: LabGroup | null = null;
  try {
    const gSnap = await getDocFromServer(doc(db, 'groups', groupId));
    if (gSnap.exists()) currentGroup = { id: gSnap.id, ...(gSnap.data() as Omit<LabGroup, 'id'>) };
  } catch {
    // proceed with invite metadata
  }

  if (currentGroup && currentGroup.ownerId === user.uid) {
    throw new Error('The group owner account cannot be converted to a lab workstation.');
  }

  const resolvedJoinCode = currentGroup?.joinCode || '';
  let existingMember: GroupMember | null = null;
  let membershipExists = false;
  try {
    const mSnap = await getDocFromServer(memberRef);
    if (mSnap.exists()) existingMember = mSnap.data() as GroupMember;
  } catch {
    existingMember = null;
  }
  try {
    const memSnap = await getDocFromServer(membershipRef);
    membershipExists = memSnap.exists();
  } catch {
    membershipExists = false;
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Lab Workstation').slice(0, 120);
  const batch = writeBatch(db);

  if (existingMember?.role === 'workstation') {
    if (membershipExists) {
      batch.update(membershipRef, {
        groupName,
        role: 'workstation',
        joinCode: resolvedJoinCode,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(membershipRef, {
        userId: user.uid,
        groupId,
        groupName,
        role: 'workstation',
        joinCode: resolvedJoinCode,
        joinedAt: existingMember.joinedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return {
      groupId,
      groupName,
      role: 'workstation',
      joinCode: resolvedJoinCode,
      alreadyMember: true,
    };
  }

  if (existingMember) {
    batch.update(memberRef, {
      displayName,
      role: 'workstation',
      inviteCode,
      updatedAt: serverTimestamp(),
    });
    const groupUpdate: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (existingMember.role === 'admin') {
      groupUpdate.adminUids = arrayRemove(user.uid);
      groupUpdate.adminCount = increment(-1);
    } else if (existingMember.role === 'doctor') {
      groupUpdate.doctorUids = arrayRemove(user.uid);
      groupUpdate.doctorCount = increment(-1);
    }
    batch.update(doc(db, 'groups', groupId), groupUpdate);
  } else {
    batch.set(memberRef, {
      userId: user.uid,
      groupId,
      displayName,
      role: 'workstation',
      inviteCode,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', groupId), {
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  if (membershipExists) {
    batch.update(membershipRef, {
      groupName,
      role: 'workstation',
      joinCode: resolvedJoinCode,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(membershipRef, {
      userId: user.uid,
      groupId,
      groupName,
      role: 'workstation',
      joinCode: resolvedJoinCode,
      joinedAt: existingMember?.joinedAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `groups/${groupId}`);
  }

  return {
    groupId,
    groupName,
    role: 'workstation',
    joinCode: resolvedJoinCode,
    alreadyMember: false,
  };
}

export async function updateGroupSettings(
  user: User,
  groupId: string,
  updates: { maxAdmins?: number; allowDoctors?: boolean }
): Promise<void> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner can update group settings.');
  }
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof updates.maxAdmins === 'number' && Number.isFinite(updates.maxAdmins)) {
    payload.maxAdmins = Math.min(MAX_ALLOWED_ADMINS, Math.max(1, Math.round(updates.maxAdmins)));
  }
  if (typeof updates.allowDoctors === 'boolean') {
    payload.allowDoctors = updates.allowDoctors;
  }
  try {
    await updateDoc(doc(db, 'groups', groupId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
  }
}

export function subscribeGroupMembers(
  groupId: string,
  onData: (members: GroupMember[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `groups/${groupId}/members`;
  const q = query(collection(db, 'groups', groupId, 'members'), limit(150));
  const roleRank = (r: MemberRole) =>
    r === 'admin' ? 0 : r === 'doctor' ? 1 : r === 'workstation' ? 2 : 3;
  return onSnapshot(
    q,
    (snap) => {
      const members = snap.docs
        .map((d) => d.data() as GroupMember)
        .sort((a, b) => {
          const diff = roleRank(a.role) - roleRank(b.role);
          if (diff !== 0) return diff;
          return a.displayName.localeCompare(b.displayName);
        });
      onData(members);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function promoteMemberToAdmin(group: LabGroup, member: GroupMember): Promise<void> {
  if (member.role === 'admin') return;
  const limitCount = group.maxAdmins || DEFAULT_MAX_ADMINS;
  if (group.adminCount >= limitCount) {
    throw new Error(`This group already has ${limitCount}/${limitCount} admins.`);
  }

  const runBatch = async (includeMembership: boolean) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', group.id, 'members', member.userId), {
      role: 'admin',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', group.id), {
      adminUids: arrayUnion(member.userId),
      adminCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    if (includeMembership) {
      batch.update(doc(db, 'users', member.userId, 'memberships', group.id), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  };

  try {
    await runBatch(true);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await runBatch(false);
        return;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, `groups/${group.id}/members/${member.userId}`);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, `groups/${group.id}/members/${member.userId}`);
  }
}

export async function demoteAdminToVisitor(group: LabGroup, member: GroupMember): Promise<void> {
  if (member.role === 'visitor') return;
  if (member.userId === group.ownerId) {
    throw new Error('The group owner cannot be demoted.');
  }
  if (group.adminCount <= 1) {
    throw new Error('A group must have at least one admin.');
  }

  const runBatch = async (includeMembership: boolean) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', group.id, 'members', member.userId), {
      role: 'visitor',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', group.id), {
      adminUids: arrayRemove(member.userId),
      adminCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    if (includeMembership) {
      batch.update(doc(db, 'users', member.userId, 'memberships', group.id), {
        role: 'visitor',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  };

  try {
    await runBatch(true);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await runBatch(false);
        return;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, `groups/${group.id}/members/${member.userId}`);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, `groups/${group.id}/members/${member.userId}`);
  }
}

export async function removeGroupMember(group: LabGroup, member: GroupMember): Promise<void> {
  if (member.userId === group.ownerId) {
    throw new Error('The group owner cannot be removed.');
  }
  if (member.role === 'admin' && group.adminCount <= 1) {
    throw new Error('A group must have at least one admin.');
  }

  const runBatch = async (includeMembership: boolean) => {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'groups', group.id, 'members', member.userId));
    const groupUpdate: Record<string, unknown> = {
      memberCount: increment(-1),
      updatedAt: serverTimestamp(),
    };
    if (member.role === 'admin') {
      groupUpdate.adminUids = arrayRemove(member.userId);
      groupUpdate.adminCount = increment(-1);
    } else if (member.role === 'doctor') {
      groupUpdate.doctorUids = arrayRemove(member.userId);
      groupUpdate.doctorCount = increment(-1);
    }
    batch.update(doc(db, 'groups', group.id), groupUpdate);
    if (includeMembership) {
      batch.delete(doc(db, 'users', member.userId, 'memberships', group.id));
    }
    await batch.commit();
  };

  try {
    await runBatch(true);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await runBatch(false);
        return;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.DELETE, `groups/${group.id}/members/${member.userId}`);
      }
    }
    handleFirestoreError(error, OperationType.DELETE, `groups/${group.id}/members/${member.userId}`);
  }
}

export async function leaveGroup(user: User, group: LabGroup, role: MemberRole): Promise<void> {
  if (user.uid === group.ownerId) {
    throw new Error('The group owner cannot leave this lab group.');
  }
  if (role === 'admin' && group.adminCount <= 1) {
    throw new Error('Promote another admin before leaving this group.');
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', group.id, 'members', user.uid));
  batch.delete(doc(db, 'users', user.uid, 'memberships', group.id));
  const groupUpdate: Record<string, unknown> = {
    memberCount: increment(-1),
    updatedAt: serverTimestamp(),
  };
  if (role === 'admin') {
    groupUpdate.adminUids = arrayRemove(user.uid);
    groupUpdate.adminCount = increment(-1);
  } else if (role === 'doctor') {
    groupUpdate.doctorUids = arrayRemove(user.uid);
    groupUpdate.doctorCount = increment(-1);
  }
  batch.update(doc(db, 'groups', group.id), groupUpdate);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${group.id}/members/${user.uid}`);
  }
}

export function subscribeLabResults(
  groupId: string,
  onData: (results: LabResult[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `groups/${groupId}/lab_results`;
  const q = query(collection(db, 'groups', groupId, 'lab_results'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const results = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LabResult, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      onData(results);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function searchLabResultsByToken(
  groupId: string,
  rawQuery: string
): Promise<LabResult[]> {
  const normalized = normalizeSearchQuery(rawQuery);
  if (!normalized) return [];

  // Prefer the first full token or compact string for array-contains matching
  const token = normalized.split(' ').filter(Boolean)[0] || normalized;
  const path = `groups/${groupId}/lab_results`;
  try {
    const q = query(
      collection(db, 'groups', groupId, 'lab_results'),
      where('searchTokens', 'array-contains', token),
      limit(30)
    );
    const snap = await getDocs(q);
    let results = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LabResult, 'id'>) }))
      .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));

    // If multi-word search query, further filter client-side for precision
    const terms = normalized.split(' ').filter(Boolean);
    if (terms.length > 1) {
      results = results.filter((r) => {
        const haystack = `${r.patientNameLower} ${r.fileNumberLower} ${r.testName.toLowerCase()}`;
        return terms.every((t) => haystack.includes(t));
      });
    }

    // Fallback: if searching with spaces/punctuation didn't hit first token, try compact file number
    if (results.length === 0) {
      const compact = normalized.replace(/[^a-z0-9]/g, '');
      if (compact && compact !== token) {
        const q2 = query(
          collection(db, 'groups', groupId, 'lab_results'),
          where('searchTokens', 'array-contains', compact),
          limit(30)
        );
        const snap2 = await getDocs(q2);
        results = snap2.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LabResult, 'id'>) }))
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      }
    }

    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function searchLabResultsByDateRange(
  groupId: string,
  dateFrom: string,
  dateTo: string
): Promise<LabResult[]> {
  const path = `groups/${groupId}/lab_results`;
  try {
    const q = query(collection(db, 'groups', groupId, 'lab_results'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LabResult, 'id'>) }))
      .filter((r) => {
        const d = (r.testDate || '').trim();
        if (!d) return false;
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        return true;
      })
      .sort((a, b) => (b.testDate || '').localeCompare(a.testDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchRecentLabResults(
  groupId: string,
  maxCount = 80
): Promise<LabResult[]> {
  const path = `groups/${groupId}/lab_results`;
  try {
    const q = query(collection(db, 'groups', groupId, 'lab_results'), limit(Math.min(200, Math.max(10, maxCount))));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LabResult, 'id'>) }))
      .sort((a, b) => {
        const dCmp = (b.testDate || '').localeCompare(a.testDate || '');
        if (dCmp !== 0) return dCmp;
        return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPatientHistoryByFileNumber(
  groupId: string,
  fileNumber: string
): Promise<LabResult[]> {
  const lower = fileNumber.trim().toLowerCase();
  if (!lower) return [];
  try {
    const q = query(
      collection(db, 'groups', groupId, 'lab_results'),
      where('fileNumberLower', '==', lower),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LabResult, 'id'>) }))
      .sort((a, b) => {
        const dCmp = (b.testDate || '').localeCompare(a.testDate || '');
        if (dCmp !== 0) return dCmp;
        return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
      });
  } catch {
    return [];
  }
}

function sanitizeMetrics(metrics: LabMetric[]): LabMetric[] {
  return metrics
    .map((m) => ({
      name: m.name.trim().slice(0, 80),
      value: m.value.trim().slice(0, 48),
      unit: m.unit.trim().slice(0, 24),
      referenceRange: m.referenceRange.trim().slice(0, 64),
      flag: m.flag.trim().slice(0, 20),
    }))
    .filter((m) => m.name.length > 0 || m.value.length > 0)
    .slice(0, MAX_METRICS);
}

export async function createLabResult(
  user: User,
  groupId: string,
  input: LabResultInput,
  actorDisplayName?: string
): Promise<string> {
  const fileNumber = input.fileNumber.trim().slice(0, 64);
  const patientName = input.patientName.trim().slice(0, 120);
  const testName = input.testName.trim().slice(0, 160);
  const category = input.category.trim().slice(0, 80) || 'General';
  const summary = input.summary.trim().slice(0, 1000);
  const testDate = input.testDate.trim().slice(0, 32);

  if ((!fileNumber && !patientName) || !testName) {
    throw new Error('Enter at least a patient name or file number, plus the test name.');
  }

  const ref = doc(collection(db, 'groups', groupId, 'lab_results'));
  const payload = {
    groupId,
    fileNumber,
    fileNumberLower: fileNumber.toLowerCase(),
    patientName,
    patientNameLower: patientName.toLowerCase(),
    searchTokens: buildSearchTokens(fileNumber, patientName),
    testName,
    category,
    status: input.status,
    summary,
    metrics: sanitizeMetrics(input.metrics),
    testDate,
    patientType: input.patientType === 'OUTPATIENT' ? 'OUTPATIENT' : 'REGULAR',
    attachmentCount: 0,
    uploadedBy: user.uid,
    uploadedByName: (
      actorDisplayName ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'Admin'
    ).slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${groupId}/lab_results/${ref.id}`);
  }

  return ref.id;
}

export async function updateLabResult(
  groupId: string,
  resultId: string,
  input: LabResultInput
): Promise<void> {
  const fileNumber = input.fileNumber.trim().slice(0, 64);
  const patientName = input.patientName.trim().slice(0, 120);
  const testName = input.testName.trim().slice(0, 160);
  const category = input.category.trim().slice(0, 80) || 'General';
  const summary = input.summary.trim().slice(0, 1000);
  const testDate = input.testDate.trim().slice(0, 32);

  if ((!fileNumber && !patientName) || !testName) {
    throw new Error('Enter at least a patient name or file number, plus the test name.');
  }

  const path = `groups/${groupId}/lab_results/${resultId}`;
  try {
    await updateDoc(doc(db, 'groups', groupId, 'lab_results', resultId), {
      fileNumber,
      fileNumberLower: fileNumber.toLowerCase(),
      patientName,
      patientNameLower: patientName.toLowerCase(),
      searchTokens: buildSearchTokens(fileNumber, patientName),
      testName,
      category,
      status: input.status,
      summary,
      metrics: sanitizeMetrics(input.metrics),
      testDate,
      patientType: input.patientType === 'OUTPATIENT' ? 'OUTPATIENT' : 'REGULAR',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePatientTypeForMatches(
  groupId: string,
  fileNumber: string,
  patientName: string,
  nextType: PatientType
): Promise<void> {
  const fileLower = fileNumber.trim().toLowerCase();
  const nameLower = patientName.trim().toLowerCase();
  if (!fileLower && !nameLower) return;

  const path = `groups/${groupId}/lab_results`;
  try {
    const snap = await getDocs(query(collection(db, 'groups', groupId, 'lab_results'), limit(200)));
    const matches = snap.docs.filter((d) => {
      const data = d.data() as Partial<LabResult>;
      const rf = (data.fileNumberLower || data.fileNumber || '').trim().toLowerCase();
      const rn = (data.patientNameLower || data.patientName || '').trim().toLowerCase();
      return (fileLower && rf === fileLower) || (nameLower && rn === nameLower);
    });
    if (matches.length === 0) return;

    const batch = writeBatch(db);
    matches.forEach((d) => {
      batch.update(d.ref, {
        patientType: nextType,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function deleteLabResult(groupId: string, resultId: string): Promise<void> {
  const attPath = `groups/${groupId}/lab_results/${resultId}/attachments`;
  const batch = writeBatch(db);
  try {
    const attSnap = await getDocs(query(collection(db, 'groups', groupId, 'lab_results', resultId, 'attachments'), limit(MAX_ATTACHMENTS + 2)));
    attSnap.docs.forEach((d) => batch.delete(d.ref));
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.LIST, attPath);
    }
  }
  batch.delete(doc(db, 'groups', groupId, 'lab_results', resultId));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${groupId}/lab_results/${resultId}`);
  }
}

export async function fetchAttachments(
  groupId: string,
  resultId: string
): Promise<LabAttachment[]> {
  const path = `groups/${groupId}/lab_results/${resultId}/attachments`;
  const q = query(
    collection(db, 'groups', groupId, 'lab_results', resultId, 'attachments'),
    limit(MAX_ATTACHMENTS + 2)
  );
  try {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const snap = isOffline ? await getDocs(q) : await getDocsFromServer(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Partial<Omit<LabAttachment, 'id'>>;
        return {
          id: d.id,
          groupId: data.groupId || groupId,
          resultId: data.resultId || resultId,
          fileName: data.fileName || 'lab-photo.jpg',
          mimeType: (data.mimeType || 'image/jpeg') as 'image/jpeg',
          base64Data: typeof data.base64Data === 'string' ? data.base64Data : '',
          uploadedBy: data.uploadedBy || '',
          createdAt: data.createdAt ?? null,
        } satisfies LabAttachment;
      })
      .sort((a, b) => getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAttachment(
  user: User,
  groupId: string,
  resultId: string,
  currentCount: number,
  photo: { fileName: string; base64Data: string }
): Promise<LabAttachment> {
  if (currentCount >= MAX_ATTACHMENTS) {
    throw new Error(`Maximum of ${MAX_ATTACHMENTS} photos per lab result.`);
  }
  if (photo.base64Data.length > MAX_BASE64_CHARS) {
    throw new Error('Photo exceeds maximum allowed size after compression.');
  }

  const attRef = doc(collection(db, 'groups', groupId, 'lab_results', resultId, 'attachments'));
  const resultRef = doc(db, 'groups', groupId, 'lab_results', resultId);
  const fileName = (photo.fileName || 'lab-photo.jpg').slice(0, 160);

  const batch = writeBatch(db);
  batch.set(attRef, {
    groupId,
    resultId,
    fileName,
    mimeType: 'image/jpeg',
    base64Data: photo.base64Data,
    uploadedBy: user.uid,
    createdAt: serverTimestamp(),
  });
  batch.update(resultRef, {
    attachmentCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${groupId}/lab_results/${resultId}/attachments/${attRef.id}`);
  }

  return {
    id: attRef.id,
    groupId,
    resultId,
    fileName,
    mimeType: 'image/jpeg',
    base64Data: photo.base64Data,
    uploadedBy: user.uid,
    createdAt: new Date(),
  };
}

export async function deleteAttachment(
  groupId: string,
  resultId: string,
  attachmentId: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', groupId, 'lab_results', resultId, 'attachments', attachmentId));
  batch.update(doc(db, 'groups', groupId, 'lab_results', resultId), {
    attachmentCount: increment(-1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${groupId}/lab_results/${resultId}/attachments/${attachmentId}`);
  }
}

export async function deleteMembershipBookmark(
  userId: string,
  groupId: string
): Promise<void> {
  const path = `users/${userId}/memberships/${groupId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'memberships', groupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAnnouncements(
  onData: (items: Announcement[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'announcements';
  const q = query(
    collection(db, 'announcements'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: Announcement[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Announcement, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function createAnnouncement(
  user: User,
  input: AnnouncementInput
): Promise<string> {
  const isSystemAlert = input.type === 'CRITICAL_RESULT' || input.type === 'MENTION';
  if (!isSystemAlert && !isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner account can send broadcast notifications.');
  }

  const title = input.title.trim().slice(0, ANNOUNCEMENT_TITLE_MAX);
  const body = input.body.trim().slice(0, ANNOUNCEMENT_BODY_MAX);
  if (title.length < ANNOUNCEMENT_TITLE_MIN) {
    throw new Error(`Title must be between ${ANNOUNCEMENT_TITLE_MIN} and ${ANNOUNCEMENT_TITLE_MAX} characters.`);
  }
  if (body.length < ANNOUNCEMENT_BODY_MIN) {
    throw new Error(`Message must be between ${ANNOUNCEMENT_BODY_MIN} and ${ANNOUNCEMENT_BODY_MAX} characters.`);
  }

  const ref = doc(collection(db, 'announcements'));
  const senderName = (user.displayName || user.email?.split('@')[0] || 'LabPass').slice(0, 120);

  const payload: Record<string, unknown> = {
    title,
    body,
    priority: input.priority,
    senderUid: user.uid,
    senderName,
    createdAt: serverTimestamp(),
  };
  if (input.targetAudience && input.targetAudience !== 'ALL') {
    payload.targetAudience = input.targetAudience;
  }
  if (input.targetGroupIds && input.targetGroupIds.length > 0) {
    payload.targetGroupIds = input.targetGroupIds;
  }
  if (input.type && input.type !== 'ANNOUNCEMENT') {
    payload.type = input.type;
  }
  if (input.relatedGroupId) {
    payload.relatedGroupId = input.relatedGroupId;
  }
  if (input.relatedResultId) {
    payload.relatedResultId = input.relatedResultId;
  }
  if (input.mentionedUserId) {
    payload.mentionedUserId = input.mentionedUserId;
  }

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `announcements/${ref.id}`);
  }

  return ref.id;
}

export async function createCriticalResultAlert(
  user: User,
  groupId: string,
  groupName: string,
  resultId: string,
  patientName: string,
  fileNumber: string,
  testName: string
): Promise<void> {
  try {
    await createAnnouncement(user, {
      title: `Critical result: ${fileNumber}`.slice(0, ANNOUNCEMENT_TITLE_MAX),
      body: `${patientName} — ${testName} in ${groupName} was flagged CRITICAL.`.slice(0, ANNOUNCEMENT_BODY_MAX),
      priority: 'URGENT',
      targetAudience: 'DOCTORS',
      targetGroupIds: [groupId],
      type: 'CRITICAL_RESULT',
      relatedGroupId: groupId,
      relatedResultId: resultId,
    });
  } catch {
    // Non-fatal alert failure if rules haven't been updated yet
  }
}

export async function deleteAnnouncement(
  user: User,
  announcementId: string
): Promise<void> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner account can delete announcements.');
  }

  const path = `announcements/${announcementId}`;
  try {
    await deleteDoc(doc(db, 'announcements', announcementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function commitDeletesInBatches(
  refs: DocumentReference[],
  batchSize = 400
): Promise<void> {
  for (let i = 0; i < refs.length; i += batchSize) {
    const chunk = refs.slice(i, i + batchSize);
    const batch = writeBatch(db);
    chunk.forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

export async function toggleGroupLock(
  user: User,
  groupId: string,
  nextLocked: boolean
): Promise<void> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner account can lock or unlock lab groups.');
  }

  const path = `groups/${groupId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', groupId), {
      isLocked: nextLocked,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'public_groups', groupId),
      {
        groupId,
        isLocked: nextLocked,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribePublicGroups(
  onData: (groups: PublicGroupEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'public_groups';
  const q = query(collection(db, 'public_groups'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data() as Partial<PublicGroupEntry>;
          return {
            groupId: data.groupId || d.id,
            name: (data.name || '').trim(),
            isLocked: Boolean(data.isLocked),
            updatedAt: data.updatedAt,
          };
        })
        .filter((g) => Boolean(g.groupId) && Boolean(g.name))
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

/**
 * Ensures every existing group owned by the verified owner appears in public_groups
 * so patients can search directly from the single wall QR code without joining groups.
 */
export async function syncPublicGroupsDirectory(
  user: User,
  memberships: Membership[]
): Promise<void> {
  if (!isVerifiedOwner(user) || memberships.length === 0) return;
  try {
    const existingSnap = await getDocs(query(collection(db, 'public_groups'), limit(100)));
    const existingMap = new Map<string, Partial<PublicGroupEntry>>();
    existingSnap.docs.forEach((d) => {
      existingMap.set(d.id, d.data() as Partial<PublicGroupEntry>);
    });

    const batch = writeBatch(db);
    let pending = 0;

    for (const m of memberships) {
      if (!m.groupId || !m.groupName) continue;
      const existing = existingMap.get(m.groupId);
      if (existing && existing.name === m.groupName && typeof existing.isLocked === 'boolean') {
        continue;
      }
      let isLocked = Boolean(existing?.isLocked);
      let resolvedName = m.groupName;
      try {
        const gSnap = await getDoc(doc(db, 'groups', m.groupId));
        if (!gSnap.exists()) continue;
        const gData = gSnap.data() as Partial<LabGroup>;
        isLocked = Boolean(gData.isLocked);
        if (gData.name) resolvedName = gData.name;
      } catch {
        // skip unreadable doc
        continue;
      }
      batch.set(
        doc(db, 'public_groups', m.groupId),
        {
          groupId: m.groupId,
          name: resolvedName,
          isLocked,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      pending += 1;
    }

    if (pending > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('Could not backfill public_groups directory:', err);
  }
}

export async function deleteLabGroupPermanently(
  user: User,
  group: LabGroup,
  onProgress?: (status: string) => void
): Promise<void> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Only the verified LabPass owner account can permanently delete lab groups.');
  }

  const groupId = group.id;

  try {
    // 1. Delete all lab results and their attachments in safe batches
    onProgress?.('Removing lab results and attachments...');
    while (true) {
      const resultsSnap = await getDocs(
        query(collection(db, 'groups', groupId, 'lab_results'), limit(200))
      );
      if (resultsSnap.empty) break;

      const attachmentRefs: DocumentReference[] = [];
      const resultRefs: DocumentReference[] = [];

      for (const rDoc of resultsSnap.docs) {
        resultRefs.push(rDoc.ref);
        const attSnap = await getDocs(
          query(collection(db, 'groups', groupId, 'lab_results', rDoc.id, 'attachments'), limit(20))
        );
        attSnap.docs.forEach((aDoc) => attachmentRefs.push(aDoc.ref));
      }

      if (attachmentRefs.length > 0) {
        await commitDeletesInBatches(attachmentRefs);
      }
      if (resultRefs.length > 0) {
        await commitDeletesInBatches(resultRefs);
      }
    }

    // 2. Delete all non-owner member docs in safe batches (keep owner doc until final batch)
    onProgress?.('Removing group members...');
    const ownerMemberRef = doc(db, 'groups', groupId, 'members', user.uid);
    let sawOwnerMember = false;
    while (true) {
      const membersSnap = await getDocs(
        query(collection(db, 'groups', groupId, 'members'), limit(400))
      );
      if (membersSnap.empty) break;

      const nonOwnerRefs: DocumentReference[] = [];
      for (const mDoc of membersSnap.docs) {
        if (mDoc.id === user.uid) {
          sawOwnerMember = true;
        } else {
          nonOwnerRefs.push(mDoc.ref);
        }
      }

      if (nonOwnerRefs.length === 0) break;
      await commitDeletesInBatches(nonOwnerRefs);
    }

    // 3. Final atomic batch: owner member doc, join_code, owner membership bookmark, group doc
    onProgress?.('Deleting lab group...');
    const finalBatch = writeBatch(db);
    if (sawOwnerMember) {
      finalBatch.delete(ownerMemberRef);
    }
    if (group.joinCode) {
      finalBatch.delete(doc(db, 'join_codes', group.joinCode));
    }
    finalBatch.delete(doc(db, 'users', user.uid, 'memberships', groupId));
    finalBatch.delete(doc(db, 'public_groups', groupId));
    finalBatch.delete(doc(db, 'groups', groupId));
    await finalBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${groupId}`);
  }
}
