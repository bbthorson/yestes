# Yestes

Simple, linear **Markdown notes** built on **AT Protocol Spaces** — designed both as a standalone native/web notes app and as a composable annotation layer for other Phonic Factory apps (**Kinship**, **Vox Pop**, **Bardcast**, and the upcoming **Dialer**).

## Thesis

Notes shouldn't require a fourth backend service or trap contact/reply annotations inside app silos. Yestes defines a single lightweight record lexicon (`org.phonicfactory.note.entry`) with an optional `subject` attachment, and reuses the infrastructure that already exists:

- **Storage & sync:** On-device encrypted vault + PDS Spaces + **[Bouncer](https://github.com/bbthorson/bouncer)** (`pair` / `list` policies and content-free `watchSpaces` / `listChanges` sync).
- **Voice memos & transcripts:** **[Antiphony](https://github.com/bbthorson/antiphony)** (`dev.antiphony.audio.post` StrongRef embeds).
- **Zero new backend service:** Pure lexicon + TypeScript/Zod package + thin clients.

## 3-Tier Storage Model

Every note shares the same minimal linear Markdown shape across three explicit storage tiers:

| Tier | Where it lives | Encryption | Surfaces |
| --- | --- | --- | --- |
| **1. Private Vault** | On-device encrypted store (SQLCipher / encrypted Markdown files; optional ciphertext-only vault Space backup) | End-to-end encrypted (Obsidian model) | Native app **only** (never exposed plaintext on the web) |
| **2. Personal Synced** | `com.atproto.personalspace` on the user's PDS | Plaintext inside owner-only Space | Web + Native (standard ATProto OAuth) |
| **3. Shared** | `com.atproto.managedspace` governed by **Bouncer** | Plaintext inside policy-gated Space | Web + Native (`pair` or `list` policies) |

Promoting a note across tiers (Private Vault → Personal Synced → Shared) is always an explicit user action — never implicit or accidental.

## Documentation

- [`specs/architecture.md`](specs/architecture.md) — 3-tier storage & sync model, relation to `bluesky-social/bulletin`, composable `subject` attachments, Antiphony voice-memo embeds, package layout, and roadmap.
- [`specs/lexicon.md`](specs/lexicon.md) — `org.phonicfactory.note.entry` field guide, `subject` union variants, bounds, OAuth scopes, and Space placement rules.
- [`lexicons/org/phonicfactory/note/entry.json`](lexicons/org/phonicfactory/note/entry.json) — Draft ATProto Lexicon 1 definition.

## Status

Initial architecture and draft lexicon specification.
