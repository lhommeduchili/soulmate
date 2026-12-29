# security runtime update (v2.2.0)

This candidate upgrades the unsupported Electron 28 runtime to Electron 45.8.2 (Chromium 156, embedded Node 24.24). The prior Electron runtime binary declared macOS 10.15; Electron 45 requires macOS 13 Ventura or later. macOS arm64 and x64, Windows x64 and Linux x64 remain the intended release architectures. Intel Macs unable to upgrade to macOS 13 must retain their existing installation; the installer checks the downloaded bundle's minimum before quitting or replacing it. The old release is not a recommended security fallback for continued online use. Development and CI require Node 24 LTS (24.15 or newer) or Node 26. No renderer source, daemon permissions or network policy is changed in this pass.

Electron 45's [exact platform policy](https://github.com/electron/electron/blob/v45.8.2/README.md#platform-support) specifies Windows 10+ and Linux distributions jointly supported by Chromium and the distribution maintainer; no fixed Linux distribution minimum is asserted there. [Chrome system requirements](https://support.google.com/chrome/answer/95346) are a lower-bound reference, not evidence the bundled daemon supports every listed OS. The supported-by-both criterion excludes EOL distributions even if upstream Chromium still lists them. Windows and Linux end-to-end compatibility remains for the release matrix.

## credentials and limitations

The current `encryptSecret` / `decryptSecret` helper uses synchronous Electron `safeStorage` for stored Spotify OAuth access/refresh tokens and generated Soulseek passwords. Existing `enc:v1:` and legacy plaintext values remain readable under the existing rules. **The existing helper falls back to plaintext if encryption is unavailable or throws.** This is not a new behavior introduced by the runtime upgrade and is not a claim of universal encryption. Electron 45 deprecates synchronous `safeStorage`; it is scheduled for removal in Electron 46.

A separate migration should use the asynchronous API, preserve read compatibility for existing `enc:v1:` and legacy values, and avoid replacing unreadable ciphertext, regenerating accounts, or persisting new plaintext secrets. If the platform's protected storage is unavailable, report the unavailable state explicitly and preserve existing values rather than silently rewriting them. Test failure injection and Linux's `basic_text` backend; no real user credentials are used in this candidate's tests.

## dependency policy

The ordinary npm semver-compatible audit fix was applied without `--force`. Explicit version-range overrides address advisories whose upstream dependencies still pin older ranges; they must be removed when compatible stable upstream dependencies adopt the patched versions. The Electron runtime, SQLite native addon and packaging toolchain need package-level verification, not merely a clean npm audit. A registry advisory count of zero does not prove security; repeat audits regularly and update Electron before its documented maintenance end.

Official references:

- [Electron supported release schedule](https://releases.electronjs.org/schedule)
- [Electron 45 changes](https://www.electronjs.org/blog/electron-45-0)
- [Electron breaking changes](https://www.electronjs.org/docs/latest/breaking-changes)
- [Electron safeStorage reference](https://www.electronjs.org/docs/latest/api/safe-storage)

## local acceptance (2026-12-29)

- Registry audit on the exact candidate lock: production 11 (8 high, 3 moderate) → 0; complete tree 53 (5 critical, 27 high, 19 moderate, 2 low) → 0. This counts affected packages, not distinct CVEs. `npm ls --all` completed without invalid dependency declarations.
- Electron 45 required better-sqlite3 13.2 (N-API) because 12.11.1 failed compilation against its V8 headers. Tar 8 was not compatible with node-gyp 12: node-gyp 13.2 uses tar 8 and built successfully. These are deliberate compatibility upgrades, not cosmetic changes.
- 301 offline tests, including actual registered IPC handlers with mocked services; malformed metadata rejected before services, canonical path containment and symlink escape rejection, production-only update simulation rejection. Typecheck, lint, formatting and production bundle build succeeded. The installer version comparator passed seven compatibility/invalid-input cases before any replacement logic.
- Local arm64 `--dir` packaging produced an actual signed app. The builder's literal `identity: "-"` can unexpectedly match an unrelated self-signed local certificate; that attempt was canceled. An isolated local config with identity discovery disabled and `identity: null` built and ran the existing ad-hoc `afterSign` hook. Strict deep signature verification succeeded (`Signature=adhoc`, no team identity), app and daemon architecture arm64 and minimum macOS 13.0. The packaged Electron executable ran in Node-only mode, found all three built app entrypoints inside `app.asar`, and executed a synthetic in-memory SQLite query. No GUI, daemon, media or real user credentials were used.
- Release was approved for macOS 13+ on 2026-12-29. A clean CI matrix for macOS arm64/x64, Windows x64, Linux x64, archive names, checksums and signatures remains required. The existing public release and original checkout are untouched. The final candidate enforces explicit ad-hoc signing (`identity: null`, no certificate discovery in release CI, verified ad-hoc signature with no TeamIdentifier). Developer ID signing and notarization require a separately approved workflow. Notarization and live GUI behavior were not tested.

## update delivery and backward compatibility

- The final signed arm64 package was tested in Node-only mode against an isolated database created with the previous actual Electron 28.3.3 and better-sqlite3 12.6.2 (SQLite 3.51.2). The real `Searches` schema and read-only query used by the daemon database fallback worked with Electron 45.8.2; write attempts through read-only handles failed as expected. A separately opened writable fixture inserted a second record; a new process reopened and verified both records and SQLite integrity. No real profile, daemon, network search, or GUI was used.
- The real arm64 ZIP build generated the expected archive filename, embedded `app-update.yml` for the project's GitHub provider and `latest-mac.yml` whose size and SHA512 matched the archive. The release workflow currently omits updater YAML and blockmaps from asset uploads/publication. Automatic update delivery is therefore **not verified**; use manual release download/installation. Fixing updater metadata publication, architecture selection and validating the complete app update lifecycle is a separate follow-up.
- The exact final ad-hoc-only config was rebuilt locally without discovery, signed and verified by the strict hook. CI now independently requires both architecture checks, macOS 13.0, strict signature, an ad-hoc signature and no TeamIdentifier. No credentials are read by the hook.
