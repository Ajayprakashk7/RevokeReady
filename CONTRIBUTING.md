# Contributing

Useful contributions include independently reproducible cases involving distinct grant types, shared consumers, incomplete mappings, stale observations or first-use confusion. Please first check existing issues and use synthetic data only. Never upload raw credentials or provider exports.

For code changes:
1. Read the design and security boundaries.
2. Add regression tests for new behavior; do not weaken an unknown state to produce a reassuring summary.
3. Run `npm ci --ignore-scripts`, `npm run check`, and `node tests/browser.cjs` after installing the Playwright Chromium development browser.
4. Document new provider guidance with current first-party references. Avoid arbitrary URLs and automated account mutation. New provider integrations that would handle tokens are deliberately outside scope.
5. Keep changes small, describe the observed issue and how the test fails before the change, and avoid claiming verified user adoption from example runs.
