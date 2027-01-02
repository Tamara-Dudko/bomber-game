---
name: verify-refactor
description: Post-refactor verification. Runs the test suite, reads the diff, checks that no tests were weakened to make things pass, and reports PASS or FAIL with evidence.
---

Run each step in order. Do not skip a step even if a previous one already looks fine.

## Step 1 — Run the test suite

Run `npm test` and capture the full output.

If any test fails: stop here and report **FAIL**. Include the failing test names and the full error output as evidence.

## Step 2 — Read the diff

Run `git diff main` to get the full diff against the base branch. Read it completely before moving on.

## Step 3 — Check for weakened tests

Inspect every change touching `*.test.js` files. Flag any of the following as a weakening:

- An assertion made less specific: e.g. `toBe(42)` → `toBeTruthy()`, `toEqual({...})` → `toBeDefined()`
- A specific expected value replaced with `expect.any(...)` or a catch-all matcher
- An edge-case or boundary test removed with no equivalent replacement
- A test description changed so it no longer matches what the code actually asserts
- A `test.skip` or `test.todo` added to a previously active test
- Fewer `expect` calls inside a test body than before

## Step 4 — Report

Output a single clear verdict with evidence.

**PASS** ✓
- All N tests pass
- No test weakening found
- (optionally: note any test additions that strengthen coverage)

**FAIL** ✗
List each issue with file path, line number, and the relevant diff lines:
- Test failures → copy the error output
- Weakened assertion → show the before/after diff lines and explain why it is weaker
- Removed test → show the deleted test name and the case it covered
