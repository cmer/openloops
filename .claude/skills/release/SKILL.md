---
name: release
description: Cut an OpenLoops release — version, CHANGELOG, tag, GitHub release.
disable-model-invocation: true
---

# Release OpenLoops

A release is a git tag `vX.Y.Z` on `main`, a matching `CHANGELOG.md` entry and `package.json` version, and a GitHub release with the same notes. Nothing is published to a registry. Operators upgrade by pulling `main` and rebuilding the image.

Do the steps in order. Each ends on a completion criterion; meet it before you move on. Stop and tell the user on any red check, rather than working around it.

## 1. Start from a clean, current main

```bash
git fetch --tags origin
git switch main && git pull --ff-only
git status --short          # must be empty
npm ci && npm run typecheck && npm test && npm run build
```

If the worktree is on another branch with work in it, make a fresh branch from `origin/main` instead of switching.

**Done when:** the tree is clean, `HEAD` equals `origin/main`, and typecheck, tests, and build are all green.

## 2. Inventory every change since the last release

```bash
last=$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null)   # empty on the first release
git log --first-parent --format='%h %s' ${last:+$last..}origin/main
```

For each merged PR in that range, read it (`gh pr view <n> --json title,body,files`), not just its title. Note what changed for the **person using the board**, for the **assistant** calling the API, and for the **operator** running the server. Commits pushed straight to `main` count too.

**Done when:** every PR and direct commit in the range is either in your notes or deliberately set aside as invisible (a refactor, test-only, or typo fix), and you can say which.

## 3. Pick the version

Use the version the user named, if any. Otherwise apply semver from the inventory:

- **Major**: an existing assistant or install breaks without action. A removed or renamed API field, route, or webhook `type`; a newly required field; a renamed env var; a schema change that is not applied automatically on start; a guide rule that makes old cards invalid.
- **Minor**: new capability that old assistants can ignore. New endpoints, optional fields, webhook types, UI features, new guide rules (`server/guide.ts`).
- **Patch**: fixes and docs only.

**Done when:** you have `X.Y.Z`, higher than the last tag, and one sentence justifying the bump. Show the user that sentence before tagging if the bump is major.

## 4. Write the CHANGELOG entry

Add a section at the top of `CHANGELOG.md`, under the intro, in [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) form:

```markdown
## [X.Y.Z] - YYYY-MM-DD

### Upgrade notes
### Added
### Changed
### Fixed
### Removed
```

- Keep only the headings that have entries. Date is today, UTC.
- One bullet per change a reader would notice, written for that reader in plain words, ending with the PR: `(#12)`. Group related PRs into one bullet.
- **Upgrade notes** comes first and lists every action an operator or assistant must take: env vars to set, a prompt or note to paste into the assistant, a migration that runs on start, a backup to take first. Write "None." when there are none, so readers know it was checked.
- Add the compare link at the bottom: `[X.Y.Z]: https://github.com/cmer/openloops/compare/vPREV...vX.Y.Z` (first release: `.../releases/tag/vX.Y.Z`).

**Done when:** every item in the step 2 notes maps to a bullet, every operator or assistant action is in Upgrade notes, and the entry reads correctly to someone who never saw the PRs.

## 5. Bump the version

```bash
npm version X.Y.Z --no-git-tag-version   # updates package.json and package-lock.json
```

**Done when:** `package.json` and both `version` fields at the top of `package-lock.json` say `X.Y.Z`, and typecheck, tests, and build are still green.

## 6. Open the release PR

```bash
git switch -c release/vX.Y.Z
git add CHANGELOG.md package.json package-lock.json
git commit -m "Release vX.Y.Z"
git push -u origin release/vX.Y.Z
```

Open the PR titled `Release vX.Y.Z` with the CHANGELOG entry as the body, and link it. Merge it with a squash merge once it is green; a request to release authorizes merging the release PR, and nothing else.

**Done when:** the PR is merged and `git pull --ff-only` on `main` brings in the `Release vX.Y.Z` commit.

## 7. Tag and publish

```bash
git switch main && git pull --ff-only
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z
```

Write the entry's body (without its `## [X.Y.Z]` heading and compare link) to a scratch file, then:

```bash
gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <scratch file> --verify-tag
```

**Done when:** `git ls-remote --tags origin vX.Y.Z` points at the release commit and `gh release view vX.Y.Z` shows the notes.

## 8. Deploy and report

Deploy only when the user asks; the procedure is the operator's, not this repo's. A release whose code changes are already deployed needs no deploy.

Report to the user: the version and why, the release URL, the PR, and the Upgrade notes verbatim, since those are the actions they must take.

**Done when:** the user has the release URL and the Upgrade notes.
