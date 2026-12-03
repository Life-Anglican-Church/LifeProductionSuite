# Preview safety audit

Upstream pin: 6dac12fdcc724a7fc3fd9a718169c1824e062856.
Source: src/server.mjs lines 31-32, 75-76, 88, 188-198, 222.

Preview ownership combines session CSRF and clientId. Preview and heartbeat set a 45-second lease. The expiry timer runs every second. cancelPreview checks ownership before restoring output. Requests accepted by the server are serialized; closing a client does not revoke already accepted commands.

Recommended staged integration: initially allow only explicitly audited playback commands; reject preview acquisition, heartbeat, editing, mobile control and unknown mutations at the request boundary. Host login and logout must be audited separately. Do not rely on hiding UI controls. Full editing requires a trusted cleanup path with the exact owning client identity and authenticated session, ordered after accepted preview operations. Never cancel another operator's preview or release host output.

If cleanup cannot be confirmed, report the failure and retain the connection-only fallback. Lease expiry is a fallback, not immediate cancellation. No upstream changes or production activation authorized by this audit.

Approved shared navigation commits: 54074019c52324b48013f0fe56fc80a5e8320320, 30ac0629e291797ce38d7a647a29eefc8bc1be26, 413a03b2c666adad742c0d69bef6a29a0a23b18b.
