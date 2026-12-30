import { z } from 'zod';
import {
  AtUriSchema,
  CidSchema,
  createNoteEntry,
  type CreateNoteInput,
  matchesSubject,
  type NoteEntryRecord,
  NoteEntryRecordSchema,
  type NoteSubject,
  SpaceRefSchema,
} from './note';
import { NOTE_COLLECTION, NOTE_SPACE_TYPE } from './nsid';

/** Minimal structural type matching an ATProto OAuth Agent. */
export interface SpaceAgent {
  did: string;
  fetchHandler: (path: `/${string}`, init?: RequestInit) => Promise<Response>;
}

export class NoteSpaceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'NoteSpaceError';
  }
}

const XrpcErrorSchema = z.object({
  error: z.string().optional(),
  message: z.string().optional(),
});

const WriteRecordResponseSchema = z.object({
  uri: AtUriSchema,
  cid: CidSchema,
});

const ListRecordsResponseSchema = z.object({
  records: z.array(
    z.object({
      uri: AtUriSchema,
      cid: CidSchema,
      value: z.unknown(),
    }),
  ),
  cursor: z.string().optional(),
});

export interface ListedNote {
  uri: string;
  cid: string;
  rkey: string;
  record: NoteEntryRecord;
}

export interface ListNotesOptions {
  limit?: number;
  cursor?: string;
  /** Optional client-side filter for notes matching this exact `subject`. */
  subject?: NoteSubject;
}

export interface ListNotesResult {
  items: ListedNote[];
  cursor?: string;
}

function assertNonVaultSpaceRef(spaceRef: string): string {
  const valid = SpaceRefSchema.parse(spaceRef);
  if (valid.includes(`/${NOTE_SPACE_TYPE.vault}/`)) {
    throw new Error('Refusing to write plaintext org.phonicfactory.note.entry into a vault Space');
  }
  return valid;
}

function rkeyFromUri(uri: string): string {
  const parts = uri.split('/');
  return parts[parts.length - 1] ?? uri;
}

async function parseResponse<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const err = XrpcErrorSchema.safeParse(body);
    throw new NoteSpaceError(
      res.status,
      err.data?.error ?? 'SpaceError',
      err.data?.message ?? `HTTP ${res.status}`,
    );
  }
  return schema.parse(body);
}

/**
 * Framework-free PDS Space client for Tiers 2 (`personalspace`) and 3
 * (`managedspace`). Tier 1 Private Vault notes MUST stay encrypted on-device
 * and are explicitly refused here.
 */
export function createNoteSpaceClient(agent: SpaceAgent) {
  return {
    async createNote(spaceRef: string, input: CreateNoteInput, rkey?: string) {
      const space = assertNonVaultSpaceRef(spaceRef);
      const record = createNoteEntry(input);
      const res = await agent.fetchHandler('/xrpc/com.atproto.space.createRecord', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space,
          collection: NOTE_COLLECTION,
          ...(rkey ? { rkey } : {}),
          record,
        }),
      });
      const out = await parseResponse(res, WriteRecordResponseSchema);
      return { ...out, rkey: rkeyFromUri(out.uri), record };
    },

    async putNote(spaceRef: string, rkey: string, record: NoteEntryRecord) {
      const space = assertNonVaultSpaceRef(spaceRef);
      const validated = NoteEntryRecordSchema.parse(record);
      const res = await agent.fetchHandler('/xrpc/com.atproto.space.putRecord', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space,
          collection: NOTE_COLLECTION,
          rkey,
          record: validated,
        }),
      });
      const out = await parseResponse(res, WriteRecordResponseSchema);
      return { ...out, rkey, record: validated };
    },

    async deleteNote(spaceRef: string, rkey: string): Promise<void> {
      const space = assertNonVaultSpaceRef(spaceRef);
      const res = await agent.fetchHandler('/xrpc/com.atproto.space.deleteRecord', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          space,
          collection: NOTE_COLLECTION,
          rkey,
        }),
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => undefined);
        const err = XrpcErrorSchema.safeParse(body);
        throw new NoteSpaceError(
          res.status,
          err.data?.error ?? 'SpaceError',
          err.data?.message ?? `HTTP ${res.status}`,
        );
      }
    },

    async listNotes(spaceRef: string, opts: ListNotesOptions = {}): Promise<ListNotesResult> {
      const space = assertNonVaultSpaceRef(spaceRef);
      const params = new URLSearchParams({
        space,
        collection: NOTE_COLLECTION,
        limit: String(opts.limit ?? 50),
      });
      if (opts.cursor) params.set('cursor', opts.cursor);
      const res = await agent.fetchHandler(`/xrpc/com.atproto.space.listRecords?${params.toString()}`, {
        method: 'GET',
      });
      const data = await parseResponse(res, ListRecordsResponseSchema);
      const items: ListedNote[] = [];
      for (const row of data.records) {
        const parsed = NoteEntryRecordSchema.safeParse(row.value);
        if (!parsed.success) continue;
        if (opts.subject !== undefined && !matchesSubject(parsed.data, opts.subject)) continue;
        items.push({
          uri: row.uri,
          cid: row.cid,
          rkey: rkeyFromUri(row.uri),
          record: parsed.data,
        });
      }
      return {
        items,
        ...(data.cursor ? { cursor: data.cursor } : {}),
      };
    },
  };
}
