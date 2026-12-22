# Player card artwork

Virat Kohli has an illustration cropped from the user-supplied final card. Rohit Sharma, MS Dhoni and Jasprit Bumrah have AI-generated hologram illustrations in `public/images/player-art/`, generated from the user-supplied card design reference and cropped to remove baked-in UI. They are artistic interpretations, not player photographs or verified likenesses. The game distinguishes the supplied art from AI-generated art and draws live names and ratings separately, respecting blind mode. They are used on auction and draft cards only. Other players continue to use the existing licensed photo or illustrated fallback. A user-imported cutout takes priority; profiles and match posters retain their existing portrait/credit handling. Both normal and `-ipl` IDs resolve to the same artwork.

## Complete rated cards

The ten full cards supplied by the user through Google Drive and chat are bundled in `public/images/player-cards/`: Virat Kohli, Rohit Sharma, MS Dhoni, Jasprit Bumrah, Ravindra Jadeja, Hardik Pandya, Suryakumar Yadav, Shubman Gill, KL Rahul and Rishabh Pant. Their printed numbers and base prices were checked against the game. The cards say “ABILITY” where the dynamic interface calls the estimate “Agility”; the value is the same. Gill and Rahul's designs retain the user's previously generated “LEGENDARY” label; class is artwork, not a game mechanic.

Rated open/sealed cards open the player profile; duel/draft cards select the player, with separate profile controls. A poster is used only when its printed ratings, sub-stats, role, hand, country and price still match the runtime player. Otherwise the app renders its data-driven card. Blind mode never loads the rated posters. Locally imported cutouts take priority and failed images fall back to the dynamic card. Both standard and available IPL IDs use the same artwork. These are illustrations and the printed ratings are game estimates, not official measured abilities.

## Full Drive card import

The connected `player cards` Drive folder contained 258 entries, including a duplicate Shashank Singh file. The unique card artwork is bundled as optimized WebP in `public/images/player-cards-uploaded/` and mapped by player ID in `src/data/uploaded-player-card-art.json`. All 257 unique imported images are wired to auction lot cards and the existing duel/draft/player-card poster surfaces when ratings are enabled. In blind mode, these full printed cards are not displayed; the live data-driven card remains in use so embedded ratings stay hidden. Full-card art intentionally bypasses a local cutout override so the uploaded cards remain available.

Six uploaded cards belonged to names absent from the roster—Harshit Rana, Sai Kishore, Shashank Singh, Mohit Sharma, Ashutosh Sharma and Yash Thakur—so they were added to the normal mixed/current player pools, not the curated GOATED 60. Their OVR, component ratings, roles and base prices follow the supplied card designs and remain game-design estimates; their base prices are not official auction reserve prices. No duplicate Shashank card was created. The Drive folder did not have matching cards for Sameer Rizvi, Will O'Rourke, Tabraiz Shamsi, Adil Rashid, Spencer Johnson or Blessing Muzarabani; those players continue to use the existing fallback art.

## Arena theme

`public/images/arena-hologram-background.webp` is an AI-generated decorative environment, not a player image. The app-wide palette, setup hero, auction desk, squad and season surfaces use the same midnight/cyan/violet visual language as the supplied cards. Text and controls remain live UI. The background is bundled and precached for offline play; it contains no ratings, so it is also safe in blind mode.
