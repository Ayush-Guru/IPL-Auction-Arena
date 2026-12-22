# Arena assets

`teams/{mi,csk,rcb,kkr,dc,rr,sh,pk,gt,lsg}-v2.png` are cache-busted 512×512 transparent, tightly framed and sharpened PNG exports of the bundled franchise crests. Background mattes and detached sparkle artifacts are removed for centered display in the neon selector. `teams/{mi,csk,rcb,kkr,dc,rr,sh,pk,gt,lsg}-jersey.png` are the single default jersey renders. The mappings live in `src/data/arena-assets.ts`.

The app manifest is `src/data/arena-assets.ts`. Existing stadium backgrounds and all ten home jersey renders remain in `public/images/` and are mapped there.

Optional artwork still to add (all entries are currently `null` in the manifest):

- `public/assets/abilities/spin.webp`
- `public/assets/abilities/pace.webp`
- `public/assets/abilities/batting.webp`
- `public/assets/abilities/fielding.webp`
- `public/assets/team-kits/{MI,CSK,RCB,KKR,DC,RR,SRH,PK,GT,LSG}-away.webp`
- `public/assets/team-kits/{MI,CSK,RCB,KKR,DC,RR,SRH,PK,GT,LSG}-retro.webp`
- Optional recorded Hindi fan-callout clips can be placed in `public/assets/fan-callouts/{team-code}.mp3`; the textual callouts are already in the manifest.

The team-selection screen currently shows one bundled home kit only; home/away/retro switching is intentionally omitted. Optional away/retro files are not used by the current UI.
