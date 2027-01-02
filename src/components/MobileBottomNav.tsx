import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AppView, PostItem, PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { PostComposer } from './PostComposer';

interface MobileBottomNavProps {
  activeView: AppView;
  profile: PublicProfile;
  onSelectView: (view: AppView) => void;
  onPostCreated: (post: PostItem) => void;
}

function HomeNavIcon({ active }: { active: boolean }) {
  if (active) {
    return (
      <svg
        width="25"
        height="25"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="text-[#1E1B2E]"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M10.75 2.7a2.1 2.1 0 0 1 2.5 0l7 5.28c.5.38.75.97.75 1.59v8.73A2.7 2.7 0 0 1 18.3 21H5.7A2.7 2.7 0 0 1 3 18.3V9.57c0-.62.25-1.21.75-1.59l7-5.28ZM9.5 21v-5.6a2.5 2.5 0 0 1 5 0V21h-5Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="text-[#4F4C63] transition-colors group-hover:text-[#1E1B2E]"
    >
      <path
        d="M3.75 9.85a1.5 1.5 0 0 1 .6-1.2l6.6-4.98a1.75 1.75 0 0 1 2.1 0l6.6 4.98a1.5 1.5 0 0 1 .6 1.2v8.45a1.95 1.95 0 0 1-1.95 1.95H5.7a1.95 1.95 0 0 1-1.95-1.95V9.85Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9.5 20.25v-4.9a2.5 2.5 0 0 1 5 0v4.9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SearchNavIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={
        active
          ? 'text-[#1E1B2E]'
          : 'text-[#4F4C63] transition-colors group-hover:text-[#1E1B2E]'
      }
    >
      <circle
        cx="10.75"
        cy="10.75"
        r="7"
        stroke="currentColor"
        strokeWidth={active ? '2.5' : '1.8'}
      />
      <path
        d="M16 16l4.35 4.35"
        stroke="currentColor"
        strokeWidth={active ? '2.6' : '1.9'}
        strokeLinecap="round"
      />
    </svg>
  );
}

function InboxNavIcon({ active }: { active: boolean }) {
  if (active) {
    return (
      <svg
        width="25"
        height="25"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="text-[#1E1B2E]"
      >
        <path
          d="M6.6 3.5h10.8A3.1 3.1 0 0 1 20.5 6.6v6.7a3.1 3.1 0 0 1-3.1 3.1h-6.1l-3.65 3.15a.8.8 0 0 1-1.32-.6V16.4A3.1 3.1 0 0 1 3.5 13.3V6.6a3.1 3.1 0 0 1 3.1-3.1Z"
          fill="currentColor"
        />
        <circle cx="8.5" cy="10" r="1.25" fill="#FFFFFF" />
        <circle cx="12" cy="10" r="1.25" fill="#FFFFFF" />
        <circle cx="15.5" cy="10" r="1.25" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="text-[#4F4C63] transition-colors group-hover:text-[#1E1B2E]"
    >
      <path
        d="M6.7 4h10.6A2.7 2.7 0 0 1 20 6.7v6.4a2.7 2.7 0 0 1-2.7 2.7h-6.15l-3.45 2.95a.65.65 0 0 1-1.08-.49V15.8A2.7 2.7 0 0 1 4 13.1V6.7A2.7 2.7 0 0 1 6.7 4Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="8.5" cy="9.9" r="1.15" fill="currentColor" />
      <circle cx="12" cy="9.9" r="1.15" fill="currentColor" />
      <circle cx="15.5" cy="9.9" r="1.15" fill="currentColor" />
    </svg>
  );
}

export function MobileBottomNav({
  activeView,
  profile,
  onSelectView,
  onPostCreated,
}: MobileBottomNavProps) {
  const [composeOpen, setComposeOpen] = useState(false);

  useEffect(() => {
    if (!composeOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setComposeOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [composeOpen]);

  const navigate = (view: AppView) => {
    setComposeOpen(false);
    if (view === activeView) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    onSelectView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isFeed = activeView === 'feed';
  const isSearch = activeView === 'members';
  const isActivity = activeView === 'activity';
  const isProfile = activeView === 'profile';

  return (
    <>
      {/* Compose Sheet / Modal */}
      {composeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Yeni paylaşım"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#1B1345]/45 backdrop-blur-[2px]"
          onClick={() => setComposeOpen(false)}
        >
          <div
            className="w-full sm:max-w-[540px] max-h-[90dvh] overflow-y-auto bg-[#F5F5F9] dark:bg-[#14111E] rounded-t-3xl sm:rounded-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t sm:border border-[#E6E6EE] dark:border-[#2A263B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 bg-[#D4D3E3] dark:bg-[#3A354E] rounded-full mx-auto mb-3" />
            <div className="flex items-center justify-between mb-3 px-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar name={profile.displayName} src={profile.photoURL} size="sm" />
                <div className="min-w-0">
                  <h2 className="font-display text-[15.5px] font-bold text-[#1E1B2E] dark:text-[#F4F3F9] leading-tight">
                    Yeni paylaşım
                  </h2>
                  <p className="text-[11.5px] text-[#7B7891] dark:text-[#A8A4BD] truncate">
                    @{profile.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                aria-label="Kapat"
                className="w-8 h-8 flex items-center justify-center text-[#6B6880] dark:text-[#A8A4BD] hover:text-[#1E1B2E] dark:hover:text-white hover:bg-[#E7E7EE] dark:hover:bg-[#2A253C] rounded-full transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <PostComposer
              profile={profile}
              onPostCreated={(newPost) => {
                onPostCreated(newPost);
                setComposeOpen(false);
                if (activeView !== 'feed') {
                  onSelectView('feed');
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        </div>
      )}

      {/* Clean Icon-Only 5-Slot Bottom Navigation Bar */}
      <nav
        aria-label="Alt menü"
        className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#14111E]/95 backdrop-blur-md border-t border-[#EAEAF1] dark:border-[#262236] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-[480px] mx-auto h-[58px] px-2 grid grid-cols-5 items-center">
          {/* 1. Ana sayfa */}
          <button
            type="button"
            onClick={() => navigate('feed')}
            aria-label="Ana sayfa"
            aria-current={isFeed ? 'page' : undefined}
            title="Ana sayfa"
            className="group relative h-full min-h-[44px] flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
          >
            <HomeNavIcon active={isFeed} />
            {isFeed && (
              <span
                aria-hidden="true"
                className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#1E1B2E] dark:bg-white"
              />
            )}
          </button>

          {/* 2. Keşfet */}
          <button
            type="button"
            onClick={() => navigate('members')}
            aria-label="Keşfet"
            aria-current={isSearch ? 'page' : undefined}
            title="Keşfet"
            className="group relative h-full min-h-[44px] flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
          >
            <SearchNavIcon active={isSearch} />
            {isSearch && (
              <span
                aria-hidden="true"
                className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#1E1B2E] dark:bg-white"
              />
            )}
          </button>

          {/* 3. Create (+) Button — crisp dark pill (white in dark mode) with symmetric indigo/orange brand edges */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              aria-label="Yeni gönderi paylaş"
              title="Yeni gönderi paylaş"
              className="relative w-[46px] h-[30px] flex items-center justify-center active:scale-92 transition-transform duration-150 cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[40px] rounded-[9px] bg-[#34237A] dark:bg-[#7C5CFF]"
              />
              <span
                aria-hidden="true"
                className="absolute inset-y-0 right-0 w-[40px] rounded-[9px] bg-[#E56B2E]"
              />
              <span className="relative z-10 w-[40px] h-[30px] rounded-[9px] bg-[#1E1B2E] dark:bg-white text-white dark:text-[#12101A] flex items-center justify-center shadow-xs">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M10 4.25v11.5M4.25 10h11.5"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </button>
          </div>

          {/* 4. Gelen kutusu */}
          <button
            type="button"
            onClick={() => navigate('activity')}
            aria-label="Gelen kutusu"
            aria-current={isActivity ? 'page' : undefined}
            title="Gelen kutusu"
            className="group relative h-full min-h-[44px] flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
          >
            <InboxNavIcon active={isActivity} />
            {isActivity && (
              <span
                aria-hidden="true"
                className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#1E1B2E] dark:bg-white"
              />
            )}
          </button>

          {/* 5. Profil Avatar */}
          <button
            type="button"
            onClick={() => navigate('profile')}
            aria-label="Profil"
            aria-current={isProfile ? 'page' : undefined}
            title="Profil"
            className="group relative h-full min-h-[44px] flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
          >
            <span
              className={`rounded-full p-[2px] bg-white dark:bg-[#14111E] transition-all ${
                isProfile
                  ? 'ring-[1.8px] ring-[#1E1B2E] dark:ring-white'
                  : 'ring-1 ring-[#DFDFE9] dark:ring-[#3A354E] group-hover:ring-[#9E9CB0] dark:group-hover:ring-[#6F6A86]'
              }`}
            >
              <Avatar
                name={profile.displayName}
                src={profile.photoURL}
                size="xs"
              />
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
