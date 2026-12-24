<img src="web/icon.svg" width="96" alt="">

# Nammuru

**ನಮ್ಮೂರು: our city.** Formerly Streetkeeper.

Take charge of a road, park, lake or bus stop in your city, and reach the people responsible for it.

### Open it on your phone: https://myk45.github.io/nammuru/

No download and no signup. It works in the browser on Android, iPhone and computers. To keep it as an icon, use your browser's **Add to Home screen**.

Prefer an app? Download the Android APK from [Releases](https://github.com/myk45/nammuru/releases/latest) (Android 8 or newer). It can also attach photos directly to WhatsApp and email.

This is a prototype, starting with Bengaluru.

| Nobody owns it: orange | Owned: score and current issues | Contact in one tap |
|---|---|---|
| ![An unowned road painted orange, with a problem and photo being added](docs/screenshots/report.png) | ![An owned road scoring 7 out of 10, with a ticket raised for its one open issue](docs/screenshots/owned.png) | ![Call, WhatsApp, SMS and Email buttons for the ward engineer and MLA](docs/screenshots/contact.png) |

**Watch the 30 second demo on Android** (sample data):

<a href="https://myk45.github.io/nammuru/demo/"><img src="docs/screenshots/video.png" width="260" alt="Play the 30 second Nammuru demo"></a>

![The web version with an unowned road selected](docs/screenshots/desktop.png)

<img src="docs/screenshots/ward.png" width="300" alt="A ward with its border, its score out of 10, and counts of open, ticketed and resolved issues">

<sub>Sample reports, not real ones. Road photo: [Gangaasoonu](https://commons.wikimedia.org/wiki/File:Roads_deformed_T_munnekollala_Bengaluru.jpg), CC BY-SA 4.0.</sub>

## How it works

1. Tap a road, park, lake, bus stop, public toilet or market on the OpenStreetMap map.
2. See who owns it. If nobody does, it turns orange and you can own it. There is no signup.
3. Pick a problem and add a photo, which every report needs. Report it publicly, then call, WhatsApp, SMS or email the engineer or MLA. The message is written for you.
4. Once a complaint is filed with the city, tap **Ticket raised?** on the issue and add its number. Everyone then sees that status.
5. When it is fixed, the owner, or whoever reported it, taps **Mark as resolved** and adds a photo of the same spot.
6. Each photo is checked by a vision model and marked **Photo verified**, **Photo doesn't match** or **Photo unclear**. Until then it shows **Processing photo**.
7. Tap **History** on an issue to log each call, message or visit and what came of it. Share the history as a report, or save it as a PDF.
8. Tap a ward's name on the map, or under a place's name, to see its border, score, pending issues and the places that need attention.
9. Tap **Message owner** to write to the owner privately. Replies appear in **My places**.

The Android app attaches the photo itself to WhatsApp and email. SMS and the web version send a link to it.

### Score

An owned place starts at 10. Each kind of open problem takes off 1 to 3 points, however many people report it, and one more point goes if any has waited over 30 days. 8 to 10 is good, 5 to 7 is fair, below 5 is bad. The weights are in `web/js/core.js`. A 10 means nobody has reported a problem, not that someone has inspected the road.

A ward's score is the average over the places in it that people own or have reported on. A ward where nobody owns a place shows NA, never a perfect score.

"Owning" a place is a volunteer promise to look after it. It gives no legal right over it.

A road is all the connected pieces with the same name inside one ward, so each owner deals with one ward's officials.

## Where the contacts come from

| Contact | Source |
|---|---|
| Road and division engineers | [GBA Naksha](https://gba.karnataka.gov.in/unified-gis-platform/map): engineer in charge of public works. Each division covers several wards |
| Ward engineers | [City Officials by Bengawalk](https://bengawalk.com/work/city-officials/) and [Vonter](https://github.com/Vonter/city-officials), CC BY 4.0: assistant engineer for road maintenance, in 332 of 369 wards. Carried over from the wards before 2025, so names can be out of date. We tidied names and left out two numbers shared by many wards |
| MLAs | [Karnataka Legislative Assembly member list](https://kla.kar.nic.in/assembly/member/16membersaddress_eng.pdf), 1 September 2026 |
| Corporators | None. Bengaluru has had no elected corporators since September 2020, and the app says so. It offers the [control room of the ward's corporation](https://x.com/GBA_office/status/2102004396527902957) instead |
| Ward boundaries | 369 GBA wards (2025), [bharatlas](https://bharatlas.com/view/wards_bengaluru_gba), CC0 |

GBA does not publish a ward-by-ward engineer list. The app infers it from who runs public works there. Where a ward has no works on record, it shows the nearest engineer in the same assembly constituency or zone, labelled "Nearest ward engineer". If a contact is wrong, please open an issue.

Every contact starts as **Unverified**. Anyone who has tried one can tap that label and say whether it reached the right person. It becomes **Verified** when more people say yes than no. Votes are anonymous, so treat the mark as a hint, not proof.

Nobody can change a contact from inside the app, not even the owner of a place. Accounts are anonymous, so an edit could redirect a whole ward's calls to a stranger. Instead, anyone can tap **Wrong contact?** and say what is wrong. The report is encrypted to the project's own key. An hourly job opens it and files an issue in a private project, so a made-up number is never shown to anyone. The code is `tools/collect_reports.mjs`.

After checking a report with an official source, add the fix to `web/corrections.json` and push. The website and the Android app both read that file:

```json
{ "919480688140": { "name": "New Name", "phone": "+919480600000", "checked": "2026-12-23", "source": "https://..." } }
```

The key is the number listed now, without `+`. Leave out whatever has not changed.

## Shared data and privacy

There is no server. Claims and reports are small signed records on public [Nostr](https://nostr.com) relays. Photos go to free public [Blossom](https://github.com/hzrd149/blossom) hosts, two copies each; the hosts set their own limits and may remove them. Your identity is a key pair created on your device.

- Everything you claim, report or photograph is public as soon as you add it. You can delete your own reports and photos, but copies may survive elsewhere.
- Photos are shrunk on your device first, which removes their GPS position and camera details.
- There is no signup, so an incognito window, a cleared browser or a new phone cannot know you. Copy your **private link** from **My places** and open it there to continue with the same account. Anyone who has the link can act as you. Without it, a lost account cannot be recovered. Never open a private link someone else sent you as your own: they can use that account too. Your previous account stays on the device, under **My places**.
- A new device asks whether you already have an account before it starts one. This prevents accidental second accounts. It cannot stop someone who makes several on purpose.
- Messages to owners are encrypted (NIP-44), so only the two of you can read them. Others can see that two accounts wrote to each other, and when. There are no phone notifications; messages show when the app is open.
- The first claim wins. Timestamps are set by the claimant's device, so a modified client could backdate a claim. Other people's reports can be resolved only by whoever owned the place at that time. Stronger claim checks and a server of our own are needed before a wide launch.
- A small job on GitHub's machines reads new photos from the public hosts, asks an open vision model running there whether they show the problem or the fix, and publishes a signed answer. An answer usually takes some minutes, and can take hours when GitHub is busy. The model can be wrong, and it cannot tell an old, copied or generated photo from a real one. See [#6](https://github.com/myk45/nammuru/issues/6).
- The app contacts OpenFreeMap (map tiles), Nominatim (search), Overpass (taps outside Bengaluru), the relays and the photo hosts.

### Moderation

Anyone can **Hide** a report on their own device or **Flag** it. Flagged reports are listed at [moderate.html](https://myk45.github.io/nammuru/moderate.html). To hide one for everyone, including people using the Android app, add its id to `web/blocklist.json` and push. This hides it in Nammuru but does not delete it from the public hosts.

## Add your city

Outside Bengaluru the map and ownership already work, using live OpenStreetMap lookups. To add officials, create a city pack:

1. Write a builder like `tools/build_bengaluru.py` that produces `web/data/<city>/officials.json`, `wards.geojson` and the `t/` tiles.
2. Add the city to `web/data/cities.json`.

`officials.json` and some labels in `web/js/` (such as the corporation name in messages) still follow Bengaluru's structure and will need generalising with the second city.

## Development

There is no build step and nothing to install besides Python 3 and Firefox.

```sh
python3 tests/testsite.py         # a local copy with its own relays and photo host, at the address it prints
python3 tests/run.py              # every test, about a minute
python3 tests/run.py --live       # the browser tests against the published site, in a throwaway space
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the code is organised and how to release.

Rebuild the Bengaluru pack by saving three files to `cache/`: `works_list.json` and `works_geojson.json` from the GBA Naksha API (`/api/works/list`, `/api/works/geojson`) and `wards.geojson` from bharatlas. Then run `tools/fetch_osm.py`, `tools/fetch_works.py`, `tools/fetch_ward_engineers.py` and `tools/build_bengaluru.py`.

Release signing reads `~/.config/streetkeeper/keystore.properties` (`storeFile`, `password`, `alias`).

### Photo checks

[Check photos](.github/workflows/check-photos.yml) runs `tools/check_photos.mjs`, which does one round of checks. `tools/judge.mjs` holds the questions for the model, which runs in [Ollama](https://ollama.com). It uses GitHub's own machines: never attach a private computer to this public repo as a runner, because a pull request could then run code on it.

## Licences

Code is MIT. Map data is © OpenStreetMap contributors under the [ODbL](https://www.openstreetmap.org/copyright), including the road and place files in `web/data`. Ward engineers are from City Officials by Bengawalk and Vonter, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
