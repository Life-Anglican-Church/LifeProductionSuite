# Integration preview handover

The integration branch merges these remote heads. Each matched the revision supplied for review.

| Source | Revision | GitHub Actions |
| --- | --- | --- |
| main | `a05e94e1590f2e31256f7a751c6c628c5b8a5f16` | [Source checks](https://github.com/Life-Anglican-Church/LifeProductionSuite/actions/runs/47055532075), [previous Windows build](https://github.com/Life-Anglican-Church/LifeProductionSuite/actions/runs/47055532252) |
| adapter/show | `30d4a8802804cb74d1f5ed348ab2eb33a7b73941` | [Source checks](https://github.com/Life-Anglican-Church/LifeProductionSuite/actions/runs/47053358623) |
| adapter/switch | `ff733d521cdcd60c9dde632268ca793ceb4c97d3` | [Source checks](https://github.com/Life-Anglican-Church/LifeProductionSuite/actions/runs/47011185972) |
| adapter/light | `98f21b714a14c1e6abcdf25815fcb2fa0ec82221` | [Source checks](https://github.com/Life-Anglican-Church/LifeProductionSuite/actions/runs/47234886998) |

## Verification coverage

- Node tests cover layout and display placement, preset normalization, detached-window coordination, credential storage interfaces, adapter protocol validation, scoped IPC, request filters, session invalidation and cancellation. Mock HTTP and socket tests cover authentication, connection and command failures, no retries and denial of stale operations.
- Electron smoke tests mount all three modules, exercise workspace resizing and locking, verify presets and detached geometry persistence, reparent the same view repeatedly, synthesize lock/sleep transitions and force a renderer crash. Chromium connects to the loopback lighting fixture using a verified certificate and enforces login, request payload and remote-preload restrictions. Runtime assertions also cover isolated lighting startup failure, certificate changes before and during activation, rejected frame navigation and canceled redirects.
- The Windows workflow runs the same tests, inspects the packaged files and installs and launches the generated NSIS installer. Review the result for the current commit. Physical monitor and power events and physical production-equipment acceptance remain manual gates.

## Remaining release decisions

Production registration is disabled. The initial deliverable is intended for offline operator testing with simulated equipment. Upstream services, authentication and hardware ownership remain independent. Live hardening includes approved licence review for any future bundled upstream code, isolated transport deployment for the plaintext booth protocol, Windows device validation, upstream protocol checks with spare or isolated equipment and a signed release process. See [Windows simulator preview](BUILD.md) for the complete acceptance checklist.

Preview 2 pins Electron 45.6.1. The full npm audit no longer lists Electron runtime advisories. It still reports advisories in the packaging dependency tree, including node-tar. The preview workflow builds from the committed lockfile and uses fixed build inputs. Review the packaging toolchain again before approving a signed production release.
