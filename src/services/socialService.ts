import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AuthProviderKind,
  ChatMessage,
  GroupChat,
  PostCategory,
  PostItem,
  PublicProfile,
} from '../types';
import { LIMITS } from '../lib/validation';

export async function fetchUserProfile(uid: string): Promise<PublicProfile | null> {
  const path = `profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (!snap.exists()) return null;
    return snap.data() as PublicProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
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
  const safePhotoURL = params.photoURL.trim().slice(0, LIMITS.PHOTO_URL_MAX);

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
  displayName: string;
  bio: string;
  location: string;
  photoURL: string;
}): Promise<void> {
  const path = `profiles/${params.uid}`;
  try {
    await updateDoc(doc(db, 'profiles', params.uid), {
      displayName: params.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
      bio: params.bio.trim().slice(0, LIMITS.BIO_MAX),
      location: params.location.trim().slice(0, LIMITS.LOCATION_MAX),
      photoURL: params.photoURL.trim().slice(0, LIMITS.PHOTO_URL_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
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
      limit(30),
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
    const q = query(collection(db, path), where('visibility', '==', 'public'), limit(30));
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
  const postRef = doc(collection(db, 'posts'));
  const profileRef = doc(db, 'profiles', params.profile.uid);
  const safeContent = params.content.trim().slice(0, LIMITS.POST_CONTENT_MAX);

  const batch = writeBatch(db);
  batch.set(postRef, {
    id: postRef.id,
    authorId: params.profile.uid,
    authorName: params.profile.displayName,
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
  const batch = writeBatch(db);
  batch.delete(postRef);
  batch.update(profileRef, {
    postsCount: increment(-1),
    updatedAt: serverTimestamp(),
  });

  try {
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
      limit(30),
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
  const memberIds = Array.from(
    new Set([params.creator.uid, ...params.selectedMembers.map((m) => m.uid)]),
  ).slice(0, 30);

  const defaultName =
    params.selectedMembers.length === 1
      ? params.selectedMembers[0].displayName
      : params.selectedMembers
          .slice(0, 3)
          .map((m) => m.displayName.split(' ')[0])
          .join(', ') +
        (params.selectedMembers.length > 3
          ? ` +${params.selectedMembers.length - 3}`
          : '');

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

export function subscribeToChatMessages(
  chatId: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError: () => void,
): Unsubscribe {
  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100),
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
  const trimmed = params.text.trim().slice(0, 1000);
  if (!trimmed) return;

  const chatRef = doc(db, 'chats', params.chatId);
  const messageRef = doc(collection(db, 'chats', params.chatId, 'messages'));
  const batch = writeBatch(db);

  batch.set(messageRef, {
    id: messageRef.id,
    chatId: params.chatId,
    senderId: params.sender.uid,
    senderName: params.sender.displayName.slice(0, LIMITS.DISPLAY_NAME_MAX),
    senderUsername: params.sender.username,
    senderPhotoURL: params.sender.photoURL.slice(0, LIMITS.PHOTO_URL_MAX),
    text: trimmed,
    createdAt: serverTimestamp(),
  });

  batch.update(chatRef, {
    lastMessageText: trimmed.slice(0, 240),
    lastMessageSenderId: params.sender.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${params.chatId}/messages`);
  }
}
