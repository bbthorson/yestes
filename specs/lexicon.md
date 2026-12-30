# Yestes Lexicon Reference (`org.phonicfactory.note.entry`)

**NSID root:** `org.phonicfactory.note.*` (aligned with `org.phonicfactory.bouncer.*` and `org.phonicfactory.switchboard.*`).

**Draft schema:** [`lexicons/org/phonicfactory/note/entry.json`](../lexicons/org/phonicfactory/note/entry.json)

---

## Record: `org.phonicfactory.note.entry`

- **Key type:** `tid`
- **Format:** Linear UTF-8 Markdown note with optional `subject` attachment and optional Antiphony audio StrongRef.

### Fields

| Field | Type | Required | Bounds | Notes |
| --- | --- | --- | --- | --- |
| `title` | `string` | No | `maxLength: 300`, `maxGraphemes: 150` | Optional short heading. |
| `body` | `string` | Yes | `maxLength: 100000`, `maxGraphemes: 50000` | Linear Markdown text. |
| `tags` | `string[]` | No | `maxLength: 20` items; each `maxLength: 64`, `maxGraphemes: 32` | Freeform lightweight tags (no `#` prefix required). |
| `subject` | union | No | — | Optional attachment target (`#didSubject`, `#recordSubject`, or `#spaceSubject`). Closed union (`closed: false`) so new subject kinds can be added compatibly later. |
| `audio` | `com.atproto.repo.strongRef` | No | — | Optional voice-memo embed pointing to a `dev.antiphony.audio.post` record. |
| `createdAt` | `string` (`datetime`) | Yes | — | Client-supplied ISO 8601 creation timestamp. |
| `updatedAt` | `string` (`datetime`) | No | — | Optional ISO 8601 timestamp updated on edits. |

### `subject` Union Variants

1. **`org.phonicfactory.note.entry#didSubject`**
   - `{ "$type": "org.phonicfactory.note.entry#didSubject", "did": "did:plc:..." }`
   - Attaches a note to a person/contact (e.g., Kinship contact card, Dialer caller screen).
2. **`com.atproto.repo.strongRef`**
   - `{ "$type": "com.atproto.repo.strongRef", "uri": "at://...", "cid": "bafy..." }`
   - Attaches a note to any ATProto record (e.g., a Vox Pop voice reply, Bluesky post, or Bardcast episode).
3. **`org.phonicfactory.note.entry#spaceSubject`**
   - `{ "$type": "org.phonicfactory.note.entry#spaceSubject", "spaceRef": "at:space/<did>/<nsid>/<skey>" }`
   - Attaches a note to an ATProto Space (e.g., a standing 1:1 Dialer conversation).

*(Note: In the draft JSON lexicon, `com.atproto.repo.strongRef` is referenced directly alongside `#didSubject` and `#spaceSubject` so consumers reuse the standard ATProto StrongRef definition without duplicating `{ uri, cid }`.)*

---

## Space Placement & Privacy Rules

- **Never write private or synced notes to the user's flat public repo.**
- **Tier 1 (Private Vault):** Stored encrypted on-device in the native app (optional ciphertext-only vault Space backup). Never stored as plaintext `org.phonicfactory.note.entry`.
- **Tier 2 (Personal Synced):** Stored in the user's `com.atproto.personalspace` (plaintext at rest on their PDS; owner-only access).
- **Tier 3 (Shared):** Stored in a `com.atproto.managedspace` whose `managingApp` points at Bouncer (`pair`, `list`, or `allowlist` policy).

---

## OAuth Scopes

- Read/write notes inside the user's authorized Spaces:
  - `repo:org.phonicfactory.note.entry`
- Optional when recording/attaching voice memos via Antiphony:
  - `repo:dev.antiphony.audio.post`
  - `blob:audio/*`
- Optional when managing shared note policies/watches via Bouncer:
  - `rpc:org.phonicfactory.bouncer.putSpacePolicy?aud=<bouncerDid>#bouncer`
  - `rpc:org.phonicfactory.bouncer.watchSpaces?aud=<bouncerDid>#bouncer`
  - `rpc:org.phonicfactory.bouncer.listChanges?aud=<bouncerDid>#bouncer`
