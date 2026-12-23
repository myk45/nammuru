# Contributing

## How the code is organised

The website is plain JavaScript modules in `web/js/`. The Android app in `android/` shows the same files in a WebView. Each module imports only from the groups above it, so there are no cycles.

| Group | Modules |
|---|---|
| Settings and rules | `config.js`; `core.js`: record checks, ownership, scores, votes; `report.js`: an issue's history as text. No page, network or storage |
| This device | `storage.js`, `account.js`: the key pair and private link |
| Shared records | `store.js`: everything we know; `relay.js`: one connection; `net.js`: what to follow, and one function per thing a person can publish |
| Page helpers | `dom.js`, `icons.js`, `sheet.js`: the panel that shows one screen |
| Subjects | `places.js`, `photos.js`, `camera.js`, `messages.js`, `contacts.js`, `gate.js`: who is acting; `map.js` |
| Screens | `view-place.js`, `view-issue.js`, `view-ward.js`, `view-chat.js`, `view-mine.js` |
| Start | `app.js`: wires it together and passes screens the links to each other |

## Rules worth knowing

- **Everything from a relay is hostile.** It enters through `parse` in `core.js`. Put text on the page with `el()`, never as HTML.
- **Phones in use depend on these names.** Do not rename storage keys (`storage.js`), record types and slots (`core.js`, `net.js`), the `streetkeeper` namespace, the Android application id, or its `streetkeeper.invalid` address. People would lose their accounts and places.
- **Older versions stay in use.** Add new record types or optional fields; do not change the meaning of existing ones.
- **A new module** goes in the list in `web/sw.js`. **A new outside service** goes in the policy in `web/index.html`. `tests/shell.py` checks both.
- **Test in a throwaway space.** Add `?ns=anything` to the address, so real claims are never touched.
- Fix a bug together with a test that fails without the fix.

## Releasing

1. Set `VERSION` in `web/js/config.js`. Android takes its version from there.
2. Describe the release in `CHANGELOG.md`, and commit.
3. Run `python3 tools/release.py --dry-run`, then without `--dry-run`. It runs the tests, builds the APK, checks that it has the same signing key as the last one, and publishes it.

It needs `JAVA_HOME` (JDK 17), `ANDROID_HOME`, `gh`, and the signing key described in the README. The website is published by GitHub Actions once the tests pass there.
