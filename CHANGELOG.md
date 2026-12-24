# Changelog

## 0.13.0

- **Photos on the map.** Each place with an open problem shows its newest photo. Tap it to open the place. Zoomed out, photos get smaller and nearby ones join into one with a total; tap that to zoom in. Further out only the numbers are left.
- Fixed: photos kept on the main photo host did not show. If one copy of a photo cannot load, the app now tries the other.

## 0.12.1

- **Photo checking is switched off for now**, because checks did not start on their own and photos stayed on "Processing photo". A photo is still needed to report a problem and to mark one as resolved. Follow it in [#7](https://github.com/myk45/nammuru/issues/7).
- Marking a problem as resolved closes it at once again, for the owner and for whoever reported it.

## 0.12.0

- **Fresh start.** All earlier accounts, places, reports, messages and photos are gone from the app. When you open this version, your device gets a new account, and what your old one posted is deleted from the public relays and photo hosts.
- Photos are now checked by a job on GitHub's machines, so no private computer has to be on.

## 0.11.2

- **A photo is now needed** to report a problem and to mark one as resolved. The before and after photos are shown side by side.
- **Photos are checked** by an open vision model that runs on GitHub's machines. A photo shows **Processing photo** until the check has run, then **Photo verified**, **Photo doesn't match** or **Photo unclear**. This usually takes some minutes, and can take longer when GitHub is busy.
- When the person who reported a problem marks it as resolved, it closes once the photo is verified or the owner confirms it. If the photo does not show a fix, the problem stays open.
- Reports from before this version stay as they are. Older app versions cannot post new reports that others see, so please update.

## 0.10.1

- The experimental fun mode from 0.10.0 is removed for now. Everything else works as in 0.9.0, including **Wrong contact?** reports.
- If you installed the experimental 0.10.0 app, install this one over it. Your account and places are kept.

## 0.9.0

- Report a wrong contact: tap **Wrong contact?** under any engineer or MLA. No account is needed. The report is encrypted, so nobody else sees the number you suggest.
- We check each report with an official source. Corrected contacts reach the website and the Android app without an update, and show the date they were checked.

## 0.8.1

- Contacts can no longer be edited inside the app, and earlier edits are ignored. Accounts are anonymous, so an edit could have sent people's calls to a stranger.

## 0.8.0

- Every place now shows that its ward has no elected corporator, just before the MLA, with a button to call the city corporation instead. The ward page says so too.

## 0.7.2

- The website is now https://myk45.github.io/nammuru/ and the project is `myk45/nammuru`. Shared links use the new address. If you saved the website to your home screen, add it again.

## 0.7.1

- Most wards now show their own ward engineer for roads, from [City Officials by Bengawalk](https://bengawalk.com/work/city-officials/). These details come from the wards before 2025, so they start as unverified.
- The engineers shown before are now correctly called division engineers. Each looks after several wards.

## 0.7.0

- Streetkeeper is now **Nammuru** (ನಮ್ಮೂರು, "our city"), with a new logo. Accounts, places and links stay the same.
- Tap a ward's name on the map to see its score and pending issues, longest wait first.
- A ward where nobody owns a place shows **NA** instead of a score.

## 0.6.1

- Ward borders are bright yellow with a dark edge, and always visible. The ward of the selected place is thicker and shaded. Ward names show when zoomed out.

## 0.6.0

**New**
- Every issue has a history: when it was reported, the ticket, each call, message or visit and what came of it, and the fix. The owner and the person who reported it can add entries. Anyone can share the history as text, print it or save it as a PDF.

**Fixed**
- In a browser, adding a photo did not offer the camera. **Take photo** now opens it on phones and computers, and **Choose photo** opens saved pictures.

## 0.5.0

**New**
- Owners can correct an unverified contact: phone, WhatsApp number and email. The change shows at once on their own place. Elsewhere it shows only after someone else confirms it. The official contact stays one tap away.
- Ward borders on the map. Tap a place's ward to see the whole ward: its score, open issues, tickets, resolved issues and the places that need attention most.

**Security**
- Newer map library, closing a known hole (CVE-2026-85061), and a security policy that stops the page running foreign code.
- A flood of reports can no longer hide an older claim and let someone take over the place.
- Only the person who reported an issue, or the owner of the place, can resolve it or add a ticket.
- Opening someone else's private link no longer destroys your own account. Earlier accounts stay on the device.
- The name derived from a person's key is always shown beside the name they chose.
- The Android app keeps your key out of phone-to-phone copies and deletes camera originals.

**Fixed**
- "Give up ownership" did nothing on roads claimed through one of their pieces.
- Resolved issues came back after the owner gave up a place and owned it again.
- Tapping a road before the area had loaded left it without contacts.
- A slow connection could post a report twice.
- Place links did nothing in a page that was already open.
- Drafts are kept while you look at another place, and new data no longer moves the keyboard focus.
- Browsers that cannot draw the map now say so instead of showing an empty page.
- Messages sent in the same second could appear in the wrong order.

## 0.4.0

- Private account links, encrypted messages to owners, ticket status, resolved issues.

## 0.3.0

- Verified and unverified contacts, installable website, saving on dead connections.

## 0.2.0

- Photos, current issues, road scores, simpler contacts.

## 0.1.0

- First version: own a road, park or lake in Bengaluru and reach its officials.
