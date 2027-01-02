import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { LIMITS, PATTERNS } from '../lib/validation';
import type {
  AdminAuditAction,
  AdminAuditLogRecord,
  AdminAuditTargetType,
  AdminRoleKind,
  AdminRoleRecord,
  AnnouncementTone,
  PostComment,
  PostItem,
  PostReport,
  PostReportStatus,
  PrivateUserRecord,
  PublicProfile,
  StoryItem,
  SystemConfigRecord,
} from '../types';

export const OWNER_ADMIN_EMAIL = 'orbitdestek@gmail.com';

export interface AdminAccessStatus {
  isAdmin: boolean;
  isOwner: boolean;
  role: 'owner' | 'admin' | 'moderator' | null;
}

export const DEFAULT_SYSTEM_CONFIG: Omit<SystemConfigRecord, 'updatedBy' | 'updatedAt'> = {
  id: 'app',
  announcementEnabled: false,
  announcementTitle: '',
  announcementBody: '',
  announcementTone: 'info',
  maintenanceMode: false,
  registrationOpen: true,
  postingOpen: true,
  messagingOpen: true,
  slowModeSeconds: 0,
};

export function isOwnerAdminEmail(user: Pick<User, 'email' | 'emailVerified'> | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.trim().toLowerCase() === OWNER_ADMIN_EMAIL;
}

/**
 * Resolves the signed-in user's admin access against both verified email and Firestore `/admins/{uid}`.
 * Every privileged operation is independently enforced server-side by `firestore.rules`.
 */
export async function resolveAdminAccess(
  user: Pick<User, 'uid' | 'email' | 'emailVerified'> | null,
): Promise<AdminAccessStatus> {
  if (!user || !user.emailVerified) {
    return { isAdmin: false, isOwner: false, role: null };
  }
  if (isOwnerAdminEmail(user)) {
    return { isAdmin: true, isOwner: true, role: 'owner' };
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (!snap.exists()) {
      return { isAdmin: false, isOwner: false, role: null };
    }
    const data = snap.data() as Partial<AdminRoleRecord>;
    const role: AdminRoleKind = data.role === 'moderator' ? 'moderator' : 'admin';
    return { isAdmin: true, isOwner: false, role };
  } catch {
    return { isAdmin: false, isOwner: false, role: null };
  }
}

export interface AdminActor {
  uid: string;
  label: string;
}

function safeSummary(text: string): string {
  return text.trim().slice(0, 300) || 'Yönetici işlemi';
}

function safeActorLabel(label: string): string {
  const clean = label.trim().slice(0, 80);
  return clean.length >= 2 ? clean : 'Yönetici';
}

function safeTargetId(id: string): string {
  const clean = id.trim().slice(0, LIMITS.UID_MAX);
  return PATTERNS.ID.test(clean) ? clean : 'unknown';
}

async function writeAuditLog(params: {
  actor: AdminActor;
  action: AdminAuditAction;
  targetType: AdminAuditTargetType;
  targetId: string;
  summary: string;
}): Promise<void> {
  const logRef = doc(collection(db, 'adminAuditLogs'));
  await setDoc(logRef, {
    id: logRef.id,
    actorUid: params.actor.uid,
    actorLabel: safeActorLabel(params.actor.label),
    action: params.action,
    targetType: params.targetType,
    targetId: safeTargetId(params.targetId),
    summary: safeSummary(params.summary),
    createdAt: serverTimestamp(),
  });
}

export interface AdminOverviewCounts {
  usersCount: number;
  postsCount: number;
  storiesCount: number;
  reportsCount: number;
  adminsCount: number;
}

export async function fetchAdminOverviewCounts(): Promise<AdminOverviewCounts> {
  const [usersRes, postsRes, storiesRes, reportsRes, adminsRes] = await Promise.allSettled([
    getCountFromServer(collection(db, 'profiles')),
    getCountFromServer(collection(db, 'posts')),
    getCountFromServer(collection(db, 'stories')),
    getCountFromServer(collection(db, 'postReports')),
    getCountFromServer(collection(db, 'admins')),
  ]);

  return {
    usersCount: usersRes.status === 'fulfilled' ? usersRes.value.data().count : 0,
    postsCount: postsRes.status === 'fulfilled' ? postsRes.value.data().count : 0,
    storiesCount: storiesRes.status === 'fulfilled' ? storiesRes.value.data().count : 0,
    reportsCount: reportsRes.status === 'fulfilled' ? reportsRes.value.data().count : 0,
    adminsCount: (adminsRes.status === 'fulfilled' ? adminsRes.value.data().count : 0) + 1,
  };
}

export async function fetchAdminProfiles(maxCount = 200): Promise<PublicProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'profiles'), limit(maxCount)));
    return snap.docs
      .map((d) => d.data() as PublicProfile)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'profiles');
  }
}

export async function fetchAdminPrivateUsers(maxCount = 200): Promise<Map<string, PrivateUserRecord>> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(maxCount)));
    const map = new Map<string, PrivateUserRecord>();
    for (const d of snap.docs) {
      const rec = d.data() as PrivateUserRecord;
      map.set(rec.uid || d.id, rec);
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchAdminPosts(maxCount = 200): Promise<PostItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(maxCount)),
    );
    return snap.docs.map((d) => d.data() as PostItem);
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'posts'), limit(maxCount)));
      return snap.docs
        .map((d) => d.data() as PostItem)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, 'posts');
    }
  }
}

export async function fetchAdminStories(maxCount = 150): Promise<StoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'stories'), limit(maxCount)));
    return snap.docs
      .map((d) => d.data() as StoryItem)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'stories');
  }
}

export async function fetchAdminReports(maxCount = 200): Promise<PostReport[]> {
  try {
    const snap = await getDocs(query(collection(db, 'postReports'), limit(maxCount)));
    return snap.docs
      .map((d) => d.data() as PostReport)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'postReports');
  }
}

export async function fetchAdminRoles(): Promise<AdminRoleRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(100)));
    return snap.docs
      .map((d) => d.data() as AdminRoleRecord)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function fetchAdminAuditLogs(maxCount = 150): Promise<AdminAuditLogRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(maxCount)),
    );
    return snap.docs.map((d) => d.data() as AdminAuditLogRecord);
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'adminAuditLogs'), limit(maxCount)));
      return snap.docs
        .map((d) => d.data() as AdminAuditLogRecord)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, 'adminAuditLogs');
    }
  }
}

export async function fetchSystemConfig(): Promise<SystemConfigRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'systemConfig', 'app'));
    if (!snap.exists()) return null;
    return snap.data() as SystemConfigRecord;
  } catch {
    return null;
  }
}

export async function saveSystemConfig(params: {
  actor: AdminActor;
  announcementEnabled: boolean;
  announcementTitle: string;
  announcementBody: string;
  announcementTone: AnnouncementTone;
  maintenanceMode: boolean;
  registrationOpen: boolean;
  postingOpen?: boolean;
  messagingOpen?: boolean;
  slowModeSeconds?: number;
}): Promise<SystemConfigRecord> {
  const ref = doc(db, 'systemConfig', 'app');
  const existing = await getDoc(ref);
  const rawSlow = Number(params.slowModeSeconds ?? 0);
  const clampedSlow = Number.isFinite(rawSlow)
    ? Math.max(0, Math.min(300, Math.round(rawSlow)))
    : 0;
  const payload = {
    id: 'app' as const,
    announcementEnabled: Boolean(params.announcementEnabled),
    announcementTitle: params.announcementTitle.trim().slice(0, 80),
    announcementBody: params.announcementBody.trim().slice(0, 320),
    announcementTone: params.announcementTone,
    maintenanceMode: Boolean(params.maintenanceMode),
    registrationOpen: Boolean(params.registrationOpen),
    postingOpen: params.postingOpen !== false,
    messagingOpen: params.messagingOpen !== false,
    slowModeSeconds: clampedSlow,
    updatedBy: params.actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existing.exists()) {
      await updateDoc(ref, {
        announcementEnabled: payload.announcementEnabled,
        announcementTitle: payload.announcementTitle,
        announcementBody: payload.announcementBody,
        announcementTone: payload.announcementTone,
        maintenanceMode: payload.maintenanceMode,
        registrationOpen: payload.registrationOpen,
        postingOpen: payload.postingOpen,
        messagingOpen: payload.messagingOpen,
        slowModeSeconds: payload.slowModeSeconds,
        updatedBy: payload.updatedBy,
        updatedAt: payload.updatedAt,
      });
    } else {
      await setDoc(ref, payload);
    }

    await writeAuditLog({
      actor: params.actor,
      action: 'update_config',
      targetType: 'config',
      targetId: 'app',
      summary: `Sistem ayarları güncellendi (Bakım: ${payload.maintenanceMode ? 'Açık' : 'Kapalı'}, Kayıt: ${payload.registrationOpen ? 'Açık' : 'Kapalı'}, Paylaşım: ${payload.postingOpen ? 'Açık' : 'Kapalı'}, Sohbet: ${payload.messagingOpen ? 'Açık' : 'Kapalı'}, Yavaş mod: ${payload.slowModeSeconds}sn).`,
    });

    const fresh = await getDoc(ref);
    return fresh.data() as SystemConfigRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'systemConfig/app');
  }
}

export async function adminDeletePost(params: {
  actor: AdminActor;
  post: PostItem;
  reason?: string;
}): Promise<void> {
  const postRef = doc(db, 'posts', params.post.id);
  const profileRef = doc(db, 'profiles', params.post.authorId);

  try {
    const profileSnap = await getDoc(profileRef);
    const currentCount = profileSnap.exists()
      ? Number((profileSnap.data() as { postsCount?: unknown }).postsCount ?? 0)
      : 0;

    const batch = writeBatch(db);
    batch.delete(postRef);
    if (profileSnap.exists() && currentCount > 0) {
      batch.update(profileRef, {
        postsCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    const snippet = params.post.content.trim().slice(0, 60);
    await writeAuditLog({
      actor: params.actor,
      action: 'delete_post',
      targetType: 'post',
      targetId: params.post.id,
      summary: `@${params.post.authorUsername} kullanıcısının gönderisi silindi${params.reason ? ` (${params.reason.slice(0, 60)})` : ''}: "${snippet}"`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${params.post.id}`);
  }
}

export async function adminDeleteStory(params: {
  actor: AdminActor;
  story: StoryItem;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stories', params.story.id));
    await writeAuditLog({
      actor: params.actor,
      action: 'delete_story',
      targetType: 'story',
      targetId: params.story.id,
      summary: `@${params.story.authorUsername} kullanıcısının hikâyesi silindi (${params.story.visibility}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stories/${params.story.id}`);
  }
}

export async function adminFetchPostComments(postId: string): Promise<PostComment[]> {
  try {
    const snap = await getDocs(query(collection(db, 'posts', postId, 'comments'), limit(100)));
    return snap.docs
      .map((d) => d.data() as PostComment)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `posts/${postId}/comments`);
  }
}

export async function adminDeleteComment(params: {
  actor: AdminActor;
  postId: string;
  comment: PostComment;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'posts', params.postId, 'comments', params.comment.id));
    await writeAuditLog({
      actor: params.actor,
      action: 'delete_comment',
      targetType: 'comment',
      targetId: params.comment.id,
      summary: `@${params.comment.authorUsername} kullanıcısının yorumu silindi: "${params.comment.text.slice(0, 60)}"`,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `posts/${params.postId}/comments/${params.comment.id}`,
    );
  }
}

export async function adminModerateProfile(params: {
  actor: AdminActor;
  profile: PublicProfile;
  bio?: string;
  clearPhoto?: boolean;
  clearBanner?: boolean;
  displayName?: string;
  isMuted?: boolean;
}): Promise<void> {
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const changes: string[] = [];

  if (params.bio !== undefined) {
    patch.bio = params.bio.trim().slice(0, LIMITS.BIO_MAX);
    changes.push('biyografi');
  }
  if (params.displayName !== undefined) {
    const nextName = params.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX);
    if (nextName.length < LIMITS.DISPLAY_NAME_MIN) {
      throw new Error(`Görünen ad en az ${LIMITS.DISPLAY_NAME_MIN} karakter olmalı.`);
    }
    patch.displayName = nextName;
    changes.push('görünen ad');
  }
  if (params.clearPhoto) {
    patch.photoURL = '';
    changes.push('profil fotoğrafı sıfırlandı');
  }
  if (params.clearBanner) {
    patch.bannerURL = '';
    changes.push('arka plan sıfırlandı');
  }
  if (typeof params.isMuted === 'boolean' && params.isMuted !== Boolean(params.profile.isMuted)) {
    patch.isMuted = params.isMuted;
    changes.push(params.isMuted ? 'hesap susturuldu' : 'susturma kaldırıldı');
  }

  try {
    await updateDoc(doc(db, 'profiles', params.profile.uid), patch);
    await writeAuditLog({
      actor: params.actor,
      action: 'update_profile',
      targetType: 'profile',
      targetId: params.profile.uid,
      summary: `@${params.profile.username} profili düzenlendi (${changes.join(', ') || 'güncelleme'}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${params.profile.uid}`);
  }
}

export async function adminUpdateReportStatus(params: {
  actor: AdminActor;
  report: PostReport;
  status: PostReportStatus;
  resolutionNote?: string;
}): Promise<void> {
  const note = (params.resolutionNote ?? '').trim().slice(0, 300);
  try {
    await updateDoc(doc(db, 'postReports', params.report.id), {
      status: params.status,
      reviewedBy: params.actor.uid,
      reviewedAt: serverTimestamp(),
      resolutionNote: note,
    });
    await writeAuditLog({
      actor: params.actor,
      action: params.status === 'dismissed' ? 'dismiss_report' : 'resolve_report',
      targetType: 'report',
      targetId: params.report.id,
      summary: `Şikâyet (${params.report.reason}) "${params.status === 'resolved' ? 'Çözüldü' : params.status === 'dismissed' ? 'Reddedildi' : 'Yeniden açıldı'}" olarak işaretlendi${note ? ` · ${note}` : ''}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `postReports/${params.report.id}`);
  }
}

export async function adminDeleteReport(params: {
  actor: AdminActor;
  report: PostReport;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'postReports', params.report.id));
    await writeAuditLog({
      actor: params.actor,
      action: 'delete_report',
      targetType: 'report',
      targetId: params.report.id,
      summary: `Şikâyet kaydı silindi (${params.report.reason}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `postReports/${params.report.id}`);
  }
}

export async function ownerGrantAdminRole(params: {
  actor: AdminActor;
  targetUid: string;
  role: AdminRoleKind;
  label: string;
}): Promise<AdminRoleRecord> {
  const cleanUid = params.targetUid.trim();
  if (!cleanUid || !PATTERNS.ID.test(cleanUid) || cleanUid.length > LIMITS.UID_MAX) {
    throw new Error('Geçerli bir Firebase UID girin (harf, rakam, _ veya -).');
  }
  const cleanLabel = params.label.trim().slice(0, 80);
  const roleRef = doc(db, 'admins', cleanUid);

  try {
    const existing = await getDoc(roleRef);
    if (existing.exists()) {
      await updateDoc(roleRef, {
        role: params.role,
        label: cleanLabel,
      });
    } else {
      await setDoc(roleRef, {
        uid: cleanUid,
        role: params.role,
        label: cleanLabel,
        grantedBy: params.actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    await writeAuditLog({
      actor: params.actor,
      action: 'grant_admin',
      targetType: 'admin',
      targetId: cleanUid,
      summary: `${cleanLabel || cleanUid} kullanıcısına "${params.role === 'admin' ? 'Yönetici' : 'Moderatör'}" yetkisi verildi.`,
    });

    const fresh = await getDoc(roleRef);
    return fresh.data() as AdminRoleRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${cleanUid}`);
  }
}

export async function ownerRevokeAdminRole(params: {
  actor: AdminActor;
  record: AdminRoleRecord;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', params.record.uid));
    await writeAuditLog({
      actor: params.actor,
      action: 'revoke_admin',
      targetType: 'admin',
      targetId: params.record.uid,
      summary: `${params.record.label || params.record.uid} yönetici yetkisi kaldırıldı.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${params.record.uid}`);
  }
}

/**
 * Neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) before quoting CSV cells.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${trimmed.replace(/"/g, '""')}"`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
