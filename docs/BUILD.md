# Windows preview builds
The Windows preview workflow installs dependencies, runs unit tests and packages an x64 NSIS installer. Download the artifact from a successful Actions run. This is an unsigned development preview, not an approved production release. Do not bypass organisation security policies. No live modules are registered yet.

Local build: Node 22, npm install, npm test, npm run dist:win.

Before release: generate and review package-lock.json, use npm ci, review dependency security, add branding icon, signing, runtime smoke tests, update channel and live operator acceptance.
