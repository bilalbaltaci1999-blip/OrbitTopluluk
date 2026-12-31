import { useEffect, useRef, useState } from 'react';
import { Calendar, Loader2, MapPin, X } from 'lucide-react';
import { recordProfileView } from '../services/socialService';
import type { PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface MemberProfileModalProps {
  member: PublicProfile;
  currentUser: PublicProfile;
  isFollowing: boolean;
  busyFollow?: boolean;
  onToggleFollow: (targetUid: string) => void;
  onClose: () => void;
}

const DEFAULT_BANNER_PATH = '/src/assets/images/profile_banner_minimal_1798661966515.jpg';

export function MemberProfileModal({
  member,
  currentUser,
  isFollowing,
  busyFollow = false,
  onToggleFollow,
  onClose,
}: MemberProfileModalProps) {
  const [bannerFailed, setBannerFailed] = useState(false);
  const bannerSrc = member.bannerURL?.trim() || DEFAULT_BANNER_PATH;

  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const recordedForKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setBannerFailed(false);
  }, [bannerSrc]);

  useEffect(() => {
    if (member.uid === currentUser.uid) return;
    if (currentUser.profileViewsEnabled === false) return;
    const visitKey = `${currentUser.uid}:${member.uid}`;
    if (recordedForKeyRef.current === visitKey) return;
    recordedForKeyRef.current = visitKey;
    void recordProfileView({ targetUid: member.uid, viewer: currentUserRef.current });
  }, [member.uid, currentUser.uid, currentUser.profileViewsEnabled]);

  const joinedLabel = member.createdAt?.toDate
    ? member.createdAt.toDate().toLocaleDateString('tr-TR', {
        month: 'long',
        year: 'numeric',
      })
    : 'Topluluk üyesi';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${member.displayName} profili`}
      className="fixed inset-0 z-[60] bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[400px] bg-white rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
      >
        <div className="relative h-32 w-full bg-[#241957] overflow-hidden">
          {!bannerFailed ? (
            <img
              src={bannerSrc}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#1B1345] via-[#34237A] to-[#4A3898]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 to-black/15" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5">
          <div className="flex items-end justify-between -mt-10 mb-3">
            <div className="rounded-full p-1 bg-white shadow-sm">
              <Avatar name={member.displayName} src={member.photoURL} size="xl" />
            </div>
            {member.uid !== currentUser.uid && (
              <button
                type="button"
                disabled={busyFollow}
                onClick={() => onToggleFollow(member.uid)}
                className={`h-9 min-w-[100px] px-4 rounded-full text-sm font-semibold inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60 ${
                  isFollowing
                    ? 'bg-[#F1F1F3] hover:bg-[#E5E5EA] text-[#12101A]'
                    : 'bg-[#FE2C55] hover:bg-[#E0244A] text-white'
                }`}
              >
                {busyFollow ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isFollowing ? (
                  'Takipte'
                ) : (
                  'Takip Et'
                )}
              </button>
            )}
          </div>

          <h2 className="font-display text-xl font-bold text-[#12101A] leading-tight">
            {member.displayName}
          </h2>
          <p className="text-sm font-mono text-[#7B7891] mt-0.5">
            @{member.username}
          </p>

          {member.bio && (
            <p className="mt-3 text-sm text-[#1E1B2E] leading-relaxed">
              {member.bio}
            </p>
          )}

          <div className="mt-4 pt-3 border-t border-[#F0F0F5] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#7B7891]">
            {member.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {member.location}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              {joinedLabel}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
