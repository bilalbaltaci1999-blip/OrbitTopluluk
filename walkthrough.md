# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Friends-Only Story Access Leak | `firestore.rules` | 378 | Any signed-in verified user could read or list stories marked as `friends`, even if they had no mutual relationship with the author. | High | Fixed | Restricted `friends` and `close_friends` story reads and queries to users listed in `allowedViewerIds`, and populated `allowedViewerIds` with mutual friends on the client. |
| Wildcard Cross-Origin Messaging | `src/components/StoryViewerModal.tsx` | 242 | YouTube playback commands were sent via `postMessage(..., '*')`, allowing any iframe origin in the slot to receive messages. | Medium | Fixed | Scoped `postMessage` `targetOrigin` strictly to `'https://www.youtube.com'`. |
| Unverified Chat Message Deletion | `firestore.rules` | 368 | Chat message deletion checked sender ownership without confirming the sender remained a member of the parent `/chats/{chatId}` document. | Medium | Fixed | Added `exists` and parent chat `memberIds` membership verification to the message delete rule. |
| Unchecked Array Elements & Counters | `firestore.rules` | 100 | List fields (`memberIds`, `allowedViewerIds`, `storyIds`) only checked list type/size, and `deletePost` could try to decrement `postsCount` below `0`. | Low | Fixed | Added ID format element checks on list fields in `firestore.rules` and added a positive-count check in `src/services/socialService.ts` before decrementing `postsCount`. |
| Follow Graph Validation | `firestore.rules` | 440 | Newly added follow connections needed protection against self-follows, spoofed `followerId`, and non-existent targets. | High | Fixed | Enforced deterministic `{followerId}_{followingId}` composite IDs, `followerId == request.auth.uid`, `followerId != followingId`, target profile existence, and immutable follow records. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Private PII Isolation | `firestore.rules` | User email records in `/users/{userId}` can only be read or updated by the owning user; public `/profiles/{userId}` documents hold no email or private PII. |
| Safe URL & Media Handling | `src/lib/validation.ts`, `src/lib/storyAudio.ts` | Profile photos and story media/audio links enforce strict `https://` allowlists and provider URL parsing; zero raw HTML injection sinks exist in the UI. |
| Dependency Security | `package.json`, `bun.lock` | `bun audit` verified 0 known vulnerabilities across 441 installed packages. |
| Atomic Likes & Counts | `firestore.rules`, `src/services/socialService.ts` | Likes require a matched write batch (`getAfter`/`existsAfter`) so `likesCount` cannot be arbitrarily inflated. |

## PoC Verification

### 1. Non-Friend Reading a Friends-Only Story
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Per-User Access Check on Friends Stories |
| Impact | High |
| Affected File | `firestore.rules:378-391` |
| Test Scenario | Verified user `uid_stranger` runs a Firestore `list` or `get` request for `/stories/{storyId}` where `visibility == 'friends'` authored by `uid_alice` (with `allowedViewerIds: ['uid_bob']`). |

#### How It Was Fixed
Removed the blanket `resource.data.visibility == 'friends'` allowance in `firestore.rules` and required `request.auth.uid in resource.data.allowedViewerIds` for both `get` and `list`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `uid_stranger` queries `/stories` with `visibility == 'friends'` | Request enters `match /stories/{storyId}` (`allow list`) |
| 2 | Firestore checks `visibility == 'public'` (false), `authorId == 'uid_stranger'` (false), and `'uid_stranger' in resource.data.allowedViewerIds` (false) | Access condition evaluates to `false` |
| 3 | Firestore rejects the read | **`PERMISSION_DENIED`** |

#### Conclusion
**Fix Verified** - Only the author and explicit mutual/selected viewer IDs in `allowedViewerIds` can query or read `friends` stories.

### 2. Cross-Origin Wildcard `postMessage` on YouTube Player
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive `postMessage` Target Origin |
| Impact | Medium |
| Affected File | `src/components/StoryViewerModal.tsx:242-254,619-636` |
| Test Scenario | Unmute command `{ event: 'command', func: 'unMute' }` dispatched when toggling sound on a YouTube-backed story. |

#### How It Was Fixed
Replaced `'*'` with `'https://www.youtube.com'` in all `ytIframeRef.current?.contentWindow.postMessage(...)` calls and enforced YouTube embed URLs via `parseStoryAudioURL`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User taps the unmute button on a YouTube story | Sound toggle handler invokes `win.postMessage(...)` |
| 2 | Browser checks iframe origin against explicit `targetOrigin` (`'https://www.youtube.com'`) | Non-YouTube origins are rejected by browser SOP |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Playback control messages are strictly confined to `https://www.youtube.com`.

### 3. Spoofed Follow or Self-Follow Write
#### Summary
| Field | Value |
|---|---|
| Issue Type | Relationship Spoofing / Self-Follow |
| Impact | High |
| Affected File | `firestore.rules:440-457` |
| Test Scenario | Verified user `uid_attacker` attempts `POST /follows/uid_victim_uid_target` or `POST /follows/uid_attacker_uid_attacker`. |

#### How It Was Fixed
Added deterministic document ID validation (`{followerId}_{followingId}`), owner check (`incoming().followerId == request.auth.uid`), distinct user check (`followerId != followingId`), and profile existence checks.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Write reaches `match /follows/{followId}` (`allow create`) | Validation checks `isValidFollow(incoming(), followId)` |
| 2 | Self-follow fails `data.followerId != data.followingId`; spoofed ID fails `incoming().followerId == request.auth.uid` | Access condition evaluates to `false` |
| 3 | Firestore rejects the write | **`PERMISSION_DENIED`** |

#### Conclusion
**Fix Verified** - Users can only create follow edges from their own verified UID to another existing member profile.
