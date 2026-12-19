# vendor/

This folder will hold the MEAAT engine's browser build and the SDK.
Files are copied byte for byte from `Sageworks-AI/MindsEye-Account-Audit-Trail-MEAAT` at a named commit.
Never edit files here by hand; replace them with a fresh copy instead.
Each file's first line names the engine commit it came from.

- `meaat-engine.browser.mjs` — body sha256 `d19331a03095c41ae6d3372856b157d87355c9b68b1c48c811f7f4b05847d3cd`, copied from MindsEye-Account-Audit-Trail-MEAAT main, client/browser/dist/.
- `meaat-filing.browser.mjs` — the filing layer (MEAAT-FL, brain A), copied from Sageworks-AI/MEAAT-FL-Filing-Layer commit `d4839dc` (`filing/dist/`). Body sha256 `22f93dd5c5bb74e786769b92aa4c3df81fbcc540f4c1e413e012485458693760`, brain digest `1a4ab6ec4ae8013cfadc6e564de55e2ee576c92a402d703deebd5c3fa1b06395`. Copied byte-for-byte; never edit here.
