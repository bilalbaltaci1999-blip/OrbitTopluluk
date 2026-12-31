import { useState, type FormEvent } from 'react';
import { Heart, Pencil, Trash2, Check, X, Loader2 } from 'lucide-react';
import { POST_CATEGORIES, type PostCategory, type PostItem } from '../types';
import { LIMITS } from '../lib/validation';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { Avatar } from './Avatar';

interface PostCardProps {
  post: PostItem;
  currentUserId: string;
  isLiked: boolean;
  onToggleLike: (post: PostItem) => Promise<void>;
  onEdit: (post: PostItem, content: string, category: PostCategory) => Promise<void>;
  onDelete: (post: PostItem) => Promise<void>;
}

function formatRelativeTime(createdAt: PostItem['createdAt']): string {
  if (!createdAt) return 'Şimdi';
  const date = createdAt.toDate();
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} gün önce`;
  return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function PostCard({
  post,
  currentUserId,
  isLiked,
  onToggleLike,
  onEdit,
  onDelete,
}: PostCardProps) {
  const [liking, setLiking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content);
  const [editCategory, setEditCategory] = useState<PostCategory>(post.category);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const isOwner = post.authorId === currentUserId;

  const handleLike = async () => {
    if (liking) return;
    setActionError(null);
    setLiking(true);
    try {
      await onToggleLike(post);
    } catch (err) {
      setActionError(mapFirestoreError(err, 'Beğeni işlemi tamamlanamadı. Lütfen tekrar deneyin.'));
    } finally {
      setLiking(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = editContent.trim();
    if (!trimmed) {
      setEditError('Gönderi metni boş olamaz.');
      return;
    }
    setEditError(null);
    setSavingEdit(true);
    try {
      await onEdit(post, trimmed, editCategory);
      setEditing(false);
    } catch (err) {
      setEditError(mapFirestoreError(err, 'Gönderi güncellenemedi. Lütfen tekrar deneyin.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setActionError(null);
    setDeleting(true);
    try {
      await onDelete(post);
      setConfirmDelete(false);
    } catch (err) {
      setActionError(mapFirestoreError(err, 'Gönderi silinemedi. Lütfen tekrar deneyin.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <article className="bg-white border border-[#E6E6EE] rounded-2xl p-5 sm:p-6 transition-colors hover:border-[#D4D3E3]">
      <div className="flex items-start gap-3.5">
        <Avatar name={post.authorName} src={post.authorPhotoURL} size="md" />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-[15px] font-semibold text-[#1E1B2E] truncate">
                  {post.authorName}
                </span>
                <span className="text-xs font-mono text-[#7B7891] truncate">
                  @{post.authorUsername}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#8A889E] mt-0.5">
                <span>{formatRelativeTime(post.createdAt)}</span>
                <span aria-hidden="true">·</span>
                <span>{post.category}</span>
              </div>
            </div>

            {isOwner && !editing && !confirmDelete && (
              <div className="flex items-center gap-0.5 -mr-2 -mt-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditContent(post.content);
                    setEditCategory(post.category);
                    setEditError(null);
                    setEditing(true);
                  }}
                  aria-label="Gönderiyi düzenle"
                  className="p-2 text-[#9896A8] hover:text-[#34237A] rounded-lg transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Gönderiyi sil"
                  className="p-2 text-[#9896A8] hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}

            {isOwner && confirmDelete && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] cursor-pointer whitespace-nowrap"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={deleting}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {deleting ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Sil'}
                </button>
              </div>
            )}
          </div>

          {!editing ? (
            <>
              <p className="mt-3 text-[15px] text-[#2B283D] leading-relaxed whitespace-pre-wrap break-words max-w-[65ch]">
                {post.content}
              </p>

              <div className="mt-4 flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => void handleLike()}
                  disabled={liking}
                  aria-pressed={isLiked}
                  className={`inline-flex items-center gap-1.5 py-1.5 px-2.5 -ml-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-60 ${
                    isLiked
                      ? 'text-red-600 bg-red-50 font-medium'
                      : 'text-[#6B6880] hover:text-[#1E1B2E] hover:bg-[#F5F5F9]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isLiked ? 'fill-red-600' : ''}`} />
                  <span className="tabular-nums text-xs">{Math.max(0, post.likesCount)}</span>
                </button>
              </div>
              {actionError && (
                <p role="alert" className="mt-2 text-xs text-red-700">
                  {actionError}
                </p>
              )}
            </>
          ) : (
            <form onSubmit={(e) => void handleSaveEdit(e)} className="mt-3 space-y-3">
              <textarea
                rows={3}
                maxLength={LIMITS.POST_CONTENT_MAX}
                value={editContent}
                onChange={(e) => {
                  setEditContent(e.target.value);
                  if (editError) setEditError(null);
                }}
                className="w-full px-3.5 py-2.5 text-[14px] text-[#1E1B2E] bg-[#FAFAFC] border border-[#E0E0EA] rounded-xl focus:bg-white focus:outline-none focus:border-[#34237A] focus:ring-3 focus:ring-[#34237A]/12 resize-none"
              />
              {editError && <p className="text-xs text-red-700">{editError}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as PostCategory)}
                  className="text-xs font-medium text-[#1E1B2E] bg-[#FAFAFC] border border-[#E0E0EA] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#34237A] cursor-pointer"
                >
                  {POST_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    disabled={savingEdit}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#6B6880] hover:text-[#1E1B2E] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit || !editContent.trim()}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-[#34237A] hover:bg-[#291A63] rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {savingEdit ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Kaydet
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </article>
  );
}
