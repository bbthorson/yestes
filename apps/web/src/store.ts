import {
  createNoteEntry,
  type CreateNoteInput,
  createNoteSpaceClient,
  didSubject,
  NOTE_SPACE_TYPE,
  recordSubject,
  type SpaceAgent,
  type StoredNote,
  updateNoteEntry,
  type UpdateNotePatch,
} from '@bbthorson/yestes-shared';

export type WebTier = 'personal' | 'shared';

export interface WebNote extends StoredNote {
  tier: WebTier;
}

/**
 * Storage adapter strictly scoped to Tiers 2 (`personal`) and 3 (`shared`).
 * Tier 1 Private Vault notes live exclusively in the encrypted native mobile app.
 */
export interface WebNoteAdapter {
  readonly mode: 'demo' | 'pds';
  listNotes(): Promise<WebNote[]>;
  createNote(tier: WebTier, input: CreateNoteInput, spaceRef?: string): Promise<WebNote>;
  updateNote(note: WebNote, patch: UpdateNotePatch): Promise<WebNote>;
  deleteNote(note: WebNote): Promise<void>;
  promoteToShared(note: WebNote, targetSpaceRef: string): Promise<WebNote>;
}

const DEMO_DID = 'did:plc:demo1234567890abcdef1234';
const DEMO_PERSONAL_SPACE = `at:space/${DEMO_DID}/${NOTE_SPACE_TYPE.personal}/default`;
const DEMO_SHARED_SPACE = `at:space/${DEMO_DID}/${NOTE_SPACE_TYPE.shared}/team`;
const STORAGE_KEY = 'yestes.web.demo.notes.v1';

function seedDemoNotes(): WebNote[] {
  const now = new Date();
  return [
    {
      tier: 'personal',
      spaceRef: DEMO_PERSONAL_SPACE,
      rkey: 'welcome',
      record: createNoteEntry(
        {
          title: 'Welcome to Yestes',
          body: [
            '# Simple, linear Markdown notes',
            '',
            'Yestes organizes notes into **three explicit storage tiers**:',
            '',
            '- **Tier 1 (Private Vault):** encrypted on-device in the native mobile app *(Obsidian model)* — never exposed on the web.',
            '- **Tier 2 (Personal Synced):** plaintext in your `com.atproto.personalspace` for seamless web + mobile access.',
            '- **Tier 3 (Shared):** plaintext in a Bouncer-managed `com.atproto.managedspace` (`pair`, `list`, or `allowlist`).',
            '',
            '> Try toggling **Edit / Split / Preview**, attaching a `subject`, or clicking **Share…** to promote a copy to a Shared Space.',
          ].join('\n'),
          tags: ['welcome', 'markdown'],
        },
        now,
      ),
    },
    {
      tier: 'personal',
      spaceRef: DEMO_PERSONAL_SPACE,
      rkey: 'contact-alice',
      record: createNoteEntry(
        {
          title: 'Alice — Follow-ups',
          body: '- Ask about the **Switchboard** Twilio number setup\n- Mention the `kinship:support` screening bypass test',
          tags: ['contacts'],
          subject: didSubject('did:plc:alice1234567890abcdef1234'),
        },
        new Date(now.getTime() - 3600_000),
      ),
    },
    {
      tier: 'shared',
      spaceRef: DEMO_SHARED_SPACE,
      rkey: 'show-prep',
      record: createNoteEntry(
        {
          title: 'Episode 12 — Voicemail Note',
          body: 'Great caller question about ATProto Spaces.\n\n1. Play clip at `04:20`\n2. Link back to [Antiphony](https://github.com/bbthorson/antiphony)',
          tags: ['voxpop', 'show-notes'],
          subject: recordSubject('at://did:plc:bob1234567890abcdef123456/dev.antiphony.audio.post/3kreply1', 'bafyreidemo123'),
        },
        new Date(now.getTime() - 7200_000),
      ),
    },
  ];
}

function readStorage(): WebNote[] | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WebNote[];
  } catch {
    return null;
  }
}

function writeStorage(notes: WebNote[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota errors in demo mode.
  }
}

/**
 * Local demo adapter persisted to `localStorage` (in-memory in tests).
 */
export class LocalDemoAdapter implements WebNoteAdapter {
  readonly mode = 'demo' as const;
  private notes: WebNote[];

  constructor(initial?: WebNote[]) {
    this.notes = initial ?? readStorage() ?? seedDemoNotes();
  }

  private persist(): void {
    writeStorage(this.notes);
  }

  async listNotes(): Promise<WebNote[]> {
    return [...this.notes].sort((a, b) => {
      const ta = a.record.updatedAt ?? a.record.createdAt;
      const tb = b.record.updatedAt ?? b.record.createdAt;
      return tb.localeCompare(ta);
    });
  }

  async createNote(tier: WebTier, input: CreateNoteInput, spaceRef?: string): Promise<WebNote> {
    const rkey = `n_${crypto.randomUUID().slice(0, 12)}`;
    const note: WebNote = {
      tier,
      spaceRef: spaceRef ?? (tier === 'shared' ? DEMO_SHARED_SPACE : DEMO_PERSONAL_SPACE),
      rkey,
      record: createNoteEntry(input),
    };
    this.notes = [note, ...this.notes];
    this.persist();
    return note;
  }

  async updateNote(note: WebNote, patch: UpdateNotePatch): Promise<WebNote> {
    const updated: WebNote = {
      ...note,
      record: updateNoteEntry(note.record, patch),
    };
    this.notes = this.notes.map((n) => (n.rkey === note.rkey && n.tier === note.tier ? updated : n));
    this.persist();
    return updated;
  }

  async deleteNote(note: WebNote): Promise<void> {
    this.notes = this.notes.filter((n) => !(n.rkey === note.rkey && n.tier === note.tier));
    this.persist();
  }

  async promoteToShared(note: WebNote, targetSpaceRef: string): Promise<WebNote> {
    return this.createNote(
      'shared',
      {
        title: note.record.title,
        body: note.record.body,
        tags: note.record.tags,
        subject: note.record.subject,
        audio: note.record.audio,
      },
      targetSpaceRef,
    );
  }
}

/**
 * Live ATProto PDS Space adapter built on `@bbthorson/yestes-shared`.
 */
export class PdsSpaceAdapter implements WebNoteAdapter {
  readonly mode = 'pds' as const;
  private readonly client: ReturnType<typeof createNoteSpaceClient>;

  constructor(
    agent: SpaceAgent,
    private readonly personalSpaceRef: string,
    private readonly sharedSpaceRefs: readonly string[] = [],
  ) {
    this.client = createNoteSpaceClient(agent);
  }

  async listNotes(): Promise<WebNote[]> {
    const personal = await this.client.listNotes(this.personalSpaceRef);
    const results: WebNote[] = personal.items.map((item) => ({
      tier: 'personal',
      spaceRef: this.personalSpaceRef,
      uri: item.uri,
      cid: item.cid,
      rkey: item.rkey,
      record: item.record,
    }));

    for (const spaceRef of this.sharedSpaceRefs) {
      const shared = await this.client.listNotes(spaceRef);
      for (const item of shared.items) {
        results.push({
          tier: 'shared',
          spaceRef,
          uri: item.uri,
          cid: item.cid,
          rkey: item.rkey,
          record: item.record,
        });
      }
    }

    return results.sort((a, b) => {
      const ta = a.record.updatedAt ?? a.record.createdAt;
      const tb = b.record.updatedAt ?? b.record.createdAt;
      return tb.localeCompare(ta);
    });
  }

  async createNote(tier: WebTier, input: CreateNoteInput, spaceRef?: string): Promise<WebNote> {
    const target = spaceRef ?? (tier === 'personal' ? this.personalSpaceRef : this.sharedSpaceRefs[0]);
    if (!target) throw new Error('No target Space ref configured');
    const created = await this.client.createNote(target, input);
    return { tier, spaceRef: target, uri: created.uri, cid: created.cid, rkey: created.rkey, record: created.record };
  }

  async updateNote(note: WebNote, patch: UpdateNotePatch): Promise<WebNote> {
    if (!note.spaceRef) throw new Error('Note is missing spaceRef');
    const nextRecord = updateNoteEntry(note.record, patch);
    const put = await this.client.putNote(note.spaceRef, note.rkey, nextRecord);
    return { ...note, uri: put.uri, cid: put.cid, record: put.record };
  }

  async deleteNote(note: WebNote): Promise<void> {
    if (!note.spaceRef) throw new Error('Note is missing spaceRef');
    await this.client.deleteNote(note.spaceRef, note.rkey);
  }

  async promoteToShared(note: WebNote, targetSpaceRef: string): Promise<WebNote> {
    return this.createNote(
      'shared',
      {
        title: note.record.title,
        body: note.record.body,
        tags: note.record.tags,
        subject: note.record.subject,
        audio: note.record.audio,
      },
      targetSpaceRef,
    );
  }
}
