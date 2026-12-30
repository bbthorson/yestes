import {
  didSubject,
  NOTE_SUBJECT_TYPE,
  type NoteSubject,
  recordSubject,
  spaceSubject,
  subjectKey,
} from '@bbthorson/yestes-shared';
import { renderMarkdown } from './markdown';
import { safeSetHTML } from './sanitize';
import { LocalDemoAdapter, type WebNote, type WebTier } from './store';

const adapter = new LocalDemoAdapter();

let notes: WebNote[] = [];
let activeRkey: string | null = null;
let tierFilter: 'all' | WebTier = 'all';
let subjectFilter: 'all' | 'standalone' | 'did' | 'record' | 'space' = 'all';
let searchQuery = '';
let saveTimer: number | undefined;

const noteListEl = document.getElementById('note-list')!;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const subjectFilterEl = document.getElementById('subject-filter') as HTMLSelectElement;
const emptyStateEl = document.getElementById('empty-state')!;
const editorViewEl = document.getElementById('editor-view')!;
const editorSplitEl = document.getElementById('editor-split')!;
const tierBadgeEl = document.getElementById('note-tier-badge')!;
const subjectChipEl = document.getElementById('note-subject-chip')!;
const saveStatusEl = document.getElementById('save-status')!;
const titleInput = document.getElementById('note-title') as HTMLInputElement;
const tagsInput = document.getElementById('note-tags') as HTMLInputElement;
const subjectKindSelect = document.getElementById('note-subject-kind') as HTMLSelectElement;
const subjectValueWrap = document.getElementById('subject-value-wrap')!;
const subjectValueLabel = document.getElementById('subject-value-label')!;
const subjectValueInput = document.getElementById('note-subject-value') as HTMLInputElement;
const bodyInput = document.getElementById('note-body') as HTMLTextAreaElement;
const previewEl = document.getElementById('note-preview')!;
const promoteBtn = document.getElementById('promote-btn') as HTMLButtonElement;
const deleteBtn = document.getElementById('delete-btn') as HTMLButtonElement;
const deleteDialog = document.getElementById('delete-dialog') as HTMLDialogElement;
const promoteDialog = document.getElementById('promote-dialog') as HTMLDialogElement;
const promoteSpaceInput = document.getElementById('promote-space-input') as HTMLInputElement;

function getActiveNote(): WebNote | undefined {
  return notes.find((n) => n.rkey === activeRkey);
}

function subjectKindOf(subject: NoteSubject | undefined): 'none' | 'did' | 'record' | 'space' {
  if (!subject) return 'none';
  if (subject.$type === NOTE_SUBJECT_TYPE.did) return 'did';
  if (subject.$type === NOTE_SUBJECT_TYPE.record) return 'record';
  return 'space';
}

function subjectLabel(subject: NoteSubject | undefined): string {
  if (!subject) return '';
  if (subject.$type === NOTE_SUBJECT_TYPE.did) return `DID: ${subject.did}`;
  if (subject.$type === NOTE_SUBJECT_TYPE.record) return `Record: ${subject.uri}`;
  return `Space: ${subject.spaceRef}`;
}

function buildSubjectFromInputs(): NoteSubject | null | undefined {
  const kind = subjectKindSelect.value;
  const val = subjectValueInput.value.trim();
  if (kind === 'none') return null;
  if (!val) return undefined;
  try {
    if (kind === 'did') return didSubject(val);
    if (kind === 'record') return recordSubject(val, 'bafyreipending');
    return spaceSubject(val);
  } catch {
    return undefined;
  }
}

function filteredNotes(): WebNote[] {
  const q = searchQuery.trim().toLowerCase();
  return notes.filter((note) => {
    if (tierFilter !== 'all' && note.tier !== tierFilter) return false;
    const kind = subjectKindOf(note.record.subject);
    if (subjectFilter === 'standalone' && kind !== 'none') return false;
    if (subjectFilter !== 'all' && subjectFilter !== 'standalone' && kind !== subjectFilter) return false;
    if (!q) return true;
    const haystack = [
      note.record.title ?? '',
      note.record.body,
      ...(note.record.tags ?? []).map((t) => `#${t}`),
      subjectKey(note.record.subject),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

function renderList(): void {
  const list = filteredNotes();
  noteListEl.replaceChildren();
  for (const note of list) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `note-item${note.rkey === activeRkey ? ' active' : ''}`;
    btn.addEventListener('click', () => {
      activeRkey = note.rkey;
      renderAll();
    });

    const title = document.createElement('div');
    title.className = 'note-item-title';
    title.textContent = note.record.title?.trim() || 'Untitled note';

    const snippet = document.createElement('div');
    snippet.className = 'note-item-snippet';
    snippet.textContent = note.record.body.replace(/\s+/g, ' ').trim() || 'Empty note';

    const meta = document.createElement('div');
    meta.className = 'note-item-meta';
    const tierSpan = document.createElement('span');
    tierSpan.textContent = note.tier === 'shared' ? 'Shared' : 'Personal';
    meta.append(tierSpan);

    if (note.record.subject) {
      const sep = document.createElement('span');
      sep.textContent = '·';
      const sub = document.createElement('span');
      sub.textContent = subjectKindOf(note.record.subject).toUpperCase();
      meta.append(sep, sub);
    }

    btn.append(title, snippet, meta);
    li.append(btn);
    noteListEl.append(li);
  }
}

async function renderPreview(source: string): Promise<void> {
  await safeSetHTML(previewEl, renderMarkdown(source));
}

function syncSubjectControls(kind: string, value = ''): void {
  if (kind === 'none') {
    subjectValueWrap.hidden = true;
    return;
  }
  subjectValueWrap.hidden = false;
  if (kind === 'did') {
    subjectValueLabel.textContent = 'DID';
    subjectValueInput.placeholder = 'did:plc:…';
  } else if (kind === 'record') {
    subjectValueLabel.textContent = 'AT URI';
    subjectValueInput.placeholder = 'at://did:plc:…/collection/rkey';
  } else {
    subjectValueLabel.textContent = 'Space ref';
    subjectValueInput.placeholder = 'at:space/did:plc:…/nsid/skey';
  }
  subjectValueInput.value = value;
}

function renderEditor(): void {
  const note = getActiveNote();
  if (!note) {
    emptyStateEl.hidden = false;
    editorViewEl.hidden = true;
    return;
  }
  emptyStateEl.hidden = true;
  editorViewEl.hidden = false;

  tierBadgeEl.textContent = note.tier === 'shared' ? 'Shared Space' : 'Personal Synced';
  tierBadgeEl.className = `badge${note.tier === 'shared' ? ' badge-shared' : ''}`;
  promoteBtn.hidden = note.tier === 'shared';

  const label = subjectLabel(note.record.subject);
  subjectChipEl.hidden = !label;
  subjectChipEl.textContent = label;

  titleInput.value = note.record.title ?? '';
  tagsInput.value = (note.record.tags ?? []).join(', ');
  bodyInput.value = note.record.body;

  const kind = subjectKindOf(note.record.subject);
  subjectKindSelect.value = kind;
  const subVal =
    note.record.subject?.$type === NOTE_SUBJECT_TYPE.did
      ? note.record.subject.did
      : note.record.subject?.$type === NOTE_SUBJECT_TYPE.record
        ? note.record.subject.uri
        : note.record.subject?.$type === NOTE_SUBJECT_TYPE.space
          ? note.record.subject.spaceRef
          : '';
  syncSubjectControls(kind, subVal);
  void renderPreview(note.record.body);
}

function renderAll(): void {
  renderList();
  renderEditor();
}

function scheduleSave(): void {
  const note = getActiveNote();
  if (!note) return;
  saveStatusEl.textContent = 'Saving…';
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    const tags = tagsInput.value
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    const subject = buildSubjectFromInputs();
    const updated = await adapter.updateNote(note, {
      title: titleInput.value.trim() || null,
      body: bodyInput.value,
      tags: tags.length > 0 ? tags : null,
      ...(subject !== undefined ? { subject } : {}),
    });
    notes = notes.map((n) => (n.rkey === updated.rkey && n.tier === updated.tier ? updated : n));
    saveStatusEl.textContent = 'Saved';
    const label = subjectLabel(updated.record.subject);
    subjectChipEl.hidden = !label;
    subjectChipEl.textContent = label;
    renderList();
  }, 200);
}

async function handleNewNote(): Promise<void> {
  const targetTier: WebTier = tierFilter === 'shared' ? 'shared' : 'personal';
  const created = await adapter.createNote(targetTier, { title: '', body: '' });
  notes = [created, ...notes];
  activeRkey = created.rkey;
  renderAll();
  titleInput.focus();
}

document.getElementById('new-note-btn')!.addEventListener('click', () => void handleNewNote());
document.getElementById('empty-new-btn')!.addEventListener('click', () => void handleNewNote());

for (const tab of document.querySelectorAll<HTMLButtonElement>('.tier-tab')) {
  tab.addEventListener('click', () => {
    tierFilter = (tab.dataset.tier as 'all' | WebTier) ?? 'all';
    for (const t of document.querySelectorAll<HTMLButtonElement>('.tier-tab')) {
      const active = t === tab;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    }
    renderList();
  });
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('.view-btn')) {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view ?? 'split';
    editorSplitEl.className = `editor-split view-${view}`;
    for (const b of document.querySelectorAll<HTMLButtonElement>('.view-btn')) {
      b.classList.toggle('active', b === btn);
    }
  });
}

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  renderList();
});

subjectFilterEl.addEventListener('change', () => {
  subjectFilter = subjectFilterEl.value as typeof subjectFilter;
  renderList();
});

titleInput.addEventListener('input', scheduleSave);
tagsInput.addEventListener('input', scheduleSave);
bodyInput.addEventListener('input', () => {
  void renderPreview(bodyInput.value);
  scheduleSave();
});

subjectKindSelect.addEventListener('change', () => {
  syncSubjectControls(subjectKindSelect.value);
  scheduleSave();
});
subjectValueInput.addEventListener('input', scheduleSave);

deleteBtn.addEventListener('click', () => {
  if (!getActiveNote()) return;
  deleteDialog.showModal();
});

deleteDialog.addEventListener('close', async () => {
  const value = deleteDialog.returnValue;
  deleteDialog.returnValue = '';
  if (value !== 'delete') return;
  const note = getActiveNote();
  if (!note) return;
  await adapter.deleteNote(note);
  notes = notes.filter((n) => !(n.rkey === note.rkey && n.tier === note.tier));
  activeRkey = filteredNotes()[0]?.rkey ?? notes[0]?.rkey ?? null;
  renderAll();
});

promoteBtn.addEventListener('click', () => {
  const note = getActiveNote();
  if (!note || note.tier !== 'personal') return;
  promoteDialog.showModal();
});

promoteDialog.addEventListener('close', async () => {
  const value = promoteDialog.returnValue;
  promoteDialog.returnValue = '';
  if (value !== 'promote') return;
  const note = getActiveNote();
  const targetSpace = promoteSpaceInput.value.trim();
  if (!note || !targetSpace) return;
  const promoted = await adapter.promoteToShared(note, targetSpace);
  notes = [promoted, ...notes];
  activeRkey = promoted.rkey;
  renderAll();
});

async function init(): Promise<void> {
  notes = await adapter.listNotes();
  activeRkey = notes[0]?.rkey ?? null;
  renderAll();
}

void init();
