# Yestes Mobile (`apps/mobile`)

Planned **Expo / React Native** client implementing all three Yestes storage tiers:

- **Tier 1 — Private Vault (native app only, Obsidian model):** on-device encrypted storage (SQLCipher or encrypted Markdown files in the app sandbox, with optional ciphertext-only vault Space backup). Never decrypted or exposed in `apps/web`.
- **Tier 2 — Personal Synced:** plaintext `org.phonicfactory.note.entry` records in the user's `com.atproto.personalspace` via `@bbthorson/yestes-shared`.
- **Tier 3 — Shared:** plaintext records in Bouncer-managed `com.atproto.managedspace` Spaces (`pair`, `list`, `allowlist`), with content-free live sync via Bouncer's `watchSpaces` / `listChanges`.

## Planned Features
- Unified linear Markdown editor & notebook with clear tier badges (lock / synced / shared).
- Explicit tier promotion flow (Private Vault → Personal Synced → Shared) with audience confirmation.
- On-device voice memos (kept encrypted inside the Private Vault; Antiphony MP3 rendition + StrongRef embed only for Personal Synced / Shared notes).
- Contact and record annotation deep links from **Kinship**, **Vox Pop**, **Bardcast**, and the **Dialer**.
