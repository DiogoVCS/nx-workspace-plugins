# Independent releases

1. Read full history since each plugin's latest reachable stable tag. Use changed product paths to route conventional features (minor), fixes and performance improvements (patch). Block breaking changes pending a reviewed migration and major version plan.
2. Use the locked Nx version executor locally in disposable CI checkouts. Build on Node 18, pack once, and test the same archives on Linux, Windows and macOS. Keep the existing Main and CodeQL gates.
3. Only a successful, current main push may publish. Use npm trusted publishing on a separate runner and create GitHub Releases at the tested SHA. Never push back to main. Use the project-version tags as the release ledger and GitHub Release bodies as independent changelogs.
4. Exercise routing and retries locally, then verify candidate CI on a pull request without publishing credentials.
