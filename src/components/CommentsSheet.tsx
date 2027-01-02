import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AtSign,
  Heart,
  Loader2,
  Send,
  SlidersHorizontal,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import type { PostComment, PostItem, PublicProfile } from '../types';
import { mapFirestoreError } from '../lib/firestoreErrors';
import {
  createPostComment,
  deletePostComment,
  fetchPostComments,
  fetchUserLikedCommentIds,
  toggleCommentLike,
} from '../services/socialService';
import { Avatar } from './Avatar';

interface CommentsSheetProps {
  post: PostItem;
  currentUser: PublicProfile;
  onClose: () => void;
  onCountChange?: (postId: string, count: number) => void;
}

type CommentSort = 'newest' | 'likes';

const QUICK_EMOJIS = ['🔥', '❤️', '👏', '😂', '😍', '🙏', '💯', '🚀'];

function formatCommentTime(ms?: number | null): string {
  if (!ms) return 'Şimdi';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Şimdi';
  if (diffMin < 60) return `${diffMin}dk`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}sa`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}gn`;
  return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function CommentsSheet({
  post,
  currentUser,
  onClose,
  onCountChange,
}: CommentsSheetProps) {
  const [comments, setComments] = useState<PostComment[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<CommentSort>('newest');
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [busyLikeId, setBusyLikeId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCountChangeRef = useRef(onCountChange);
  onCountChangeRef.current = onCountChange;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchPostComments(post.id);
        if (!active) return;
        setComments(list);
        onCountChangeRef.current?.(post.id, list.length);
        if (list.length > 0) {
          const liked = await fetchUserLikedCommentIds(
            post.id,
            list.map((c) => c.id),
            currentUser.uid,
          ).catch(() => new Set<string>());
          if (active) setLikedIds(liked);
        }
      } catch (err) {
        if (active) {
          setError(mapFirestoreError(err, 'Yorumlar yüklenemedi. Lütfen tekrar deneyin.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [post.id, currentUser.uid]);

  const sortedComments = useMemo(() => {
    const copy = [...comments];
    if (sortBy === 'likes') {
      copy.sort((a, b) => b.likesCount - a.likesCount);
    } else {
      copy.sort(
        (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );
    }
    return copy;
  }, [comments, sortBy]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createPostComment({
        postId: post.id,
        author: currentUser,
        text: clean,
      });
      setComments((prev) => {
        const next = [created, ...prev];
        onCountChangeRef.current?.(post.id, next.length);
        return next;
      });
      setDraft('');
      setEmojiOpen(false);
    } catch (err) {
      setError(mapFirestoreError(err, 'Yorum gönderilemedi.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (comment: PostComment) => {
    if (busyLikeId === comment.id) return;
    const currentlyLiked = likedIds.has(comment.id);
    setBusyLikeId(comment.id);
    try {
      const nextLiked = await toggleCommentLike({
        postId: post.id,
        commentId: comment.id,
        uid: currentUser.uid,
        currentlyLiked,
      });
      setLikedIds((prev) => {
        const copy = new Set(prev);
        if (nextLiked) copy.add(comment.id);
        else copy.delete(comment.id);
        return copy;
      });
      setComments((prev) =>
        prev.map((item) =>
          item.id === comment.id
            ? { ...item, likesCount: Math.max(0, item.likesCount + (nextLiked ? 1 : -1)) }
            : item,
        ),
      );
    } catch (err) {
      setError(mapFirestoreError(err, 'Beğeni güncellenemedi.'));
    } finally {
      setBusyLikeId(null);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (busyDeleteId) return;
    setBusyDeleteId(commentId);
    try {
      await deletePostComment(post.id, commentId);
      setComments((prev) => {
        const next = prev.filter((item) => item.id !== commentId);
        onCountChangeRef.current?.(post.id, next.length);
        return next;
      });
    } catch (err) {
      setError(mapFirestoreError(err, 'Yorum silinemedi.'));
    } finally {
      setBusyDeleteId(null);
    }
  };

  const handleReply = (username: string) => {
    setDraft((prev) => {
      const prefix = `@${username} `;
      return prev.startsWith(prefix) ? prev : `${prefix}${prev}`;
    });
    inputRef.current?.focus();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yorumlar"
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/50 flex items-end justify-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] h-[68dvh] bg-white rounded-t-[24px] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Sheet Header */}
        <div className="relative h-12 px-4 flex items-center justify-center border-b border-[#F2F2F6] shrink-0">
          <div className="inline-flex items-center gap-1.5">
            <h2 className="text-[14.5px] font-bold text-[#12101A] tabular-nums">
              {comments.length} yorum
            </h2>
            <button
              type="button"
              onClick={() => setSortBy((prev) => (prev === 'newest' ? 'likes' : 'newest'))}
              title={sortBy === 'newest' ? 'En yeni (beğeniye göre sırala)' : 'En beğenilen (en yeniye göre sırala)'}
              aria-label="Yorumları sırala"
              className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                sortBy === 'likes'
                  ? 'bg-[#12101A] dark:bg-white text-white dark:text-[#12101A]'
                  : 'text-[#5A576C] hover:bg-[#F5F5F9]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={2.2} />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="absolute right-3 w-8 h-8 rounded-full hover:bg-[#F5F5F9] flex items-center justify-center text-[#12101A] cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={2.2} />
          </button>
        </div>

        {/* Scrollable Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Pinned Post Caption Row */}
          <div className="flex items-start gap-3 pb-3 border-b border-[#F2F2F6]">
            <Avatar name={post.authorName} src={post.authorPhotoURL} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[13px] font-semibold text-[#6B6880]">
                  {post.authorName}
                </span>
                <span className="text-[11px] font-semibold text-[#0E9FA5]">
                  · İçerik Üreticisi
                </span>
              </div>
              <p
                className={`mt-0.5 text-[14px] text-[#12101A] leading-snug break-words ${
                  captionExpanded ? '' : 'line-clamp-3'
                }`}
              >
                {post.content}
              </p>
              <div className="mt-1 flex items-center gap-3 text-[12px] text-[#8A889E]">
                <span>{formatCommentTime(post.createdAt?.toMillis?.())}</span>
                {post.content.length > 130 && (
                  <button
                    type="button"
                    onClick={() => setCaptionExpanded((p) => !p)}
                    className="font-semibold text-[#6B6880] hover:text-[#12101A] cursor-pointer"
                  >
                    {captionExpanded ? 'daha az' : 'daha fazla'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200/80 text-red-800 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#7B7891]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Yorumlar yükleniyor...</span>
            </div>
          ) : sortedComments.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-[14px] font-semibold text-[#12101A]">Henüz yorum yok</p>
              <p className="text-xs text-[#8A889E]">İlk yorumu sen yaz!</p>
            </div>
          ) : (
            <div className="space-y-4">
              {sortedComments.map((comment) => {
                const isLiked = likedIds.has(comment.id);
                const isCreator = comment.authorId === post.authorId;
                const canDelete =
                  comment.authorId === currentUser.uid ||
                  post.authorId === currentUser.uid;
                return (
                  <div key={comment.id} className="flex items-start gap-3">
                    <Avatar
                      name={comment.authorName}
                      src={comment.authorPhotoURL}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[13px] font-semibold text-[#6B6880]">
                          {comment.authorName}
                        </span>
                        {isCreator && (
                          <span className="text-[11px] font-semibold text-[#0E9FA5]">
                            · İçerik Üreticisi
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[14px] text-[#12101A] leading-snug break-words">
                        {comment.text}
                      </p>
                      <div className="mt-1 flex items-center gap-3 text-[12px] text-[#8A889E]">
                        <span>{formatCommentTime(comment.createdAt?.toMillis?.())}</span>
                        <button
                          type="button"
                          onClick={() => handleReply(comment.authorUsername)}
                          className="font-semibold text-[#6B6880] hover:text-[#12101A] cursor-pointer"
                        >
                          Yanıtla
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={busyDeleteId === comment.id}
                            onClick={() => void handleDelete(comment.id)}
                            aria-label="Yorumu sil"
                            className="inline-flex items-center text-[#A09EAF] hover:text-red-600 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyLikeId === comment.id}
                      onClick={() => void handleToggleLike(comment)}
                      aria-label={isLiked ? 'Beğeniyi kaldır' : 'Yorumu beğen'}
                      className="flex flex-col items-center gap-0.5 pt-1 text-[#8A889E] hover:text-[#FE2C55] cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isLiked ? 'fill-[#FE2C55] text-[#FE2C55]' : ''
                        }`}
                        strokeWidth={2}
                      />
                      {comment.likesCount > 0 && (
                        <span className="text-[11px] font-medium tabular-nums">
                          {comment.likesCount}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Optional Quick Emoji Strip */}
        {emojiOpen && (
          <div className="px-4 py-2 border-t border-[#F2F2F6] flex items-center justify-between bg-[#FAFAFC]">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  setDraft((prev) => `${prev}${emoji}`);
                  inputRef.current?.focus();
                }}
                className="w-9 h-9 rounded-full hover:bg-black/5 text-xl flex items-center justify-center cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Bottom Sticky Composer */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="px-3.5 pt-2.5 pb-[calc(0.85rem+env(safe-area-inset-bottom))] border-t border-[#F2F2F6] bg-white flex items-center gap-2.5 shrink-0"
        >
          <Avatar
            name={currentUser.displayName}
            src={currentUser.photoURL}
            size="sm"
          />
          <div className="flex-1 h-10 rounded-full bg-[#F4F4F6] px-3.5 flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              maxLength={500}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Yorum ekleyin..."
              className="flex-1 min-w-0 bg-transparent text-[14px] text-[#12101A] placeholder:text-[#8A889E] outline-none"
            />
            <button
              type="button"
              onClick={() => setEmojiOpen((prev) => !prev)}
              aria-label="Emoji ekle"
              className="text-[#5A576C] hover:text-[#12101A] cursor-pointer"
            >
              <Smile className="w-5 h-5" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft((prev) => `${prev}@`);
                inputRef.current?.focus();
              }}
              aria-label="Bahset"
              className="text-[#5A576C] hover:text-[#12101A] cursor-pointer"
            >
              <AtSign className="w-[18px] h-[18px]" strokeWidth={1.9} />
            </button>
          </div>
          {draft.trim() && (
            <button
              type="submit"
              disabled={submitting}
              aria-label="Yorumu gönder"
              className="w-9 h-9 rounded-full bg-[#FE2C55] hover:bg-[#E4254B] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" strokeWidth={2.2} />
              )}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
