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


## Preview 3 standalone interface audit

| Standalone | Reviewed revision | Integration decision |
| --- | --- | --- |
| LifeSHOW | `85b998bb13279b9296a7a55316989d0e8663556c` | Reviewed the Windows renderer and network layer. The suite uses the current and next cue deck, bottom transport and navigation, and an authenticated stage preview. Its connection fields follow the Windows remote. |
| LifeSWITCH | `bfbec9380164391feafc9e0c5887ec2cb4111e24` | Reviewed the Windows remote and booth. The suite uses preview/program buses, adjacent CUT/AUTO, a Lower Thirds toggle and input grid. It accepts the standalone protected pairing and the booth’s QR format. |
| LifeLIGHT | `6dac12fdcc724a7fc3fd9a718169c1824e062856` | Reviewed the desktop connection flow, LAN discovery and host web renderer. The verified host serves its own view in Live monitor mode, including the sign-in form, scene console and upstream operator permissions. |

The suite uses original styling for LifeSHOW and LifeSWITCH. The audited checkouts contained no licence granting redistribution of those frontend assets. The LifeLIGHT host provides its assets at runtime. The simulator copy uses its own styling. No changes were made to the standalone applications.

Live monitor mode admits ProPresenter observation, authenticated LifeSWITCH status and pinned LifeLIGHT observation and sign-in. Client-side arm and command requests cannot unlock live operation. Control socket dispatch and booth mutations are fenced at the transport boundary. The LifeLIGHT browser request filter blocks production commands even when the host’s interface shows a control.
