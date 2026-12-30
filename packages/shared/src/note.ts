import { z } from 'zod';
import { NOTE_COLLECTION, NOTE_SUBJECT_TYPE } from './nsid';

export const DidSchema = z.string().regex(/^did:[a-z]+:[a-zA-Z0-9._:%-]+$/, 'not a DID');
export type Did = z.infer<typeof DidSchema>;

export const AtUriSchema = z.string().min(5).max(2048).startsWith('at://', 'not an AT URI');
export type AtUri = z.infer<typeof AtUriSchema>;

export const CidSchema = z.string().min(1).max(256);
export type Cid = z.infer<typeof CidSchema>;

const DID_RE = /^did:[a-z]+:[a-zA-Z0-9._:%-]*[a-zA-Z0-9._-]$/;
const NSID_RE = /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+$/;
const SKEY_RE = /^[a-zA-Z0-9._:~-]{1,512}$/;

export function isValidSpaceRef(value: string): boolean {
  if (!value.startsWith('at:space/')) return false;
  const [authority, type, skey, ...rest] = value.slice('at:space/'.length).split('/');
  if (!authority || !type || !skey || rest.length > 0) return false;
  return DID_RE.test(authority) && NSID_RE.test(type) && SKEY_RE.test(skey) && skey !== '.' && skey !== '..';
}

export const SpaceRefSchema = z.string().max(1024).refine(isValidSpaceRef, 'not a valid space ref');
export type SpaceRef = z.infer<typeof SpaceRefSchema>;

export const StrongRefSchema = z.object({
  uri: AtUriSchema,
  cid: CidSchema,
});
export type StrongRef = z.infer<typeof StrongRefSchema>;

export const DidSubjectSchema = z.object({
  $type: z.literal(NOTE_SUBJECT_TYPE.did),
  did: DidSchema,
});
export type DidSubject = z.infer<typeof DidSubjectSchema>;

export const RecordSubjectSchema = z.object({
  $type: z.literal(NOTE_SUBJECT_TYPE.record),
  uri: AtUriSchema,
  cid: CidSchema,
});
export type RecordSubject = z.infer<typeof RecordSubjectSchema>;

export const SpaceSubjectSchema = z.object({
  $type: z.literal(NOTE_SUBJECT_TYPE.space),
  spaceRef: SpaceRefSchema,
});
export type SpaceSubject = z.infer<typeof SpaceSubjectSchema>;

export const NoteSubjectSchema = z.discriminatedUnion('$type', [
  DidSubjectSchema,
  RecordSubjectSchema,
  SpaceSubjectSchema,
]);
export type NoteSubject = z.infer<typeof NoteSubjectSchema>;

export const NoteTagSchema = z.string().min(1).max(64);

export const NoteEntryRecordSchema = z.object({
  $type: z.literal(NOTE_COLLECTION).default(NOTE_COLLECTION),
  title: z.string().max(300).optional(),
  body: z.string().max(100_000),
  tags: z.array(NoteTagSchema).max(20).optional(),
  subject: NoteSubjectSchema.optional(),
  audio: StrongRefSchema.optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});
export type NoteEntryRecord = z.infer<typeof NoteEntryRecordSchema>;

export const StorageTierSchema = z.enum(['vault', 'personal', 'shared']);
export type StorageTier = z.infer<typeof StorageTierSchema>;

export const StoredNoteSchema = z.object({
  tier: StorageTierSchema,
  spaceRef: SpaceRefSchema.optional(),
  uri: AtUriSchema.optional(),
  cid: CidSchema.optional(),
  rkey: z.string().min(1).max(512),
  record: NoteEntryRecordSchema,
});
export type StoredNote = z.infer<typeof StoredNoteSchema>;

export function didSubject(did: string): DidSubject {
  return DidSubjectSchema.parse({ $type: NOTE_SUBJECT_TYPE.did, did });
}

export function recordSubject(uri: string, cid: string): RecordSubject {
  return RecordSubjectSchema.parse({ $type: NOTE_SUBJECT_TYPE.record, uri, cid });
}

export function spaceSubject(spaceRef: string): SpaceSubject {
  return SpaceSubjectSchema.parse({ $type: NOTE_SUBJECT_TYPE.space, spaceRef });
}

/** Stable grouping key for indexing or filtering notes by their `subject`. */
export function subjectKey(subject: NoteSubject | undefined): string {
  if (!subject) return 'standalone';
  switch (subject.$type) {
    case NOTE_SUBJECT_TYPE.did:
      return `did:${subject.did}`;
    case NOTE_SUBJECT_TYPE.record:
      return `record:${subject.uri}`;
    case NOTE_SUBJECT_TYPE.space:
      return `space:${subject.spaceRef}`;
  }
}

export function matchesSubject(record: Pick<NoteEntryRecord, 'subject'>, filter: NoteSubject | undefined): boolean {
  return subjectKey(record.subject) === subjectKey(filter);
}

export interface CreateNoteInput {
  title?: string;
  body: string;
  tags?: string[];
  subject?: NoteSubject;
  audio?: StrongRef;
}

export function createNoteEntry(input: CreateNoteInput, now: Date = new Date()): NoteEntryRecord {
  return NoteEntryRecordSchema.parse({
    $type: NOTE_COLLECTION,
    ...(input.title !== undefined ? { title: input.title } : {}),
    body: input.body,
    ...(input.tags !== undefined ? { tags: [...new Set(input.tags)] } : {}),
    ...(input.subject !== undefined ? { subject: input.subject } : {}),
    ...(input.audio !== undefined ? { audio: input.audio } : {}),
    createdAt: now.toISOString(),
  });
}

export interface UpdateNotePatch {
  title?: string | null;
  body?: string;
  tags?: string[] | null;
  subject?: NoteSubject | null;
  audio?: StrongRef | null;
}

export function updateNoteEntry(
  existing: NoteEntryRecord,
  patch: UpdateNotePatch,
  now: Date = new Date(),
): NoteEntryRecord {
  const next: Record<string, unknown> = {
    $type: NOTE_COLLECTION,
    body: patch.body !== undefined ? patch.body : existing.body,
    createdAt: existing.createdAt,
    updatedAt: now.toISOString(),
  };

  const title = patch.title === undefined ? existing.title : patch.title;
  if (title !== undefined && title !== null) next.title = title;

  const tags = patch.tags === undefined ? existing.tags : patch.tags;
  if (tags !== undefined && tags !== null) next.tags = [...new Set(tags)];

  const subject = patch.subject === undefined ? existing.subject : patch.subject;
  if (subject !== undefined && subject !== null) next.subject = subject;

  const audio = patch.audio === undefined ? existing.audio : patch.audio;
  if (audio !== undefined && audio !== null) next.audio = audio;

  return NoteEntryRecordSchema.parse(next);
}
