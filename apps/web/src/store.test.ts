import { didSubject, NOTE_SPACE_TYPE } from '@bbthorson/yestes-shared';
import { describe, expect, it } from 'vitest';
import { LocalDemoAdapter } from './store';

const SHARED_SPACE = `at:space/did:plc:alice1234567890abcdef1234/${NOTE_SPACE_TYPE.shared}/team`;

describe('LocalDemoAdapter', () => {
  it('supports create, update, promoteToShared, and delete', async () => {
    const adapter = new LocalDemoAdapter([]);

    const created = await adapter.createNote('personal', {
      title: 'Draft',
      body: 'Hello',
      subject: didSubject('did:plc:bob1234567890abcdef123456'),
    });
    expect(created.tier).toBe('personal');
    expect(await adapter.listNotes()).toHaveLength(1);

    const updated = await adapter.updateNote(created, { body: 'Hello world' });
    expect(updated.record.body).toBe('Hello world');
    expect(updated.record.updatedAt).toBeDefined();

    const shared = await adapter.promoteToShared(updated, SHARED_SPACE);
    expect(shared.tier).toBe('shared');
    expect(shared.spaceRef).toBe(SHARED_SPACE);
    expect(shared.record.body).toBe('Hello world');
    expect(await adapter.listNotes()).toHaveLength(2);

    await adapter.deleteNote(updated);
    const remaining = await adapter.listNotes();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.tier).toBe('shared');
  });
});
