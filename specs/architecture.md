# Yestes — Architecture Specification

**Status:** Draft (2026-12-29)

Yestes is a **simple, linear Markdown notes** system built on **AT Protocol Spaces** with **zero new backend services**. It serves two jobs with one record primitive (`org.phonicfactory.note.entry`):

1. A standalone **native + web Notes app**.
2. A shared **annotation layer** embedded inside other Phonic Factory apps (contact notes in **Kinship** and the **Dialer**, host/team notes on voice replies in **Vox Pop**, show notes in **Bardcast**).

---

## 1. Core Invariants

1. **Simple linear text / Markdown only.** No CRDT canvas, no spatial sticky-note coordinates, no bespoke rich-text AST. Core content is plain UTF-8 Markdown (`body`), optional `title`, optional `tags`, optional `subject`, and optional `audio` StrongRef.
2. **Zero new backend service.** Yestes does not deploy a dedicated database or Worker. It ships as a **lexicon + tiny npm package** (`packages/shared`) and composes existing infrastructure:
   - **PDS Spaces** for personal and shared note persistence.
   - **[Bouncer](https://github.com/bbthorson/bouncer)** for `com.atproto.managedspace.checkAccess` policies (`pair`, `list`, `allowlist`) and content-free `watchSpaces` / `listChanges` sync pings.
   - **[Antiphony](https://github.com/bbthorson/antiphony)** for optional voice-memo embeds (`dev.antiphony.audio.post`), MP3 normalization, waveforms, and transcripts.
3. **Explicit tier promotion.** Moving a note from Private Vault → Personal Synced → Shared is always an intentional user action with a clear privacy indicator (lock / synced / shared). Nothing silently leaves a more private tier.
4. **Cross-app composability via `subject`.** Because notes carry an optional `subject` pointer, the Yestes app shows a unified notebook of everything you wrote, while Kinship, Vox Pop, Bardcast, and the Dialer each filter for notes attached to the item currently on screen.

---

## 2. Three-Tier Storage & Sync Model

### Tier 1 — Private Vault *(Native app only — Obsidian model)*
- **Where it lives:** On-device encrypted storage (SQLCipher database or encrypted Markdown files in the app sandbox). Optional ciphertext-only backup to a personal vault Space (same zero-knowledge model as Kinship's vault).
- **Threat model:** Protects against PDS host reads and web XSS/session compromise. Encryption keys stay on the user's devices.
- **Availability:** **Native mobile/desktop app only.** Private Vault notes are never decrypted or rendered in the web app.
- **Use cases:** Truly private journals, sensitive personal notes on a contact, confidential drafts.

### Tier 2 — Personal Synced *(`com.atproto.personalspace` — Web + Native)*
- **Where it lives:** Plaintext `org.phonicfactory.note.entry` records inside a `com.atproto.personalspace` under the user's DID on their PDS.
- **Threat model:** Owner-only access enforced by the PDS; plaintext at rest on the user's PDS host (no client-side key-management friction on the web).
- **Availability:** **Web and native.** Any authorized app with `repo:org.phonicfactory.note.entry` OAuth scope can read and write seamlessly.
- **Use cases:** Cross-device scratchpad, personal bookmarks/snippets, non-sensitive notes on voice replies or contacts that you want accessible from both phone and browser.

### Tier 3 — Shared *(`com.atproto.managedspace` via Bouncer — Web + Native)*
- **Where it lives:** Plaintext `org.phonicfactory.note.entry` records inside a `com.atproto.managedspace` whose `managingApp` points at **Bouncer** (`did:web:bouncer.bbthorson.workers.dev#bouncer`).
- **Access control:** Governed by Bouncer Space policies:
  - `pair` — 1:1 shared notes between two DIDs (e.g., partner/spouse or co-host).
  - `list` — multi-list expressions over Bouncer's namespaced DID lists (e.g., `kinship:support`, `voxpop:show-team`, `bardcast:cohosts`).
  - `allowlist` — explicit flat DID list for ad-hoc shared notebooks.
- **Sync:** Subscribed clients register via Bouncer's `watchSpaces` (mobile) or `registerWebhookWatch` (server) and receive strictly content-free `{ spaceRef, rev }` wake pings, then pull updated records directly from the Space.
- **Use cases:** Team show-prep notes on a Vox Pop voice reply, shared household notes, co-host episode outlines.

### Tier Promotion Rules
- **Vault → Personal Synced:** Copies the Markdown record into the user's `personalspace` with an explicit confirmation prompt noting it will be readable on the web and by their PDS host. Optionally keeps or deletes the local vault copy.
- **Personal Synced → Shared:** Moves or copies the record into the target Bouncer-managed `managedspace`, showing the exact audience (`pair` peer or `list` keys) before writing.
- **Demotion (Shared → Personal / Vault):** Because other authorized readers may have already synced a shared note, the UI states clearly that demoting creates a private copy and removes the shared copy going forward without recalling past copies.

---

## 3. Inspiration & Comparison with `bluesky-social/bulletin`

Yestes borrows the core ATProto Spaces pattern demonstrated by [`bluesky-social/bulletin`](https://github.com/bluesky-social/bulletin) (user-owned `com.atproto.managedspace` records), while making three deliberate changes to fit the Phonic Factory stack:

| Aspect | `bluesky-social/bulletin` | Yestes |
| --- | --- | --- |
| **Content shape** | 2D spatial corkboard (`my.bulletin.position` sticky notes) | Simple linear Markdown (`org.phonicfactory.note.entry`) |
| **Access policy** | Hardcoded Bluesky followers / mutuals | Neutral **Bouncer** `pair`, `list`, and `allowlist` policies (reusing `kinship:*`, `voxpop:*`, etc.) |
| **Private notes** | None (shared board only) | Explicit 3-tier model including an encrypted native-only Private Vault |
| **Composition** | Standalone demo app | Optional `subject` union (`did`, `strongRef`, `spaceRef`) + Antiphony audio embeds |

*(A spatial canvas layout like `my.bulletin.position` could always be layered later as a separate record type without changing `org.phonicfactory.note.entry`.)*

---

## 4. Composable `subject` Attachments

Every note record accepts an optional `subject` union:

| Variant | Shape | Cross-App Example |
| --- | --- | --- |
| *(omitted)* | — | Standalone note in the Yestes notebook |
| `#didSubject` | `{ did }` | Note on a person/contact — surfaced on a **Kinship** contact card or **Dialer** call screen |
| `#recordSubject` | `com.atproto.repo.strongRef` (`{ uri, cid }`) | Host/team note on a **Vox Pop** voice reply, Bluesky post, or **Bardcast** segment |
| `#spaceSubject` | `{ spaceRef }` | Shared notes pinned to a standing 1:1 **Dialer** voice Space |

Because `subject` is optional and weakly coupled (just a DID, StrongRef, or `at:space/...` URI), note records never break if the referenced app isn't installed.

---

## 5. Voice-Memo Embeds (Antiphony)

Notes can attach an optional `audio` field containing a `com.atproto.repo.strongRef` pointing at a `dev.antiphony.audio.post` record:

1. Normalize recordings to **MP3 (`audio/mpeg`)** via Antiphony before `com.atproto.repo.uploadBlob` (avoiding Bluesky mainnet PDS `video/webm` MIME sniffing).
2. Write `dev.antiphony.audio.post` into the matching Space (same Space as the note for shared/personal notes so access boundaries match).
3. Register the post with Antiphony (`registerPost`) to receive waveforms, transcripts, and signed playback URLs.
4. Reference `{ uri, cid }` in the note's `audio` field.

Private Vault voice memos stay encrypted on-device alongside their vault note (or encrypted inside the vault Space) and are never sent to Antiphony plaintext.

---

## 6. Planned Repo & Package Layout

```
yestes/
├── lexicons/
│   └── org/phonicfactory/note/
│       └── entry.json              # Draft ATProto Lexicon 1 definition
├── specs/
│   ├── architecture.md             # This document
│   └── lexicon.md                  # Field-by-field lexicon reference
├── packages/
│   └── shared/                     # (Planned) @bbthorson/yestes-shared: NSIDs, Zod schemas,
│                                   #   Space read/write helpers, subject filters
└── apps/
    ├── web/                        # (Planned) Thin web client — Tiers 2 & 3 only
    └── mobile/                     # (Planned) Expo / React Native client — Tiers 1, 2 & 3
```

---

## 7. Phased Roadmap

1. **Phase 0 — Spec & Lexicon (current):** Finalize `org.phonicfactory.note.entry` schema and 3-tier storage invariants.
2. **Phase 1 — `@bbthorson/yestes-shared`:** Publish Zod schemas, NSID constants, and PDS Space CRUD helpers (zero backend).
3. **Phase 2 — Thin Web Client:** ATProto OAuth sign-in, linear Markdown editor/list, `personalspace` notes (Tier 2), and Bouncer-managed shared notes (Tier 3).
4. **Phase 3 — Native App (Obsidian model):** Expo / React Native client adding the encrypted on-device Private Vault (Tier 1), explicit tier promotion UI, and Bouncer `watchSpaces` live sync.
5. **Phase 4 — Cross-App Annotations:** Surface `#didSubject` notes in **Kinship** / **Dialer**, `#recordSubject` notes on **Vox Pop** replies, and `#spaceSubject` notes in standing 1:1 voice Spaces.
