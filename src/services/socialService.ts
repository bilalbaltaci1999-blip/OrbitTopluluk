import {
  arrayRemove,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, reconnectFirestore } from '../firebase';
import type {
  AuthProviderKind,
  ChatMessage,
  FollowRelation,
  GroupChat,
  PostCategory,
  PostComment,
  PostItem,
  ProfileViewRecord,
  PublicProfile,
  StoryHighlight,
  StoryItem,
  StoryTheme,
  StoryVisibility,
} from '../types';
import { getIdentityChangeCooldown, LIMITS, validatePhotoUrl } from '../lib/validation';
import { EXPIRY_DURATION_MS, isStoryExpired } from '../lib/expiration';
import { isPresetBanner } from '../lib/profileBanners';
import { parseReply } from '../lib/chatReply';
import { validateStoryAudioInput } from '../lib/storyAudio';
import {
  assertActionAllowed,
  checkContentSafety,
  recordSafeAction,
  SafetyError,
} from '../lib/contentSafety';

function isTransientOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  const code = (error as { code?: unknown }).code;
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to get document because the client is offline')
  );
}

export async function fetchUserProfile(uid: string): Promise<PublicProfile | null> {
  const path = `profiles/${uid}`;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const snap = await getDoc(doc(db, 'profiles', uid));
      if (!snap.exists()) return null;
      return snap.data() as PublicProfile;
    } catch (error) {
      if (isTransientOfflineError(error) && attempt < maxAttempts) {
        await reconnectFirestore();
        await new Promise((resolve) => window.setTimeout(resolve, 400 * attempt));
        continue;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
  return null;
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const path = `usernames/${username}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', username));
    return !snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createAccountProfile(params: {
  uid: string;
  email: string;
  authProvider: AuthProviderKind;
  username: string;
  displayName: string;
  bio: string;
  location: string;
  photoURL: string;
}): Promise<PublicProfile> {
  const batch = writeBatch(db);
  const userRef = doc(db, 'users', params.uid);
  const usernameRef = doc(db, 'usernames', params.username);
  const profileRef = doc(db, 'profiles', params.uid);

  const safeEmail = params.email.trim().slice(0, LIMITS.EMAIL_MAX);
  const safeDisplayName = params.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX);
  const safeBio = params.bio.trim().slice(0, LIMITS.BIO_MAX);
  const safeLocation = params.location.trim().slice(0, LIMITS.LOCATION_MAX);
  const safePhotoURL = params.photoURL.trim();
  if (safePhotoURL.length > LIMITS.AVATAR_DATA_MAX) {
    throw new Error('invalid-argument: Fotoğraf boyutu çok büyük.');
  }

  batch.set(userRef, {
    uid: params.uid,
    email: safeEmail,
    authProvider: params.authProvider,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(usernameRef, {
    uid: params.uid,
    createdAt: serverTimestamp(),
  });

  batch.set(profileRef, {
    uid: params.uid,
    username: params.username,
    displayName: safeDisplayName,
    bio: safeBio,
    location: safeLocation,
    photoURL: safePhotoURL,
    visibility: 'public',
    postsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    const created = await getDoc(profileRef);
    return created.data() as PublicProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${params.uid}`);
  }
}

export async function updateUserProfile(params: {
  uid: string;
  displayName?: string;
  previousDisplayName?: string;
  displayNameUpdatedAt?: PublicProfile['displayNameUpdatedAt'];
  bio?: string;
  photoURL?: string;
  bannerURL?: string;
  profileViewsEnabled?: boolean;
}): Promise<{ displayNameUpdatedAt?: PublicProfile['displayNameUpdatedAt'] }> {
  const path = `profiles/${params.uid}`;
  const profileRef = doc(db, 'profiles', params.uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  let didChangeDisplayName = false;
  if (params.displayName !== undefined) {
    const trimmedName = params.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX);
    const isActuallyDifferent =
      params.previousDisplayName === undefined ||
      trimmedName !== params.previousDisplayName;

    if (isActuallyDifferent) {
      const cooldown = getIdentityChangeCooldown(params.displayNameUpdatedAt);
      if (!cooldown.canChange) {
        throw new Error(
          `Görünen ad 7 günde yalnızca bir kez değiştirilebilir. ${cooldown.remainingLabel} sonra tekrar deneyebilirsiniz.`,
        );
      }
      payload.displayName = trimmedName;
      payload.displayNameUpdatedAt = serverTimestamp();
      didChangeDisplayName = true;
    }
  }
  if (params.bio !== undefined) {
    payload.bio = params.bio.trim().slice(0, LIMITS.BIO_MAX);
  }
  if (params.photoURL !== undefined) {
    const trimmedPhoto = params.photoURL.trim();
    if (trimmedPhoto.length > LIMITS.AVATAR_DATA_MAX) {
      throw new Error('invalid-argument: Fotoğraf boyutu çok büyük.');
    }
    payload.photoURL = trimmedPhoto;
  }
  if (params.bannerURL !== undefined) {
    const trimmedBanner = params.bannerURL.trim();
    if (
      trimmedBanner &&
      !isPresetBanner(trimmedBanner) &&
      trimmedBanner.length > LIMITS.IMAGE_DATA_MAX
    ) {
      throw new Error('invalid-argument: Arka plan fotoğrafı boyutu çok büyük.');
    }
    payload.bannerURL = trimmedBanner;
  }
  if (typeof params.profileViewsEnabled === 'boolean') {
    payload.profileViewsEnabled = params.profileViewsEnabled;
  }

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await updateDoc(profileRef, payload);
      if (didChangeDisplayName) {
        try {
          const fresh = await getDoc(profileRef);
          const freshData = fresh.data() as PublicProfile | undefined;
          if (freshData?.displayNameUpdatedAt) {
            return { displayNameUpdatedAt: freshData.displayNameUpdatedAt };
          }
        } catch {
          // Fall through to caller's optimistic Timestamp.now()
        }
      }
      return {};
    } catch (error) {
      if (isTransientOfflineError(error) && attempt < maxAttempts) {
        await reconnectFirestore();
        await new Promise((resolve) => window.setTimeout(resolve, 400));
        continue;
      }
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
  return {};
}

export async function updateProfileLink(
  uid: string,
  key: 'website' | 'instagram' | 'tiktok' | 'youtube' | 'x',
  value: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'profiles', uid), { [key]: value, updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function changeUsername(params: {
  uid: string;
  currentUsername: string;
  newUsername: string;
  usernameUpdatedAt?: PublicProfile['usernameUpdatedAt'];
}): Promise<{ username: string; usernameUpdatedAt?: PublicProfile['usernameUpdatedAt'] }> {
  const path = `profiles/${params.uid}`;
  const cleanNext = params.newUsername.trim();
  if (cleanNext === params.currentUsername) {
    return { username: params.currentUsername, usernameUpdatedAt: params.usernameUpdatedAt };
  }

  const cooldown = getIdentityChangeCooldown(params.usernameUpdatedAt);
  if (!cooldown.canChange) {
    throw new Error(
      `Kullanıcı adı 7 günde yalnızca bir kez değiştirilebilir. ${cooldown.remainingLabel} sonra tekrar deneyebilirsiniz.`,
    );
  }

  const available = await isUsernameAvailable(cleanNext);
  if (!available) {
    throw new Error('Bu kullanıcı adı alınmış. Lütfen farklı bir kullanıcı adı seçin.');
  }

  const profileRef = doc(db, 'profiles', params.uid);
  const oldUsernameRef = doc(db, 'usernames', params.currentUsername);
  const newUsernameRef = doc(db, 'usernames', cleanNext);

  const batch = writeBatch(db);
  batch.delete(oldUsernameRef);
  batch.set(newUsernameRef, {
    uid: params.uid,
    createdAt: serverTimestamp(),
  });
  batch.update(profileRef, {
    username: cleanNext,
    usernameUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    try {
      const fresh = await getDoc(profileRef);
      const freshData = fresh.data() as PublicProfile | undefined;
      return {
        username: freshData?.username ?? cleanNext,
        usernameUpdatedAt: freshData?.usernameUpdatedAt,
      };
    } catch {
      return { username: cleanNext };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPublicPosts(category?: PostCategory | 'Tümü'): Promise<PostItem[]> {
  const path = 'posts';
  try {
    const constraints: QueryConstraint[] = [where('visibility', '==', 'public')];
    if (category && category !== 'Tümü') {
      constraints.push(where('category', '==', category));
    }
    constraints.push(orderBy('createdAt', 'desc'), limit(40));

    const snap = await getDocs(query(collection(db, path), ...constraints));
    return snap.docs.map((d) => d.data() as PostItem);
  } catch (error) {
    // Fallback without orderBy if composite index is still building
    if (error instanceof Error && error.message.toLowerCase().includes('index')) {
      try {
        const fallbackConstraints: QueryConstraint[] = [
          where('visibility', '==', 'public'),
          limit(40),
        ];
        if (category && category !== 'Tümü') {
          fallbackConstraints.push(where('category', '==', category));
        }
        const snap = await getDocs(query(collection(db, path), ...fallbackConstraints));
        const items = snap.docs.map((d) => d.data() as PostItem);
        return items.sort((a, b) => {
          const tA = a.createdAt?.toMillis() ?? 0;
          const tB = b.createdAt?.toMillis() ?? 0;
          return tB - tA;
        });
      } catch (innerError) {
        handleFirestoreError(innerError, OperationType.LIST, path);
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserPosts(authorId: string): Promise<PostItem[]> {
  const path = 'posts';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      where('authorId', '==', authorId),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PostItem)
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicMembers(): Promise<PublicProfile[]> {
  const path = 'profiles';
  try {
    const q = query(collection(db, path), where('visibility', '==', 'public'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PublicProfile)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPost(params: {
  profile: PublicProfile;
  content: string;
  category: PostCategory;
}): Promise<PostItem> {
  const safeContent = params.content.trim().slice(0, LIMITS.POST_CONTENT_MAX);
  assertActionAllowed('post', safeContent);

  const postRef = doc(collection(db, 'posts'));
  const profileRef = doc(db, 'profiles', params.profile.uid);

  const batch = writeBatch(db);
  batch.set(postRef, {
    id: postRef.id,
    authorId: params.profile.uid,
    authorName: params.profile.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
    authorUsername: params.profile.username,
    authorPhotoURL: params.profile.photoURL,
    content: safeContent,
    category: params.category,
    visibility: 'public',
    likesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(profileRef, {
    postsCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    recordSafeAction('post', safeContent);
    const createdSnap = await getDoc(postRef);
    return createdSnap.data() as PostItem;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `posts/${postRef.id}`);
  }
}

export async function updatePost(params: {
  postId: string;
  content: string;
  category: PostCategory;
}): Promise<void> {
  const path = `posts/${params.postId}`;
  const safeContent = params.content.trim().slice(0, LIMITS.POST_CONTENT_MAX);
  const safetyErr = checkContentSafety(safeContent);
  if (safetyErr) throw new SafetyError(safetyErr);
  try {
    await updateDoc(doc(db, 'posts', params.postId), {
      content: safeContent,
      category: params.category,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePost(postId: string, authorId: string): Promise<void> {
  const postRef = doc(db, 'posts', postId);
  const profileRef = doc(db, 'profiles', authorId);

  try {
    const profileSnap = await getDoc(profileRef);
    const currentCount = profileSnap.exists()
      ? Number((profileSnap.data() as { postsCount?: unknown }).postsCount ?? 0)
      : 0;
    const batch = writeBatch(db);
    batch.delete(postRef);
    if (currentCount > 0) {
      batch.update(profileRef, {
        postsCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${postId}`);
  }
}

export async function fetchUserLikedPostIds(postIds: string[], uid: string): Promise<Set<string>> {
  const liked = new Set<string>();
  const checks = postIds.map(async (postId) => {
    try {
      const snap = await getDoc(doc(db, 'posts', postId, 'likes', uid));
      if (snap.exists()) liked.add(postId);
    } catch {
      // Ignore single doc check failures silently
    }
  });
  await Promise.all(checks);
  return liked;
}

export async function togglePostLike(params: {
  postId: string;
  uid: string;
  currentlyLiked: boolean;
}): Promise<boolean> {
  const postRef = doc(db, 'posts', params.postId);
  const likeRef = doc(db, 'posts', params.postId, 'likes', params.uid);
  const batch = writeBatch(db);

  if (params.currentlyLiked) {
    batch.delete(likeRef);
    batch.update(postRef, {
      likesCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(likeRef, {
      uid: params.uid,
      postId: params.postId,
      createdAt: serverTimestamp(),
    });
    batch.update(postRef, {
      likesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return !params.currentlyLiked;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `posts/${params.postId}/likes/${params.uid}`);
  }
}

export async function fetchUserChats(uid: string): Promise<GroupChat[]> {
  const path = 'chats';
  try {
    const q = query(
      collection(db, path),
      where('memberIds', 'array-contains', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as GroupChat)
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createGroupChat(params: {
  creator: PublicProfile;
  selectedMembers: PublicProfile[];
  customName: string;
}): Promise<GroupChat> {
  const chatRef = doc(collection(db, 'chats'));
  const otherMembers = params.selectedMembers.filter((m) => m.uid !== params.creator.uid);
  const memberIds = Array.from(
    new Set([params.creator.uid, ...otherMembers.map((m) => m.uid)]),
  ).slice(0, 30);
  if (memberIds.length < 2) {
    throw new Error('Sohbet oluşturmak için en az bir başka üye seçmelisiniz.');
  }

  const defaultName =
    otherMembers.length === 1
      ? otherMembers[0].displayName
      : otherMembers
          .slice(0, 3)
          .map((m) => m.displayName.split(' ')[0])
          .join(', ') +
        (otherMembers.length > 3 ? ` +${otherMembers.length - 3}` : '');

  const name = (params.customName.trim() || defaultName || 'Grup Sohbeti').slice(0, 60);

  const batch = writeBatch(db);
  batch.set(chatRef, {
    id: chatRef.id,
    name,
    createdBy: params.creator.uid,
    memberIds,
    lastMessageText: '',
    lastMessageSenderId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    const snap = await getDoc(chatRef);
    return snap.data() as GroupChat;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chats/${chatRef.id}`);
  }
}

export async function renameGroupChat(chatId: string, name: string): Promise<string> {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) throw new Error('Grup adı boş olamaz.');
  const path = `chats/${chatId}`;
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      name: trimmed,
      updatedAt: serverTimestamp(),
    });
    return trimmed;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToChatMessages(
  chatId: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError: () => void,
): Unsubscribe {
  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'asc'),
    limitToLast(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as ChatMessage);
      onMessages(items);
    },
    () => {
      onError();
    },
  );
}

export async function sendChatMessage(params: {
  chatId: string;
  sender: PublicProfile;
  text: string;
}): Promise<void> {
  const rawTrimmed = params.text.trim();
  const isImageMsg = rawTrimmed.startsWith('[IMG]');
  let trimmed = rawTrimmed;
  let previewText = rawTrimmed.slice(0, 240);

  let safetyCheckText = '';
  if (isImageMsg) {
    const rest = rawTrimmed.slice(5);
    const newlineIdx = rest.indexOf('\n');
    const urlPart = (newlineIdx === -1 ? rest : rest.slice(0, newlineIdx)).trim();
    const rawCaption = newlineIdx === -1 ? '' : rest.slice(newlineIdx + 1).trim();
    const header = `[IMG]${urlPart}`;
    if (!urlPart || header.length > LIMITS.CHAT_MESSAGE_MAX) {
      throw new Error('Fotoğraf boyutu sohbet mesajı sınırını aşıyor.');
    }
    const photoErr = validatePhotoUrl(urlPart, LIMITS.CHAT_MESSAGE_MAX);
    if (photoErr) {
      throw new Error(photoErr);
    }
    const maxCaptionLen = Math.max(
      0,
      Math.min(380, LIMITS.CHAT_MESSAGE_MAX - header.length - 1),
    );
    const safeCaption =
      maxCaptionLen > 0 ? rawCaption.slice(0, maxCaptionLen).trim() : '';
    trimmed = safeCaption ? `${header}\n${safeCaption}` : header;
    previewText = safeCaption ? `Fotoğraf: ${safeCaption}`.slice(0, 240) : '[IMG]';
    safetyCheckText = safeCaption;
  } else {
    // Yanıt başlığı için ek pay bırakılır
    trimmed = rawTrimmed.slice(0, parseReply(rawTrimmed).reply ? 1200 : 1000);
    previewText = parseReply(trimmed).body.slice(0, 240);
    safetyCheckText = parseReply(trimmed).body;
  }
  if (!trimmed) return;
  assertActionAllowed('chat', safetyCheckText);

  const chatRef = doc(db, 'chats', params.chatId);
  const messageRef = doc(collection(db, 'chats', params.chatId, 'messages'));
  const batch = writeBatch(db);

  batch.set(messageRef, {
    id: messageRef.id,
    chatId: params.chatId,
    senderId: params.sender.uid,
    senderName: params.sender.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
    senderUsername: params.sender.username,
    senderPhotoURL: params.sender.photoURL,
    text: trimmed,
    createdAt: serverTimestamp(),
  });

  batch.update(chatRef, {
    lastMessageText: previewText,
    lastMessageSenderId: params.sender.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    recordSafeAction('chat', safetyCheckText || '[img]');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${params.chatId}/messages`);
  }
}

export async function deleteChatMessage(params: {
  chatId: string;
  messageId: string;
  uid: string;
  isLast: boolean;
}): Promise<void> {
  const path = `chats/${params.chatId}/messages/${params.messageId}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'chats', params.chatId, 'messages', params.messageId));
  // Sohbet listesindeki önizlemede silinen metin kalmasın.
  if (params.isLast) {
    batch.update(doc(db, 'chats', params.chatId), {
      lastMessageText: 'Mesaj silindi',
      lastMessageSenderId: params.uid,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cleanupExpiredStories(
  expiredStories: StoryItem[],
  ownerUid: string,
): Promise<void> {
  const mine = expiredStories.filter((s) => s.authorId === ownerUid && s.id);
  if (mine.length === 0) return;
  await Promise.allSettled(
    mine.map((story) => deleteDoc(doc(db, 'stories', story.id))),
  );
}

// Süresi dolmamış hikâyeleri sunucuda filtreler. Dizin henüz yayınlanmadıysa eski sorguya döner.
async function getStoryDocs(...constraints: QueryConstraint[]) {
  const stories = collection(db, 'stories');
  // 5 dakikalık pay: cihaz saati geri kalsa bile sorgu güvenlik kuralıyla uyumlu kalır.
  const minExpiry = Timestamp.fromMillis(Date.now() + 5 * 60 * 1000);
  try {
    return await getDocs(
      query(stories, ...constraints, where('expiresAt', '>', minExpiry), limit(60)),
    );
  } catch {
    return await getDocs(query(stories, ...constraints, limit(200)));
  }
}

export async function fetchPublicStories(): Promise<StoryItem[]> {
  const path = 'stories';
  try {
    const snap = await getStoryDocs(where('visibility', '==', 'public'));
    const now = Date.now();
    return snap.docs
      .map((d) => d.data() as StoryItem)
      .filter((story) => !isStoryExpired(story, now))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFriendsStories(uid: string): Promise<StoryItem[]> {
  const path = 'stories';
  try {
    const snap = await getStoryDocs(
      where('visibility', '==', 'friends'),
      where('allowedViewerIds', 'array-contains', uid),
    );
    const now = Date.now();
    return snap.docs
      .map((d) => d.data() as StoryItem)
      .filter((story) => !isStoryExpired(story, now))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCloseFriendsStories(uid: string): Promise<StoryItem[]> {
  const path = 'stories';
  try {
    const snap = await getStoryDocs(
      where('visibility', '==', 'close_friends'),
      where('allowedViewerIds', 'array-contains', uid),
    );
    const now = Date.now();
    return snap.docs
      .map((d) => d.data() as StoryItem)
      .filter((story) => !isStoryExpired(story, now))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStory(params: {
  profile: PublicProfile;
  text: string;
  theme: StoryTheme;
  imageURL: string;
  audioURL?: string;
  audioTitle?: string;
}): Promise<StoryItem> {
  const storyRef = doc(collection(db, 'stories'));
  const safeText = params.text.trim().slice(0, 280);
  assertActionAllowed('story', safeText);
  const safeImageURL = params.imageURL.trim().slice(0, LIMITS.IMAGE_DATA_MAX);
  const safeAudioURL = (params.audioURL ?? '').trim().slice(0, LIMITS.PHOTO_URL_MAX);
  if (safeAudioURL) {
    const audioErr = validateStoryAudioInput(safeAudioURL);
    if (audioErr) throw new Error(audioErr);
  }
  const safeAudioTitle = (params.audioTitle ?? '').trim().slice(0, 80);
  const expiresAt = Timestamp.fromMillis(Date.now() + EXPIRY_DURATION_MS);

  const batch = writeBatch(db);
  batch.set(storyRef, {
    id: storyRef.id,
    authorId: params.profile.uid,
    authorName: params.profile.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
    authorUsername: params.profile.username,
    authorPhotoURL: params.profile.photoURL,
    text: safeText,
    theme: params.theme,
    imageURL: safeImageURL,
    ...(safeAudioURL ? { audioURL: safeAudioURL, audioTitle: safeAudioTitle } : {}),
    visibility: 'public',
    createdAt: serverTimestamp(),
    expiresAt,
  });

  try {
    await batch.commit();
    recordSafeAction('story', safeText);
    const createdSnap = await getDoc(storyRef);
    return createdSnap.data() as StoryItem;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stories/${storyRef.id}`);
  }
}

export async function deleteStory(storyId: string): Promise<void> {
  const path = `stories/${storyId}`;
  try {
    await deleteDoc(doc(db, 'stories', storyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchMyStories(uid: string): Promise<StoryItem[]> {
  const path = 'stories';
  try {
    const q = query(collection(db, path), where('authorId', '==', uid), limit(60));
    const snap = await getDocs(q);
    const now = Date.now();
    const all = snap.docs.map((d) => d.data() as StoryItem);
    const active: StoryItem[] = [];
    const expired: StoryItem[] = [];
    for (const story of all) {
      if (isStoryExpired(story, now)) expired.push(story);
      else active.push(story);
    }
    if (expired.length > 0) {
      void cleanupExpiredStories(expired, uid);
    }
    return active.sort(
      (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateStory(params: {
  storyId: string;
  text?: string;
  visibility?: StoryVisibility;
  audioURL?: string;
  audioTitle?: string;
  allowedViewerIds?: string[];
}): Promise<void> {
  const path = `stories/${params.storyId}`;
  const patch: {
    text?: string;
    visibility?: StoryVisibility;
    audioURL?: string;
    audioTitle?: string;
    allowedViewerIds?: string[];
  } = {};
  if (typeof params.text === 'string') {
    const nextText = params.text.trim().slice(0, 280);
    const safetyErr = checkContentSafety(nextText);
    if (safetyErr) throw new SafetyError(safetyErr);
    patch.text = nextText;
  }
  if (params.visibility) {
    patch.visibility = params.visibility;
  }
  if (typeof params.audioURL === 'string') {
    const nextAudio = params.audioURL.trim().slice(0, LIMITS.PHOTO_URL_MAX);
    if (nextAudio) {
      const audioErr = validateStoryAudioInput(nextAudio);
      if (audioErr) throw new Error(audioErr);
    }
    patch.audioURL = nextAudio;
  }
  if (typeof params.audioTitle === 'string') {
    patch.audioTitle = params.audioTitle.trim().slice(0, 80);
  }
  if (Array.isArray(params.allowedViewerIds)) {
    patch.allowedViewerIds = Array.from(new Set(params.allowedViewerIds)).slice(0, 50);
  }
  try {
    await updateDoc(doc(db, 'stories', params.storyId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createStoryHighlight(params: {
  authorId: string;
  title: string;
  story: StoryItem;
}): Promise<StoryHighlight> {
  if (params.story.visibility !== 'public') {
    throw new Error('Yalnızca herkese açık hikâyeler öne çıkarılabilir.');
  }
  const highlightRef = doc(collection(db, 'highlights'));
  const safeTitle = (params.title.trim() || 'Öne Çıkan').slice(0, 30);
  const batch = writeBatch(db);

  batch.set(highlightRef, {
    id: highlightRef.id,
    authorId: params.authorId,
    title: safeTitle,
    coverTheme: params.story.theme,
    coverImageURL: params.story.imageURL.slice(0, LIMITS.IMAGE_DATA_MAX),
    coverText: params.story.text.slice(0, 120),
    storyIds: [params.story.id],
    visibility: 'public',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    const snap = await getDoc(highlightRef);
    return snap.data() as StoryHighlight;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `highlights/${highlightRef.id}`);
  }
}

export async function fetchUserHighlights(authorId: string): Promise<StoryHighlight[]> {
  const path = 'highlights';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      where('authorId', '==', authorId),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StoryHighlight)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteStoryHighlight(highlightId: string): Promise<void> {
  const path = `highlights/${highlightId}`;
  try {
    await deleteDoc(doc(db, 'highlights', highlightId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function getFollowDocId(followerId: string, followingId: string): string {
  return `${followerId}_${followingId}`;
}

export async function fetchFollowingRelations(uid: string): Promise<FollowRelation[]> {
  const path = 'follows';
  try {
    const q = query(
      collection(db, path),
      where('followerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FollowRelation, 'id'>),
      }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFollowerRelations(uid: string): Promise<FollowRelation[]> {
  const path = 'follows';
  try {
    const q = query(
      collection(db, path),
      where('followingId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FollowRelation, 'id'>),
      }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// Takip ilişkisi bitince kişiyi "yalnızca arkadaşlar" hikâyelerinin izin listesinden çıkarır.
async function revokeFriendStoryAccess(authorId: string, viewerId: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(collection(db, 'stories'), where('authorId', '==', authorId), limit(200)),
    );
    await Promise.allSettled(
      snap.docs
        .filter((d) => {
          const story = d.data() as StoryItem;
          return story.visibility === 'friends' && story.allowedViewerIds?.includes(viewerId);
        })
        .map((d) => updateDoc(d.ref, { allowedViewerIds: arrayRemove(viewerId) })),
    );
  } catch {
    // Takip işlemi tamamlandı; hikâye temizliği başarısız olsa da akış bozulmasın.
  }
}

// İzleyicinin kendisini karşı tarafın "arkadaşlar" hikâyelerinden çıkarır.
async function leaveFriendStories(viewerId: string, authorId: string): Promise<void> {
  try {
    const snap = await getStoryDocs(
      where('visibility', '==', 'friends'),
      where('allowedViewerIds', 'array-contains', viewerId),
    );
    await Promise.allSettled(
      snap.docs
        .filter((d) => (d.data() as StoryItem).authorId === authorId)
        .map((d) => updateDoc(d.ref, { allowedViewerIds: arrayRemove(viewerId) })),
    );
  } catch {
    // Takip işlemi tamamlandı; temizlik başarısız olsa da akış bozulmasın.
  }
}

export async function followMember(
  followerId: string,
  followingId: string,
): Promise<void> {
  if (!followerId || !followingId || followerId === followingId) return;
  const id = getFollowDocId(followerId, followingId);
  const path = `follows/${id}`;
  try {
    await setDoc(doc(db, 'follows', id), {
      followerId,
      followingId,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unfollowMember(
  followerId: string,
  followingId: string,
): Promise<void> {
  if (!followerId || !followingId) return;
  const id = getFollowDocId(followerId, followingId);
  const path = `follows/${id}`;
  try {
    await deleteDoc(doc(db, 'follows', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await revokeFriendStoryAccess(followerId, followingId);
  await leaveFriendStories(followerId, followingId);
}

export async function removeFollower(
  currentUid: string,
  followerUid: string,
): Promise<void> {
  if (!currentUid || !followerUid) return;
  const id = getFollowDocId(followerUid, currentUid);
  const path = `follows/${id}`;
  try {
    await deleteDoc(doc(db, 'follows', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await revokeFriendStoryAccess(currentUid, followerUid);
  await leaveFriendStories(currentUid, followerUid);
}

export async function getOrCreateDirectChat(
  sender: PublicProfile,
  target: PublicProfile,
): Promise<GroupChat> {
  const existingChats = await fetchUserChats(sender.uid);
  const direct = existingChats.find(
    (chat) =>
      chat.memberIds.length === 2 &&
      chat.memberIds.includes(sender.uid) &&
      chat.memberIds.includes(target.uid),
  );
  if (direct) return direct;
  return createGroupChat({
    creator: sender,
    selectedMembers: [target],
    customName: target.displayName,
  });
}

// --- Post Comments ---
export async function fetchPostComments(postId: string): Promise<PostComment[]> {
  const path = `posts/${postId}/comments`;
  try {
    const q = query(
      collection(db, 'posts', postId, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PostComment);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPostCommentCounts(postIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  await Promise.all(
    postIds.map(async (postId) => {
      try {
        const snap = await getCountFromServer(collection(db, 'posts', postId, 'comments'));
        counts.set(postId, snap.data().count);
      } catch {
        counts.set(postId, 0);
      }
    }),
  );
  return counts;
}

export async function createPostComment(params: {
  postId: string;
  author: PublicProfile;
  text: string;
}): Promise<PostComment> {
  const safeText = params.text.trim().slice(0, 500);
  if (!safeText) throw new Error('Yorum boş olamaz.');
  assertActionAllowed('comment', safeText);
  const commentRef = doc(collection(db, 'posts', params.postId, 'comments'));
  const path = `posts/${params.postId}/comments/${commentRef.id}`;
  try {
    await setDoc(commentRef, {
      id: commentRef.id,
      postId: params.postId,
      authorId: params.author.uid,
      authorName: params.author.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
      authorUsername: params.author.username,
      authorPhotoURL: params.author.photoURL,
      text: safeText,
      likesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    recordSafeAction('comment', safeText);
    const created = await getDoc(commentRef);
    return created.data() as PostComment;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  const path = `posts/${postId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserLikedCommentIds(
  postId: string,
  commentIds: string[],
  uid: string,
): Promise<Set<string>> {
  const liked = new Set<string>();
  await Promise.all(
    commentIds.map(async (commentId) => {
      try {
        const snap = await getDoc(
          doc(db, 'posts', postId, 'comments', commentId, 'likes', uid),
        );
        if (snap.exists()) liked.add(commentId);
      } catch {
        // Ignore single check errors
      }
    }),
  );
  return liked;
}

export async function toggleCommentLike(params: {
  postId: string;
  commentId: string;
  uid: string;
  currentlyLiked: boolean;
}): Promise<boolean> {
  const commentRef = doc(db, 'posts', params.postId, 'comments', params.commentId);
  const likeRef = doc(
    db,
    'posts',
    params.postId,
    'comments',
    params.commentId,
    'likes',
    params.uid,
  );
  const batch = writeBatch(db);
  if (params.currentlyLiked) {
    batch.delete(likeRef);
    batch.update(commentRef, {
      likesCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(likeRef, {
      uid: params.uid,
      commentId: params.commentId,
      createdAt: serverTimestamp(),
    });
    batch.update(commentRef, {
      likesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return !params.currentlyLiked;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `posts/${params.postId}/comments/${params.commentId}/likes/${params.uid}`,
    );
  }
}

// --- Profile Views ---
export async function recordProfileView(
  viewer: PublicProfile,
  targetUid: string,
): Promise<void> {
  if (!viewer.uid || !targetUid || viewer.uid === targetUid) return;
  if (viewer.profileViewsEnabled === false) return;
  const viewId = `${viewer.uid}_${targetUid}`;
  const path = `profileViews/${viewId}`;
  try {
    await setDoc(doc(db, 'profileViews', viewId), {
      viewerId: viewer.uid,
      targetUid,
      viewerName: viewer.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
      viewerUsername: viewer.username,
      viewerPhotoURL: viewer.photoURL,
      viewedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking analytics record
  }
}

export async function fetchProfileViews(targetUid: string): Promise<ProfileViewRecord[]> {
  const path = 'profileViews';
  try {
    const q = query(
      collection(db, path),
      where('targetUid', '==', targetUid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProfileViewRecord, 'id'>),
      }))
      .sort((a, b) => (b.viewedAt?.toMillis?.() ?? 0) - (a.viewedAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitPostReport(params: {
  postId: string;
  reporterId: string;
  reason: string;
}): Promise<void> {
  const reportId = `${params.postId}_${params.reporterId}`;
  const reportRef = doc(db, 'postReports', reportId);
  const path = `postReports/${reportId}`;
  try {
    await setDoc(reportRef, {
      id: reportId,
      postId: params.postId,
      reporterId: params.reporterId,
      reason: (params.reason.trim() || 'Uygunsuz içerik').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    if (code === 'permission-denied' || code === 'already-exists') {
      throw new Error('Bu gönderiyi zaten şikâyet ettiniz. İnceleme ekibimiz kontrol edecek.');
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
