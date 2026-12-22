# Optional Arena artwork placement

The app manifest is `src/data/arena-assets.ts`. Existing stadium backgrounds, all ten team crests, and all ten home jersey renders are already in `public/images/` and are mapped there.

Optional artwork still to add (all entries are currently `null` in the manifest):

- `public/assets/abilities/spin.webp`
- `public/assets/abilities/pace.webp`
- `public/assets/abilities/batting.webp`
- `public/assets/abilities/fielding.webp`
- `public/assets/team-kits/{MI,CSK,RCB,KKR,DC,RR,SRH,PK,GT,LSG}-away.webp`
- `public/assets/team-kits/{MI,CSK,RCB,KKR,DC,RR,SRH,PK,GT,LSG}-retro.webp`
- Optional recorded Hindi fan-callout clips can be placed in `public/assets/fan-callouts/{team-code}.mp3`; the textual callouts are already in the manifest.

Until those optional files are provided, the setup screen uses each bundled home kit with CSS-based away/retro treatments. No missing file is requested by the current UI, so there are no broken asset URLs.
