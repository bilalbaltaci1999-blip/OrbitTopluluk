import { useState, type FormEvent } from 'react';
import { Loader2, Send, AlertCircle } from 'lucide-react';
import { POST_CATEGORIES, type PostCategory, type PostItem, type PublicProfile } from '../types';
import { LIMITS } from '../lib/validation';
import { mapFirestoreError } from '../lib/firestoreErrors';
import { createPost } from '../services/socialService';
import { Avatar } from './Avatar';

interface PostComposerProps {
  profile: PublicProfile;
  onPostCreated: (post: PostItem) => void;
}

export function PostComposer({ profile, onPostCreated }: PostComposerProps) {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<PostCategory>('Genel');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) {
      setError('Paylaşmak için birkaç kelime yazın.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const created = await createPost({ profile, content: trimmed, category });
      setContent('');
      setCategory('Genel');
      onPostCreated(created);
    } catch (err) {
      setError(mapFirestoreError(err, 'Gönderi paylaşılamadı. Lütfen tekrar deneyin.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="bg-white border border-[#E6E6EE] rounded-2xl p-5 sm:p-6"
    >
      <div className="flex items-start gap-3.5">
        <Avatar name={profile.displayName} src={profile.photoURL} size="md" className="mt-0.5" />
        <div className="flex-1 min-w-0">
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              if (error) setError(null);
            }}
            rows={3}
            maxLength={LIMITS.POST_CONTENT_MAX}
            placeholder="Bugün aklınızda ne var?"
            className="w-full text-[15px] text-[#1E1B2E] placeholder:text-[#9896A8] bg-transparent resize-none focus:outline-none leading-relaxed"
          />

          {error && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-red-700">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-4 pt-3.5 border-t border-[#EBEBF2] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="post-category" className="text-xs text-[#6B6880]">
                Kategori
              </label>
              <select
                id="post-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as PostCategory)}
                className="text-xs font-medium text-[#1E1B2E] bg-[#FAFAFC] border border-[#E0E0EA] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#34237A] cursor-pointer"
              >
                {POST_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`text-xs tabular-nums ${
                  content.length > LIMITS.POST_CONTENT_MAX - 60
                    ? 'text-amber-700 font-medium'
                    : 'text-[#8A889E]'
                }`}
              >
                {content.length}/{LIMITS.POST_CONTENT_MAX}
              </span>
              <button
                type="submit"
                disabled={submitting || !content.trim()}
                className="inline-flex items-center gap-2 h-9 px-4 text-sm font-medium text-white bg-[#34237A] hover:bg-[#291A63] rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Paylaş
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
