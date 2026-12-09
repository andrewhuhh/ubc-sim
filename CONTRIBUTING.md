# Contributing

UBC Simulator is an unofficial fan project, not affiliated with the University of British Columbia. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before adding a feature; [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers running the game, the checks and the branches.

## Campus fixes: from a note to a change

A campus fix is a place in the game that differs from today's campus.

1. **Report it.** Open a [Campus fix issue](https://github.com/andrewhuhh/ubc-sim/issues/new?template=campus-fix.yml): the place, what differs, a map pin and, if you have one, a recent photo you took. In the game, Feedback (F8) has a Campus fix kind that attaches where you stand; those reports are filed here as issues too. Every open place carries the [`campus-fix`](https://github.com/andrewhuhh/ubc-sim/labels/campus-fix) label, one issue per place.
2. **It gets sorted.** A wrong footprint, road, path or bus stop is map data: the fix goes into [OpenStreetMap](https://www.openstreetmap.org), and the game picks it up when the campus data is rebuilt (`data/campus.json` is generated, never edited by hand). A wrong look or a missing landmark is a model or material change in this repository.
3. **Claim it.** Comment on the issue before you start, so two people do not build the same place.
4. **Open a small pull request.** One place per PR, based on `staging`, with `node tools/verify.mjs` passing, a changelog fragment (`node tools/changelog.mjs --new fixed "<line>"`) and an isolated capture (`node tools/capture.mjs`, docs/DEVELOPMENT.md Testing) next to the reference photo. Link the issue.

## Rules for every pull request

- **Small, and based on `staging`.** Large pull requests are split before review. Only hotfixes target `main`.
- **Outside pull requests are reviewed as untrusted code.** CI on a fork runs without secrets, nobody runs a fork's code with production keys, and a maintainer reads the whole diff before it runs anywhere that matters.
- **No UBC marks.** No logos, crests, wordmarks or other trademarks of the university, in code, models, textures or text.
- **Photos are reference only.** They show what a place looks like and never become textures or other game assets. Share only photos you took or may share, with no identifiable people, and nothing from UBC's site, Street View or news outlets.
