# Versioning & Release Strategy

HASKA Agent follows **Semantic Versioning 2.0.0** (`MAJOR.MINOR.PATCH`):

- **MAJOR (`X.0.0`)**: Breaking changes to the CLI flags, local daemon HTTP API, configuration schema, or tool contract.
- **MINOR (`0.X.0`)**: Backward-compatible new capabilities, provider templates, protocol features, or UI improvements.
- **PATCH (`0.0.X`)**: Bug fixes, security patches, dependency updates, and documentation corrections.
- **Pre-release (`0.x.y-beta.1`, `0.x.y-rc.1`)**: Release candidates for testing before stable promotion.

## Release Process

1. All CI checks must be green on `main`: `typecheck`, `build`, `test` (unit, integration, E2E, security), `audit:licenses`, and `audit:secrets`.
2. Update `CHANGELOG.md` and bump workspace package versions consistently.
3. Create an annotated Git tag `vX.Y.Z` and push to `HASKA-Company/haska-agent`.
4. `.github/workflows/release.yml` automatically:
   - Re-runs full test, license, and secret audits.
   - Builds verified CLI release tarballs (Linux/macOS/Windows) and Desktop installers via Electron Builder (Windows NSIS/Portable, macOS DMG, Linux AppImage/DEB).
   - Generates `SHA256SUMS.txt` for artifact integrity verification.
   - Publishes the GitHub Release with release notes and verifiable download assets.
