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
  visibility: 'public';
  postsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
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

export type AppView = 'feed' | 'members' | 'activity' | 'profile';
