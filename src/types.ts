import { Timestamp } from 'firebase/firestore';

export type PostCategory = 'Genel' | 'Tasarım' | 'Teknoloji' | 'Fotoğraf' | 'Günlük';

export const POST_CATEGORIES: PostCategory[] = [
  'Genel',
  'Tasarım',
  'Teknoloji',
  'Fotoğraf',
  'Günlük',
];

export type AuthProviderKind = 'google' | 'password';

export interface PrivateUserRecord {
  uid: string;
  email: string;
  authProvider: AuthProviderKind;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  location: string;
  photoURL: string;
  bannerURL?: string;
  visibility: 'public';
  postsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  displayNameUpdatedAt?: Timestamp;
  usernameUpdatedAt?: Timestamp;
  profileViewsEnabled?: boolean;
  website?: string;
  instagram?: string;
  tiktok?: string;
  youtube?: string;
  x?: string;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoURL: string;
  content: string;
  category: PostCategory;
  visibility: 'public';
  likesCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoURL: string;
  text: string;
  likesCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProfileViewRecord {
  id: string;
  viewerId: string;
  targetUid: string;
  viewerName: string;
  viewerUsername: string;
  viewerPhotoURL: string;
  viewedAt: Timestamp | null;
}

export interface GroupChat {
  id: string;
  name: string;
  createdBy: string;
  memberIds: string[];
  lastMessageText: string;
  lastMessageSenderId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderPhotoURL: string;
  text: string;
  createdAt: Timestamp | null;
}

export type StoryTheme = 'indigo' | 'sunset' | 'midnight' | 'emerald' | 'rose';

export type StoryVisibility = 'public' | 'friends' | 'close_friends' | 'private';

export interface StoryItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoURL: string;
  text: string;
  theme: StoryTheme;
  imageURL: string;
  audioURL?: string;
  audioTitle?: string;
  visibility: StoryVisibility;
  allowedViewerIds?: string[];
  createdAt: Timestamp | null;
  expiresAt?: Timestamp | null;
}

export interface StoryHighlight {
  id: string;
  authorId: string;
  title: string;
  coverTheme: StoryTheme;
  coverImageURL: string;
  coverText: string;
  storyIds: string[];
  visibility: 'public';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StoryDraft {
  id: string;
  text: string;
  theme: StoryTheme;
  imageURL: string;
  audioURL?: string;
  audioTitle?: string;
  savedAt: number;
}

export interface FollowRelation {
  id: string;
  followerId: string;
  followingId: string;
  createdAt: Timestamp | null;
}

export type AppView = 'feed' | 'members' | 'activity' | 'profile';
