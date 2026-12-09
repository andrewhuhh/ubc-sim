# Changelog fragments

Every pull request adds one file here instead of editing `CHANGELOG.md`, so two PRs never touch the same lines. Name it after the branch (`changes/<slug>.md`) and give it a type and one line:

```md
---
type: added
---
Speed limit signs at the 16 posted limits from OpenStreetMap, facing the traffic they apply to.
```

`type` is `added`, `changed` or `fixed`. `node tools/changelog.mjs --new added "<line>"` writes the file for the current branch. A PR with nothing worth a line (CI, typo) takes the `skip-changelog` label instead.

`node tools/changelog.mjs --check` (part of `node tools/verify.mjs`) fails a pull request with no fragment, a malformed fragment, or a direct edit to `CHANGELOG.md`. The promotion pull request (`staging` into `main`) carries the fragments of the pull requests in it and needs none of its own. `node tools/changelog.mjs [--date YYYY-MM-DD]` folds every fragment into `CHANGELOG.md` under a dated heading and deletes them; commit that as its own PR.
