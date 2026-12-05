# LifeSHOW adapter integration

## Ownership and provenance
Branch: adapter/show. Owned paths: src/modules/show and test/modules/show.
Original upstream pin: Life-Anglican-Church/LifeShow @ 12efae906de85ca038f95ef9520233062a7a6430.
Windows protocol and feature reference: 85b998bb13279b9296a7a55316989d0e8663556c (Windows 0.9.2).
Independent adapter implementation; no bundled upstream source or artwork. Obtain approval before reusing upstream branding assets or code.

## Lead integration requirements
- Add ws as a production dependency (upstream uses 8.21.0), update lockfile and verify packaging and require('ws') in Windows installed app. Do not rely on transitive dependencies.
- Register the manifest through the existing module registry only after integration review.
- Preserve sandbox, context isolation, main-frame sender checks, and module lifecycle ordering.
- Ensure hidden/minimized/suspended modules cannot dispatch commands; resume is observation-only.
- Keep encrypted pairing under app userData/modules/show; no credentials in shared settings or diagnostics.

## Operator setup
Enable ProPresenter Network API and enter its HTTP(S) origin including API port. Optional Remote and Stage App port/password pairs are separate. Stage preview requires a layout name or ID. Saving connection replaces previous credentials. No passwords returned to renderer. Enable live explicitly after connection is verified. Switch to monitor before leaving control unattended.

## Implemented
Remote current/next text and thumbnail, previous/next, authenticated clear-to-logo, stage preview, playlist browsing and start, arrangement-aware direct slide selection, macros, props, looks, stage layout selection. Main-side endpoint allowlists, fresh state validation, cue identity validation, prop state verification, cancellation, mutual exclusion and safeStorage persistence. Renderer uses bounded thumbnail requests and handles stale selection responses.

## Evidence and limits
At 0bdf22020a9e878ede582d464cf6b40049292925, GitHub Actions #162 succeeded. 28 adapter tests authored (transport, socket, controller, pairing, lifecycle, renderer); CI also runs suite tests. No live equipment or installed Windows runtime verification performed. API shape assumptions and stage preview authentication need actual PP7 validation. No claim of complete upstream visual or behavioral parity.

## Acceptance checklist (operator-supervised, non-service environment)
1. Install Windows suite; open module, pair to test PP7, verify observation and no automatic arming.
2. Check nested playlists, duplicate presentation targets, arrangement order and disabled slides. Advance from PP7 and confirm indicators follow.
3. Explicitly arm; exercise previous/next and playlist/slide triggers. Confirm physical output. Verify stale cue rejection.
4. Test macros, props, looks and stage layout selection against known test configurations.
5. Verify Remote password/controller authorization and clear-to-logo against non-live output. Treat dispatch as unconfirmed until observed.
6. Verify Stage App preview layout selection, JPEG frame updates and stop.
7. Switch modules, minimize, disconnect/reconnect and restart. Confirm suspension cancels sessions, no delayed commands, no auto-arm, credentials persist securely.
8. Verify installer packaging, shell navigation and combined operation with other adapters.

No registry changes or merge by adapter developer.
