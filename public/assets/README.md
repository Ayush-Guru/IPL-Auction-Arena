# Arena assets

`teams/{mi,csk,rcb,kkr,dc,rr,sh,pk,gt,lsg}.png` are 512×512 PNG exports made from the bundled franchise crest artwork in `public/images/team-logos/`. They power `TEAM_ASSETS` in `src/data/arena-assets.ts`. No separate generated images were attached in the conversation, so these are conversions of the artwork already in the repository, not downloaded thread attachments.

The app manifest is `src/data/arena-assets.ts`. Existing stadium backgrounds and all ten home jersey renders remain in `public/images/` and are mapped there.

Optional artwork still to add (all entries are currently `null` in the manifest):

- `public/assets/abilities/spin.webp`
- `public/assets/abilities/pace.webp`
- `public/assets/abilities/batting.webp`
- `public/assets/abilities/fielding.webp`
- `public/assets/team-kits/{MI,CSK,RCB,KKR,DC,RR,SRH,PK,GT,LSG}-away.webp`
- `public/assets/team-kits/{MI,CSK,RCB,KKR,DC,RR,SRH,PK,GT,LSG}-retro.webp`
- Optional recorded Hindi fan-callout clips can be placed in `public/assets/fan-callouts/{team-code}.mp3`; the textual callouts are already in the manifest.

Until those optional files are provided, the setup screen uses each bundled home kit with CSS-based away/retro treatments. No missing file is requested by the current UI, so there are no broken asset URLs.
