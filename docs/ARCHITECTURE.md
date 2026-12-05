# Life Production Suite
The shell owns workspace layout and module lifecycle, not production equipment. Each module retains an isolated renderer, storage partition and narrowly scoped IPC. Use Electron WebContentsView for embedded clients. No remote content may access shell IPC. Deny arbitrary navigation, popups and permissions. Never bypass TLS validation globally.
## Module contract
Each adapter implements mount(view), setVisible(visible), suspend(reason), resume(), dispose(). Lifecycle calls must be idempotent. Resume never arms or issues equipment commands. Suspend must disarm LifeSWITCH and cancel pending LifeSHOW logo commands. Dispose must not stop independent booth or lighting hosts. Verify sender and main frame on all privileged IPC.
## Upstream baseline
- LifeLight 6dac12fdcc724a7fc3fd9a718169c1824e062856: reuse web client and connection adapter; preserve host discovery, authentication and TLS.
- LifeShow 12efae906de85ca038f95ef9520233062a7a6430: Android WebView assets and LifeShowNative bridge; port validated HTTP and authenticated logo WebSocket. Locate any newer Windows implementation before porting.
- LifeSwitch bfbec9380164391feafc9e0c5887ec2cb4111e24: reuse remote renderer and extract main process controller, preserving polling, arming, session revision and encrypted credentials.
## Release gates
Test offline, simulator, disconnect, hidden panels, minimize, lock, suspend, renderer crash, restart, DPI and multi-monitor. Never automatically arm. Pin upstream revisions and audit licences before bundling. Standalone apps remain fallback. No live deployment until operator acceptance.

## Consolidated preview
The packaged registry supplies the adapter entry points with simulator transports. It has no route to LAN equipment. LifeLIGHT uses a dedicated in-memory browser partition and a loopback HTTPS fixture to exercise Chromium's network stack. Adapter production transport and protected storage implementations remain available for standalone test coverage and later registration review.

The shell owns dock and detach transfers. Each application keeps one WebContentsView and one adapter across a transfer. The host inhibits controls immediately, waits for suspension, reparents the native view and resumes observation. Main-window visibility only affects docked apps. Workstation lock, sleep, shell renderer failure and shutdown inhibit all apps. Per-module rendering and lifecycle tasks run independently so a pending booth release cannot delay another module's safety inhibition.
