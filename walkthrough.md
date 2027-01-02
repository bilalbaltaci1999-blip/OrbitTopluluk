# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Oversized Chat Text & Delete Check | `firestore.rules` | 162, 578 | Any message up to 200 KB of arbitrary text passed the rule even when not an image message, and deleting a message no longer re-verified membership in the parent chat. | Medium | Fixed | Restricted payloads over 1,500 characters strictly to valid `[IMG]data:image/(jpeg|jpg|png|webp);base64,...` image messages (with optional caption) and re-added parent chat membership verification on message deletion. |
| Weak Website Link Filtering | `src/lib/profileLinks.ts` | 14 | Profile website links used a standalone regex that did not block `localhost`, `.local`/`.internal` hostnames, ports, userinfo, or control characters. | Medium | Fixed | Replaced the standalone regex with the shared `isSafeExternalHttpsUrl` URL parser check. |
| Unvalidated Chat Images & Story Audio in Service Layer | `src/services/socialService.ts` | 619, 770, 855 | `sendChatMessage` accepted `[IMG]` payloads without verifying the image URL format, and `createStory`/`updateStory` only truncated `audioURL` without re-validating supported HTTPS audio URLs. | Medium | Fixed | Added `validatePhotoUrl` for chat image payloads and `validateStoryAudioInput` for story audio URLs inside the service functions. |
| QR Scanner Camera Loop & Unchecked Gallery File | `src/components/QrScannerView.tsx` | 71, 197 | `handleDecoded` depended on changing state and caused the live camera stream to stop and restart during scanning; gallery QR uploads skipped MIME/size checks and had no decode error handler. | Medium | Fixed | Stabilized scan gating with refs, capped invalid decoded text display at 160 characters, added image MIME and 15 MB size checks, scaled large images before decoding, and revoked temporary object URLs cleanly. |
| Blocked List Gaps & Mobile Export Reliability | `src/components/SettingsView.tsx` | 428, 510 | Blocked user IDs outside the first 100 loaded members were hidden in Settings even though the badge counted them, and `URL.revokeObjectURL` ran synchronously after download click. | Low | Fixed | Added fallback rows with unblock actions for any blocked UID not in the loaded member slice, delayed `revokeObjectURL` by 1 second for mobile browsers, and reset confirmation states on navigation. |
| Untyped Browser Translation & Timer Cleanup | `src/lib/translate.ts`, `src/components/VerticalFeedView.tsx` | 7, 130 | Device translation used an unchecked `any` cast without guarding empty input or partial APIs; feed toast timeout was not cleared on unmount. | Low | Fixed | Replaced `any` with typed interfaces, guarded empty input and missing `.create` methods, and cleared the toast timer on unmount. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Private User Data Isolation | `firestore.rules` | Email and account metadata in `/users/{userId}` remain strictly owner-only; public `/profiles/{userId}` records hold no private PII. |
| Safe Rendering & Messaging | `src/components/StoryViewerModal.tsx`, `src/components/ProfileLinks.tsx` | Zero raw HTML sinks (`innerHTML`, `dangerouslySetInnerHTML`); YouTube `postMessage` calls restrict `targetOrigin` strictly to `https://www.youtube.com`; external links include `noopener noreferrer`. |
| Blueprint Synchronization | `firebase-blueprint.json` | Updated `PublicProfile` schema to match the five profile link fields (`website`, `instagram`, `tiktok`, `youtube`, `x`) enforced in `firestore.rules`. |
| Dependency Security | `package.json`, `bun.lock` | `bun audit` checked 452 packages and found 0 known vulnerabilities. |
| Auth & Atomic Writes | `firestore.rules`, `src/services/socialService.ts` | Verified email is enforced on reads/writes, follows enforce deterministic `{followerId}_{followingId}` IDs and prevent self-follows, and likes/comments enforce atomic batch counter updates. |

## PoC Verification

### 1. Oversized Non-Image Chat Message & Non-Member Delete
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Payload Format Restriction & Membership Check |
| Impact | Medium |
| Affected File | `firestore.rules:162-166, 578-583` |
| Test Scenario | A verified user sends a 100 KB plain-text message inside a group chat, or attempts to delete an old message after losing chat membership. |

#### How It Was Fixed
Added an RE2 format check requiring messages longer than 1,500 characters to match a valid `[IMG]data:image/...` payload, and verified parent chat membership in `allow delete`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Oversized plain-text write enters `isValidChatMessage` | `data.text.size() <= 1500` is false and `[IMG]data:image/...` regex fails |
| 2 | Delete request enters `match /chats/{chatId}/messages/{messageId}` | Checks `request.auth.uid in get(/chats/{chatId}).data.memberIds` |
| 3 | Final result | **`PERMISSION_DENIED`** |

#### Conclusion
**Fix Verified** - Only normal-length text or properly formatted image payloads are accepted, and only current chat members can delete their own messages.

### 2. Unsafe Website URL in Profile Links
#### Summary
| Field | Value |
|---|---|
| Issue Type | Incomplete URL Validation |
| Impact | Medium |
| Affected File | `src/lib/profileLinks.ts:21` |
| Test Scenario | Submitting `https://localhost.local/test` or `https://user:pass@example.com` as a profile website link. |

#### How It Was Fixed
Delegated website validation directly to `isSafeExternalHttpsUrl` in `src/lib/validation.ts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User input enters `normalizeLink('website', raw)` | Prefixed with `https://` if scheme absent |
| 2 | `isSafeExternalHttpsUrl(value)` parses URL and checks protocol, credentials, port, host, and control chars | Rejects `localhost`, `.local`, `.internal`, ports, userinfo, and raw IPv4 |
| 3 | Final result | **Returns `null` (Rejected)** |

#### Conclusion
**Fix Verified** - Profile website links use strict URL parsing consistent with the rest of the application.

### 3. Malformed `[IMG]` Chat Payload or Invalid Story Audio URL via Service Layer
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Service-Layer Input Validation |
| Impact | Medium |
| Affected File | `src/services/socialService.ts:619, 770, 855` |
| Test Scenario | Calling `sendChatMessage` with `[IMG]javascript:alert(1)` or `createStory` with `audioURL: "http://example.com/a.mp3"`. |

#### How It Was Fixed
Added `validatePhotoUrl` for `[IMG]` headers in `sendChatMessage` and `validateStoryAudioInput` in `createStory`/`updateStory`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload enters `sendChatMessage` or `createStory`/`updateStory` | URL extracted and trimmed |
| 2 | Validation function runs before Firestore batch creation | Fails check and throws Turkish validation error |
| 3 | Final result | **Blocked Before Write** |

#### Conclusion
**Fix Verified** - Invalid media and audio links are rejected before any Firestore write is attempted.
