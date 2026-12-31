import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AtSign,
  CornerUpRight,
  Heart,
  Loader2,
  Send,
  SlidersHorizontal,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import {
  createPostComment,
  deletePostComment,
  fetchPostComments,
  fetchUserLikedCommentIds,
  toggleCommentCreatorLike,
  toggleCommentLike,
} from '../services/socialService';
import { LIMITS } from '../lib/validation';
import type { PostComment, PostItem, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface CommentsSheetProps {
  post: PostItem;
  currentUser: PublicProfile;
  members: PublicProfile[];
  onClose: () => void;
  onCommentCountDelta: (postId: string, delta: number) => void;
}

type SortMode = 'popular' | 'newest';

const QUICK_EMOJIS = ['🔥', '❤️', '🙏', '😂', '👏', '👍', '😍', '💯', '🚀', '✨'];

function formatShortAge(ts: PostComment['createdAt'] | PostItem['createdAt']): string {
  const ms = ts?.toMillis?.();
  if (!ms) return 'Şimdi';
  const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}sn`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}dk`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}sa`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}gn`;
  return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function CommentsSheet({
  post,
  currentUser,
  members,
  onClose,
  onCommentCountDelta,
}: CommentsSheetProps) {
  const [comments, setComments] = useState<PostComment[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [sortMode, setSortMode] = useState<SortMode>('popular');
  const [captionExpanded, setCaptionExpanded] = useState(false);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const isPostAuthor = post.authorId === currentUser.uid;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const list = await fetchPostComments(post.id);
        if (!active) return;
        setComments(list);
        const liked = await fetchUserLikedCommentIds(
          post.id,
          list.map((c) => c.id),
          currentUser.uid,
        );
        if (active) setLikedIds(liked);
      } catch {
        if (active) setError('Yorumlar yüklenemedi.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [post.id, currentUser.uid]);

  const { topLevel, repliesByParent } = useMemo(() => {
    const parents: PostComment[] = [];
    const replyMap = new Map<string, PostComment[]>();
    for (const item of comments) {
      if (item.parentCommentId) {
        const arr = replyMap.get(item.parentCommentId) ?? [];
        arr.push(item);
        replyMap.set(item.parentCommentId, arr);
      } else {
        parents.push(item);
      }
    }
    const sortedParents = [...parents].sort((a, b) => {
      if (sortMode === 'popular') {
        if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
      }
      return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
    });
    return { topLevel: sortedParents, repliesByParent: replyMap };
  }, [comments, sortMode]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const parentId = replyTo?.parentCommentId || replyTo?.id || undefined;
      const created = await createPostComment({
        postId: post.id,
        profile: currentUser,
        text: trimmed,
        parentCommentId: parentId,
      });
      setComments((prev) => [...prev, created]);
      onCommentCountDelta(post.id, 1);
      setDraft('');
      setReplyTo(null);
      setEmojiOpen(false);
      setMentionOpen(false);
    } catch {
      setError('Yorum gönderilemedi. Lütfen tekrar deneyin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartReply = (comment: PostComment) => {
    setReplyTo(comment);
    setEmojiOpen(false);
    setMentionOpen(false);
    const mention = `@${comment.authorUsername} `;
    setDraft((prev) => (prev.startsWith(mention) ? prev : `${mention}${prev}`));
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleToggleLike = async (comment: PostComment) => {
    if (busyId) return;
    const currentlyLiked = likedIds.has(comment.id);
    setBusyId(comment.id);
    try {
      const nextLiked = await toggleCommentLike({
        postId: post.id,
        commentId: comment.id,
        uid: currentUser.uid,
        currentlyLiked,
      });
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (nextLiked) next.add(comment.id);
        else next.delete(comment.id);
        return next;
      });
      setComments((prev) =>
        prev.map((item) =>
          item.id === comment.id
            ? { ...item, likesCount: Math.max(0, item.likesCount + (nextLiked ? 1 : -1)) }
            : item,
        ),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCreatorLike = async (comment: PostComment) => {
    if (!isPostAuthor || busyId) return;
    setBusyId(`creator-${comment.id}`);
    try {
      const nextVal = await toggleCommentCreatorLike({
        postId: post.id,
        commentId: comment.id,
        currentValue: comment.likedByAuthor,
      });
      setComments((prev) =>
        prev.map((item) =>
          item.id === comment.id ? { ...item, likedByAuthor: nextVal } : item,
        ),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (comment: PostComment) => {
    if (busyId) return;
    setBusyId(`del-${comment.id}`);
    try {
      await deletePostComment({ postId: post.id, commentId: comment.id });
      setComments((prev) => prev.filter((item) => item.id !== comment.id));
      onCommentCountDelta(post.id, -1);
    } finally {
      setBusyId(null);
    }
  };

  const renderComment = (comment: PostComment, isReply = false) => {
    const isLiked = likedIds.has(comment.id);
    const canDelete = comment.authorId === currentUser.uid || isPostAuthor;
    const isCommentByCreator = comment.authorId === post.authorId;

    return (
      <div
        key={comment.id}
        className={`flex items-start gap-3 ${isReply ? 'pl-11 pt-2.5' : 'py-3'}`}
      >
        <Avatar
          name={comment.authorName}
          src={comment.authorPhotoURL}
          size={isReply ? 'xs' : 'sm'}
          className="mt-0.5"
        />

        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-[#737380] flex items-center gap-1.5 flex-wrap leading-tight">
            <span className="truncate">{comment.authorName}</span>
            {isCommentByCreator && (
              <span className="text-[12px] font-semibold text-[#0EA5E9]">
                · İçerik Üreticisi
              </span>
            )}
          </p>

          <p className="mt-0.5 text-[14px] text-[#12101A] leading-snug break-words whitespace-pre-wrap">
            {comment.text}
          </p>

          <div className="mt-1.5 flex items-center gap-3.5 text-[12px] text-[#8A889E]">
            <span>{formatShortAge(comment.createdAt)}</span>
            <button
              type="button"
              onClick={() => handleStartReply(comment)}
              className="font-semibold text-[#6B6880] hover:text-[#12101A] cursor-pointer"
            >
              Yanıtla
            </button>

            {/* Creator-liked mini avatar with red heart badge (matching IMG_2940) */}
            {(comment.likedByAuthor || isPostAuthor) && (
              <button
                type="button"
                disabled={!isPostAuthor || busyId === `creator-${comment.id}`}
                onClick={() => void handleToggleCreatorLike(comment)}
                title={
                  isPostAuthor
                    ? comment.likedByAuthor
                      ? 'Üretici beğenisini kaldır'
                      : 'Üretici olarak beğen'
                    : 'İçerik üreticisi beğendi'
                }
                className={`relative inline-flex items-center ${
                  isPostAuthor ? 'cursor-pointer' : 'cursor-default'
                } ${!comment.likedByAuthor && isPostAuthor ? 'opacity-35 hover:opacity-80' : ''}`}
              >
                <Avatar name={post.authorName} src={post.authorPhotoURL} size="xs" />
                <span className="w-3 h-3 rounded-full bg-white flex items-center justify-center absolute -bottom-0.5 -right-1 shadow-xs">
                  <Heart
                    className={`w-2.5 h-2.5 ${
                      comment.likedByAuthor
                        ? 'text-[#FE2C55] fill-[#FE2C55]'
                        : 'text-[#8A889E]'
                    }`}
                  />
                </span>
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                disabled={busyId === `del-${comment.id}`}
                onClick={() => void handleDelete(comment)}
                aria-label="Yorumu sil"
                className="text-[#9E9CB0] hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Right Heart + Share/Reply Actions */}
        <div className="flex items-center gap-3 shrink-0 pt-2">
          <button
            type="button"
            disabled={busyId === comment.id}
            onClick={() => void handleToggleLike(comment)}
            aria-label={isLiked ? 'Beğeniyi kaldır' : 'Yorumu beğen'}
            className="inline-flex items-center gap-1 text-[#7B7891] hover:text-[#FE2C55] cursor-pointer disabled:opacity-50"
          >
            <Heart
              className={`w-[18px] h-[18px] ${
                isLiked ? 'text-[#FE2C55] fill-[#FE2C55]' : ''
              }`}
              strokeWidth={1.8}
            />
            {comment.likesCount > 0 && (
              <span className="text-[12px] font-medium tabular-nums">
                {comment.likesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleStartReply(comment)}
            aria-label="Yanıtla"
            className="text-[#7B7891] hover:text-[#12101A] cursor-pointer"
          >
            <CornerUpRight className="w-[17px] h-[17px]" strokeWidth={1.8} />
          </button>
        </div>
      </div>
    );
  };

  const captionNeedsTrim = post.content.length > 130;
  const shownCaption =
    captionExpanded || !captionNeedsTrim
      ? post.content
      : `${post.content.slice(0, 130).trimEnd()}...`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yorumlar"
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[460px] h-[72vh] sm:h-[78vh] bg-white text-[#12101A] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header (matching IMG_2940) */}
        <div className="relative h-12 px-4 flex items-center justify-center shrink-0">
          <button
            type="button"
            onClick={() =>
              setSortMode((prev) => (prev === 'popular' ? 'newest' : 'popular'))
            }
            title={sortMode === 'popular' ? 'En yeniye göre sırala' : 'Popülere göre sırala'}
            className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#12101A] cursor-pointer hover:opacity-75 transition-opacity"
          >
            <span>{comments.length} yorum</span>
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#5A576C]" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 rounded-full bg-[#F2F2F5] hover:bg-[#E6E6EE] flex items-center justify-center text-[#12101A] absolute right-3.5 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={2.4} />
          </button>
        </div>

        {/* Scrollable Comments List */}
        <div className="flex-1 overflow-y-auto px-4 pb-3">
          {/* Pinned Post Author Row (matching IMG_2940) */}
          <div className="flex items-start gap-3 py-2.5 border-b border-[#F2F2F6]">
            <Avatar name={post.authorName} src={post.authorPhotoURL} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-[#737380] flex items-center gap-1.5 flex-wrap leading-tight">
                <span>{post.authorName}</span>
                <span className="text-[#0EA5E9] font-semibold">· İçerik Üreticisi</span>
              </p>
              <p className="mt-1 text-[14px] text-[#12101A] leading-snug break-words whitespace-pre-wrap">
                {shownCaption}{' '}
                {captionNeedsTrim && (
                  <button
                    type="button"
                    onClick={() => setCaptionExpanded((p) => !p)}
                    className="text-[13px] font-semibold text-[#7B7891] hover:text-[#12101A] cursor-pointer"
                  >
                    {captionExpanded ? 'daha az' : 'daha fazla'}
                  </button>
                )}
              </p>
              <p className="mt-1.5 text-[12px] text-[#8A889E]">
                {formatShortAge(post.createdAt)}
              </p>
            </div>
          </div>

          {error && (
            <p className="mt-3 text-xs text-red-600 bg-red-50 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#8A889E]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Yorumlar yükleniyor...</span>
            </div>
          ) : topLevel.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-semibold text-[#12101A]">İlk yorumu sen yap</p>
              <p className="text-xs text-[#8A889E] mt-1">
                Bu gönderi hakkındaki düşüncelerini paylaş.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F6F6FA]">
              {topLevel.map((comment) => {
                const replies = repliesByParent.get(comment.id) ?? [];
                return (
                  <div key={comment.id}>
                    {renderComment(comment, false)}
                    {replies.length > 0 && (
                      <div className="pb-2.5">
                        {replies.map((reply) => renderComment(reply, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Optional Emoji Quick Strip */}
        {emojiOpen && (
          <div className="px-4 py-2 border-t border-[#F2F2F6] bg-[#FAFAFC] flex items-center gap-2 overflow-x-auto shrink-0">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  setDraft((prev) => `${prev}${emoji}`.slice(0, LIMITS.COMMENT_MAX));
                  inputRef.current?.focus();
                }}
                className="w-9 h-9 rounded-full hover:bg-white text-lg flex items-center justify-center shrink-0 cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Optional Mention Member Picker */}
        {mentionOpen && (
          <div className="px-4 py-2 border-t border-[#F2F2F6] bg-[#FAFAFC] max-h-36 overflow-y-auto shrink-0">
            {members.length === 0 ? (
              <p className="text-xs text-[#8A889E] py-2">Bahsedilecek üye yok.</p>
            ) : (
              members.slice(0, 12).map((m) => (
                <button
                  key={m.uid}
                  type="button"
                  onClick={() => {
                    setDraft((prev) => `${prev}@${m.username} `.slice(0, LIMITS.COMMENT_MAX));
                    setMentionOpen(false);
                    inputRef.current?.focus();
                  }}
                  className="w-full py-1.5 flex items-center gap-2.5 text-left hover:bg-white px-2 rounded-lg cursor-pointer"
                >
                  <Avatar name={m.displayName} src={m.photoURL} size="xs" />
                  <span className="text-xs font-semibold truncate">{m.displayName}</span>
                  <span className="text-xs font-mono text-[#7B7891] truncate">
                    @{m.username}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {/* Reply Indicator Chip */}
        {replyTo && (
          <div className="px-4 py-1.5 bg-[#F5F5F9] border-t border-[#EAEAF1] flex items-center justify-between text-xs text-[#4E4B63] shrink-0">
            <span>
              <strong>@{replyTo.authorUsername}</strong> yorumuna yanıt veriliyor
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="text-[#8A889E] hover:text-[#12101A] cursor-pointer"
            >
              İptal
            </button>
          </div>
        )}

        {/* Bottom Sticky Composer (matching IMG_2940) */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="px-3.5 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-[#EFEFF5] bg-white flex items-center gap-2.5 shrink-0"
        >
          <Avatar name={currentUser.displayName} src={currentUser.photoURL} size="sm" />

          <div className="flex-1 h-10 px-3.5 rounded-full bg-[#F2F2F5] flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              maxLength={LIMITS.COMMENT_MAX}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Yorum ekleyin..."
              className="flex-1 min-w-0 text-[14px] text-[#12101A] placeholder:text-[#8A889E] bg-transparent outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setMentionOpen(false);
                setEmojiOpen((p) => !p);
              }}
              aria-label="Emoji ekle"
              className={`cursor-pointer ${
                emojiOpen ? 'text-[#FE2C55]' : 'text-[#1E1B2E] hover:opacity-70'
              }`}
            >
              <Smile className="w-[20px] h-[20px]" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={() => {
                setEmojiOpen(false);
                setMentionOpen((p) => !p);
              }}
              aria-label="Üyeden bahset"
              className={`cursor-pointer ${
                mentionOpen ? 'text-[#FE2C55]' : 'text-[#1E1B2E] hover:opacity-70'
              }`}
            >
              <AtSign className="w-[19px] h-[19px]" strokeWidth={1.9} />
            </button>
          </div>

          {draft.trim().length > 0 && (
            <button
              type="submit"
              disabled={submitting}
              aria-label="Yorum gönder"
              className="w-9 h-9 rounded-full bg-[#FE2C55] hover:bg-[#E0244A] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
