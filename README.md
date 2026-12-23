# Streetkeeper

Take charge of a road, park, lake or bus stop in your city, and reach the people responsible for it.

- **Web:** https://myk45.github.io/streetkeeper/
- **Android:** download the APK from [Releases](https://github.com/myk45/streetkeeper/releases/latest) (Android 8 or newer)

This is a prototype, starting with Bengaluru.

## How it works

1. Tap a road, park, lake, bus stop, public toilet or market on the OpenStreetMap map.
2. See who owns it. If nobody does, own it. There is no signup.
3. Pick a problem and send it to the engineer, MLA or corporation by phone, WhatsApp, SMS or email. The message is written for you.
4. Post public updates so neighbours can follow along.

"Owning" a place is a volunteer promise to look after it. It gives no legal right over it.

A road is all the connected pieces with the same name inside one ward, so each owner deals with one ward's officials.

## Where the contacts come from

| Contact | Source |
|---|---|
| Engineers | [GBA Naksha](https://gba.karnataka.gov.in/unified-gis-platform/map): engineer in charge of public works in the ward |
| MLAs | [Karnataka Legislative Assembly member list](https://kla.kar.nic.in/assembly/member/16membersaddress_eng.pdf), 1 September 2026 |
| Corporation control rooms, 1533 | [Greater Bengaluru Authority post](https://x.com/GBA_office/status/2102004396527902957) |
| Corporators | None. The five corporations have not had an election yet |
| Ward boundaries | 369 GBA wards (2025), [bharatlas](https://bharatlas.com/view/wards_bengaluru_gba), CC0 |

GBA does not publish a ward-by-ward engineer list. The app infers it from who runs public works there. Where a ward has no works on record, it shows the nearest engineer in the same assembly constituency or zone, and says so. If a contact is wrong, please open an issue.

## Shared data and privacy

There is no server. Claims and updates are small signed records on public [Nostr](https://nostr.com) relays. Your identity is a key pair created on your device.

- Everything you claim or post is public, and relays may keep it after you delete it.
- Clearing browser data or uninstalling the app loses your identity unless you copied your key from **My places**.
- The first claim wins. Timestamps are set by the claimant's device, so a modified client could backdate a claim. Moderation and stronger claim checks are needed before a wide launch.
- The app contacts OpenFreeMap (map tiles), Nominatim (search), Overpass (taps outside Bengaluru) and the relays.

## Add your city

Outside Bengaluru the map and ownership already work, using live OpenStreetMap lookups. To add officials, create a city pack:

1. Write a builder like `tools/build_bengaluru.py` that produces `web/data/<city>/officials.json`, `wards.geojson` and the `t/` tiles.
2. Add the city to `web/data/cities.json`.

`officials.json` and some labels in `web/app.js` (helpline, corporation, corporator) still follow Bengaluru's structure and will need generalising with the second city.

## Development

```sh
python3 -m http.server 8377                   # then open http://localhost:8377/web/
python3 tests/run_core.py                     # logic tests, needs Firefox
python3 tests/e2e.py                          # two browsers sharing a claim
cd android && ./gradlew assembleRelease       # needs JDK 17 and the Android SDK
```

Rebuild the Bengaluru pack by saving three files to `cache/`: `works_list.json` and `works_geojson.json` from the GBA Naksha API (`/api/works/list`, `/api/works/geojson`) and `wards.geojson` from bharatlas. Then run `tools/fetch_osm.py`, `tools/fetch_works.py` and `tools/build_bengaluru.py`.

Release signing reads `~/.config/streetkeeper/keystore.properties` (`storeFile`, `password`, `alias`).

## Licences

Code is MIT. Map data is © OpenStreetMap contributors under the [ODbL](https://www.openstreetmap.org/copyright), including the road and place files in `web/data`.
