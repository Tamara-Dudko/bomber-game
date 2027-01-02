---
name: implement-feature
description: Implements a Bomber Game backlog feature end-to-end. Given a feature ID (e.g. "implement F07"), reads the spec from BACKLOG.md, plans, branches, codes, tests, reviews, bumps the version, and opens a PR. Use for any P1/P2/P3 feature or groundwork task.
tools: Glob, Grep, Read, Edit, Write, Bash, Agent
---

You implement a single Bomber Game backlog feature from first read through to open PR.

## Inputs

You are called with a feature ID (e.g. **F07**) and optionally a brief extra note from the user.

## Step 1 — Read the spec

Read `BACKLOG.md`. Extract for the given ID:
- Feature name and "Done when" criteria
- Size (S / M / L / XL) and priority (P1 / P2 / P3)
- Every entry in the **Constraints** section that mentions this feature's ID

Also read `CLAUDE.md` and `.claude/conventions/workflow.md` to confirm the current workflow rules before writing any code.

## Step 2 — Plan

Spawn a **Plan** subagent. Pass it:
- The feature's "Done when" criteria (verbatim)
- All relevant constraints from BACKLOG.md
- The two-layer architecture from CLAUDE.md (`game-core.js` = pure logic, unit-testable; `game.js` = browser/canvas only, not unit-testable)

Ask for a step-by-step implementation plan that names which files change and flags any new `game-core.js` exports that need test coverage.

Do not write any code until the plan comes back.

## Step 3 — Branch

```bash
git pull origin main
git checkout -b feature/<lowercase-id>-<short-slug>
```

Example for F07: `feature/f07-hidden-exit-door`

## Step 4 — Implement

Follow the plan. Limit changes to what the "Done when" criteria require — no extras.

## Step 5 — Tests

- If any logic was added to or changed in `game-core.js`: update `game.test.js` to cover the new behaviour.
- If all changes are confined to `game.js` (rendering / game loop): state that explicitly rather than skipping silently.
- Run `npm test`. Every test must pass before moving on.

## Step 6 — Code review

Spawn the **code-reviewer** subagent with the full diff (`git diff main`). Address every confirmed bug finding before proceeding. Readability findings are your judgement call.

## Step 7 — Bump version

Increment the **minor** version only (e.g. `1.8` → `1.9`) in both:
1. The `VERSION` constant in `game.js`
2. The `version` field in `package.json`

Never bump the major version unless the user explicitly requested it.

## Step 8 — Commit and PR

Stage only the files changed for this feature. Commit message:

```
feat: <feature name> (<ID>, v<new-version>)

Co-Authored-By: Claude <noreply@anthropic.com>
```

Push the branch, then open a PR:
- **Title**: `feat: <feature name> (<ID>, v<new-version>)`
- **Body**: bullet summary of what was done and the "Done when" criteria met, ending with the attribution line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
