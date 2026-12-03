# Adapter ownership
Each module has its own directory: light/, show/, switch/. Do not modify shell files or other modules without coordination.
Export a factory create({id,webContents}) returning async mount(view), resume(), suspend(reason), dispose(). All operations must be idempotent. Mount registers sender-scoped IPC; resume restores observation only; suspend cancels or disarms control before resolving; dispose removes IPC listeners and timers, never stops external equipment services.
Register local entry and preload paths in a manifest supplied to ModuleHost. Remote navigation is denied by default; LifeLIGHT remote HTTPS hosting requires a separately reviewed navigation policy and certificate handling.
No credentials in repository, layout JSON, logs or renderer messages. Use per-module encrypted storage. No global TLS exceptions. No automatic production commands.
ModuleHost is currently an unconnected integration scaffold; shell placeholders remain active until adapters and lifecycle wiring are tested.
