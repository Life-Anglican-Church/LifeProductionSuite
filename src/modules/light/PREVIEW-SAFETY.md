# Live preview safety

Audited at LifeLight `6dac12fdcc724a7fc3fd9a718169c1824e062856`, using `src/server.mjs`, `src/engine.mjs`, `src/auth.mjs` and `web/app.js`.

| Surface | Pinned host behaviour |
| --- | --- |
| Ownership | Preview belongs to the upstream authenticated session's CSRF identity plus the page's `clientId`. The POST requires the upstream session cookie and CSRF header. |
| Acquire and renew | The page recalls the chosen scene before acquiring live preview. The server grants a 45-second lease. The page heartbeats every 15 seconds and the lease-expiry loop checks once per second. |
| Adjust and save | Preview frame and channel changes check the owner. Saving also updates the show revision. Unsaved drafts live in the web page's JavaScript state. |
| Cancel | `cancelPreview` checks the owner when there is an active preview. The engine starts a 400 ms rollback to the saved frame. Host lease expiry eventually initiates the same rollback. |
| Command ordering | The host receives the request body before adding the mutation to a single serial Promise chain. Closing a connection does not invalidate accepted work. The protocol has no cancellation fence or request generation. |

The adapter denies acquisition, heartbeat, frame and channel edits, saving, cancellation and takeover. The runtime test acquires a preview through a distinct trusted fixture session, verifies that the suite cannot take over or cancel it, crashes the suite renderer, and confirms that ownership and the active preview remain intact. The owner then cancels it through the fixture.

A cancellation through a second connection can arrive before an already dispatched preview request. A no-active-preview response can therefore succeed before the late request starts a new preview. Stopping heartbeats still leaves the 45-second timeout and rollback. Even an authenticated adapter cleanup client using the correct cookie and CSRF token cannot prevent these orderings under the pinned protocol.

## Proposal for the host and suite leads

1. Open a dedicated preview lease under upstream authorization, with a server-issued lease identifier bound to the authenticated session and adapter instance. Keep credentials in the adapter main process.
2. Include a generation and monotonic sequence in every preview mutation. Inside the shared command queue, check the owner, generation, sequence and expiry immediately before execution. Reject commands from expired or closed leases.
3. Advance the generation and mark the lease closed inside the same queue before rolling back. Make repeated cancellation safe and acknowledge whether rollback was started and completed. Preserve another operator's lease even if the suite reconnects or a request is repeated.
4. Keep drafts separately from hardware preview and require explicit confirmation and revision checking before saving a draft. Use local lifecycle changes to stop sending work immediately, then await a bounded host acknowledgement. Report uncertainty after disconnect and use a bounded server-side lease as fallback.
5. Test cancellation while the host queue is blocked, by reordered requests, after network loss and renderer crash, and while another operator owns a preview. Include physical fixture testing before enabling editing.

Global master, hold, blackout, dark output, service dimming and override release can affect what an existing preview looks like. They do not acquire, cancel or transfer its lease. The pinned host rejects a scene recall without takeover and manual fixture writes during an active preview. Use the standalone desk when another operator is editing.
