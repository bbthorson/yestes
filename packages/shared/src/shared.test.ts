import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  createNoteEntry,
  createNoteSpaceClient,
  didSubject,
  matchesSubject,
  NOTE_COLLECTION,
  NOTE_SPACE_TYPE,
  NOTE_SUBJECT_TYPE,
  NoteSpaceError,
  recordSubject,
  spaceSubject,
  subjectKey,
  updateNoteEntry,
} from './index';

const here = dirname(fileURLToPath(import.meta.url));
const ALICE = 'did:plc:alice1234567890abcdef1234';
const BOB = 'did:plc:bob1234567890abcdef123456';
const PERSONAL_SPACE = `at:space/${ALICE}/${NOTE_SPACE_TYPE.personal}/default`;
const VAULT_SPACE = `at:space/${ALICE}/${NOTE_SPACE_TYPE.vault}/private`;
const REPLY_URI = `at://${BOB}/dev.antiphony.audio.post/3kreply1`;
const REPLY_CID = 'bafyreihash123456';

describe('lexicon drift check', () => {
  it('stays aligned with lexicons/org/phonicfactory/note/entry.json', () => {
    const lexiconPath = join(here, '../../../lexicons/org/phonicfactory/note/entry.json');
    const lexicon = JSON.parse(readFileSync(lexiconPath, 'utf8')) as {
      id: string;
      defs: {
        main: {
          record: {
            properties: {
              subject: { refs: string[] };
            };
          };
        };
      };
    };
    expect(lexicon.id).toBe(NOTE_COLLECTION);
    const expandedRefs = lexicon.defs.main.record.properties.subject.refs.map((ref) =>
      ref.startsWith('#') ? `${lexicon.id}${ref}` : ref,
    );
    expect(expandedRefs).toEqual([
      NOTE_SUBJECT_TYPE.did,
      NOTE_SUBJECT_TYPE.record,
      NOTE_SUBJECT_TYPE.space,
    ]);
  });
});

describe('note entry & subject helpers', () => {
  it('creates, deduplicates tags, updates, and preserves createdAt', () => {
    const t1 = new Date('2026-12-30T00:00:00.000Z');
    const t2 = new Date('2026-12-30T01:00:00.000Z');
    const note = createNoteEntry(
      {
        title: 'Call prep',
        body: 'Ask about Q1 launch.',
        tags: ['work', 'prep', 'work'],
        subject: didSubject(BOB),
      },
      t1,
    );
    expect(note.$type).toBe(NOTE_COLLECTION);
    expect(note.tags).toEqual(['work', 'prep']);
    expect(note.createdAt).toBe(t1.toISOString());

    const updated = updateNoteEntry(note, { body: 'Asked and confirmed.', title: null }, t2);
    expect(updated.title).toBeUndefined();
    expect(updated.body).toBe('Asked and confirmed.');
    expect(updated.createdAt).toBe(t1.toISOString());
    expect(updated.updatedAt).toBe(t2.toISOString());
  });

  it('computes subject keys and matches filters', () => {
    const d = didSubject(BOB);
    const r = recordSubject(REPLY_URI, REPLY_CID);
    const s = spaceSubject(`at:space/${ALICE}/dev.antiphony.space.conversation/3kpair`);

    expect(subjectKey(undefined)).toBe('standalone');
    expect(subjectKey(d)).toBe(`did:${BOB}`);
    expect(subjectKey(r)).toBe(`record:${REPLY_URI}`);
    expect(subjectKey(s)).toContain('space:at:space/');

    const note = createNoteEntry({ body: 'Follow up', subject: r });
    expect(matchesSubject(note, r)).toBe(true);
    expect(matchesSubject(note, d)).toBe(false);
    expect(matchesSubject(note, undefined)).toBe(false);
  });
});

describe('createNoteSpaceClient', () => {
  it('refuses plaintext writes/reads on a vault Space', async () => {
    const client = createNoteSpaceClient({
      did: ALICE,
      fetchHandler: vi.fn(),
    });
    await expect(client.createNote(VAULT_SPACE, { body: 'secret' })).rejects.toThrow(/vault Space/);
    await expect(client.listNotes(VAULT_SPACE)).rejects.toThrow(/vault Space/);
  });

  it('creates, puts, lists with subject filter, and deletes notes', async () => {
    const noteA = createNoteEntry({ body: 'About Bob', subject: didSubject(BOB) });
    const noteB = createNoteEntry({ body: 'Standalone note' });

    const fetchHandler = vi.fn(async (path: `/${string}`, init?: RequestInit) => {
      if (path.startsWith('/xrpc/com.atproto.space.createRecord')) {
        return new Response(
          JSON.stringify({ uri: `at://${ALICE}/${NOTE_COLLECTION}/3kone`, cid: 'bafy1' }),
          { status: 200 },
        );
      }
      if (path.startsWith('/xrpc/com.atproto.space.putRecord')) {
        return new Response(
          JSON.stringify({ uri: `at://${ALICE}/${NOTE_COLLECTION}/3kone`, cid: 'bafy2' }),
          { status: 200 },
        );
      }
      if (path.startsWith('/xrpc/com.atproto.space.listRecords')) {
        return new Response(
          JSON.stringify({
            records: [
              { uri: `at://${ALICE}/${NOTE_COLLECTION}/3kone`, cid: 'bafy1', value: noteA },
              { uri: `at://${ALICE}/${NOTE_COLLECTION}/3ktwo`, cid: 'bafy2', value: noteB },
            ],
            cursor: 'next-1',
          }),
          { status: 200 },
        );
      }
      if (path.startsWith('/xrpc/com.atproto.space.deleteRecord') && init?.method === 'POST') {
        return new Response(null, { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'NotFound', message: 'missing' }), { status: 404 });
    });

    const client = createNoteSpaceClient({ did: ALICE, fetchHandler });

    const created = await client.createNote(PERSONAL_SPACE, { body: 'About Bob', subject: didSubject(BOB) });
    expect(created.rkey).toBe('3kone');

    const updated = await client.putNote(PERSONAL_SPACE, '3kone', updateNoteEntry(created.record, { body: 'Updated' }));
    expect(updated.cid).toBe('bafy2');

    const filtered = await client.listNotes(PERSONAL_SPACE, { subject: didSubject(BOB) });
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0]!.record.body).toBe('About Bob');
    expect(filtered.cursor).toBe('next-1');

    await client.deleteNote(PERSONAL_SPACE, '3kone');
  });

  it('throws NoteSpaceError on non-2xx responses', async () => {
    const client = createNoteSpaceClient({
      did: ALICE,
      fetchHandler: async () =>
        new Response(JSON.stringify({ error: 'AuthRequired', message: 'expired' }), { status: 401 }),
    });
    await expect(client.listNotes(PERSONAL_SPACE)).rejects.toMatchObject({
      name: 'NoteSpaceError',
      status: 401,
      code: 'AuthRequired',
    });
    expect(new NoteSpaceError(403, 'Forbidden', 'no').status).toBe(403);
  });
});
