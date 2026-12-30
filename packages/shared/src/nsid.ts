/**
 * Centralized NSID and OAuth scope registry for Yestes (`org.phonicfactory.note.*`).
 */
export const YESTES_NS = 'org.phonicfactory.note';

export const NOTE_COLLECTION = `${YESTES_NS}.entry`;

export const NOTE_SPACE_TYPE = {
  personal: `${YESTES_NS}.space.personal`,
  shared: `${YESTES_NS}.space.shared`,
  vault: `${YESTES_NS}.space.vault`,
} as const;

export const NOTE_SUBJECT_TYPE = {
  did: `${NOTE_COLLECTION}#didSubject`,
  record: 'com.atproto.repo.strongRef',
  space: `${NOTE_COLLECTION}#spaceSubject`,
} as const;

export const NOTE_OAUTH_SCOPE = {
  notes: `repo:${NOTE_COLLECTION}`,
  audioPost: 'repo:dev.antiphony.audio.post',
  audioBlob: 'blob:audio/*',
} as const;
