# Workflow Rules

**Before every change or fix:**
1. Spawn a Plan subagent to investigate the requirement and produce a step-by-step implementation plan before writing any code.
2. Unless instructed otherwise, ensure local `main` is current (`git pull origin main`) and branch from it before making changes.

**For every change or fix:**
3. Update `game.test.js` for any behavior changed in `game-core.js`. If the change is confined to `game.js` (rendering/game loop, which cannot be unit tested), state that explicitly rather than skipping silently.
4. Run `npm test` and confirm all tests pass before committing.
5. Run `/code-review` on the diff; address all confirmed findings before pushing or creating a PR.
6. Increment the minor version number in both `VERSION` in `game.js` and the `version` field in `package.json` (e.g. `1.1` → `1.2`). Major version bumps (e.g. `1.2` → `2.0`) are made only when explicitly requested by the user.
