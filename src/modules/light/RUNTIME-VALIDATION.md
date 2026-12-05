# Windows Electron acceptance gates

Run on adapter/light with approved shared navigation policy integrated. Use a disposable mock HTTPS lighting host, never production DMX equipment.

1. Run npm test and source checks; record revision and actual results.
2. Launch suite with test-only light registration. Verify local entry, discovery, certificate prompt, decline and explicit trust.
3. Serve upstream-compatible hello, login, state, events and command routes. Record command requests without credentials. Confirm observation denies all commands; armed playback permits play with takeover false, hold and bounded master only.
4. Rotate mock certificate on same hostname and port. Confirm old pin fails even if OS trusts replacement; repeat with existing pooled connection and persisted cookies. Confirm explicit new trust clears previous browser storage before login.
5. Verify remote preload cannot access local IPC, external navigation, popups, downloads and cross-origin resources are denied.
6. Suspend during trust prompt, activation, pending requests and SSE. Confirm no new commands after synchronous revocation; resume never rearms. Already accepted server commands cannot be recalled.
7. Crash renderer, dispose and remount. Verify deny-by-default network hooks, no leaked listeners, independent host stays running.
8. Check real upstream UI scene selection, master and hold against simulated host; document blocked controls and errors.
9. Keep preview disabled until authenticated cancellation and ordering against server serial queue are demonstrated. Do not register production module or merge without lead review.

Record OS, Electron version, exact commit, commands, test logs and failures. Mock source tests are not evidence of Chromium network behavior. No live equipment tests without explicit operator approval.
