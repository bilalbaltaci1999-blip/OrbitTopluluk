export type NotificationLevel = 'all' | 'personalized' | 'none';

export interface MemberNotificationPrefs {
  posts: NotificationLevel;
  live: NotificationLevel;
}

interface StoredMemberPrefs {
  notifications: Record<string, MemberNotificationPrefs>;
  blockedIds: string[];
}

const DEFAULT_NOTIFICATION_PREFS: MemberNotificationPrefs = {
  posts: 'personalized',
  live: 'personalized',
};

function getStorageKey(ownerUid: string): string {
  return `orbit_member_prefs_${ownerUid}`;
}

function readAll(ownerUid: string): StoredMemberPrefs {
  if (typeof window === 'undefined' || !ownerUid) {
    return { notifications: {}, blockedIds: [] };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(ownerUid));
    if (!raw) return { notifications: {}, blockedIds: [] };
    const parsed = JSON.parse(raw) as Partial<StoredMemberPrefs>;
    return {
      notifications:
        parsed.notifications && typeof parsed.notifications === 'object'
          ? parsed.notifications
          : {},
      blockedIds: Array.isArray(parsed.blockedIds)
        ? parsed.blockedIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return { notifications: {}, blockedIds: [] };
  }
}

function writeAll(ownerUid: string, next: StoredMemberPrefs): void {
  if (typeof window === 'undefined' || !ownerUid) return;
  try {
    window.localStorage.setItem(getStorageKey(ownerUid), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMemberNotificationPrefs(
  ownerUid: string,
  targetUid: string,
): MemberNotificationPrefs {
  const data = readAll(ownerUid);
  const entry = data.notifications[targetUid];
  if (!entry) return { ...DEFAULT_NOTIFICATION_PREFS };
  const valid = (v: unknown): v is NotificationLevel =>
    v === 'all' || v === 'personalized' || v === 'none';
  return {
    posts: valid(entry.posts) ? entry.posts : 'personalized',
    live: valid(entry.live) ? entry.live : 'personalized',
  };
}

export function saveMemberNotificationPrefs(
  ownerUid: string,
  targetUid: string,
  patch: Partial<MemberNotificationPrefs>,
): MemberNotificationPrefs {
  const data = readAll(ownerUid);
  const current = loadMemberNotificationPrefs(ownerUid, targetUid);
  const merged: MemberNotificationPrefs = {
    posts: patch.posts ?? current.posts,
    live: patch.live ?? current.live,
  };
  data.notifications[targetUid] = merged;
  writeAll(ownerUid, data);
  return merged;
}

export function loadBlockedMemberIds(ownerUid: string): Set<string> {
  return new Set(readAll(ownerUid).blockedIds);
}

export function setMemberBlocked(
  ownerUid: string,
  targetUid: string,
  blocked: boolean,
): boolean {
  const data = readAll(ownerUid);
  const set = new Set(data.blockedIds);
  if (blocked) set.add(targetUid);
  else set.delete(targetUid);
  data.blockedIds = Array.from(set);
  writeAll(ownerUid, data);
  return blocked;
}
