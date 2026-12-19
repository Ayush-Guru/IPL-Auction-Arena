# Fantasy game ratings

These numbers are editorial game estimates, not official IPL ratings. All pools now use IPL-focused fantasy OVRs: established players have curated
ratings, while others use T20 baselines blended with available IPL data.
Existing saved player IDs also use the updated IPL ratings.

GOATED IPL 60 is a separate set of exactly 60 IPL-focused player cards. Its
fantasy OVRs are curated around IPL performance and include Vaibhav
Suryavanshi. They are not official rankings or career projections. The IPL
cards have distinct internal IDs; older removed cards remain resolvable for
saved squads. Draft and GOATED IPL auctions use these IPL cards.

Batting and bowling estimates for the IPL cards use the existing baseline
adjusted by IPL career strike rate, average, economy and bowling strike rate,
weighted by sample size. Fielding values and players without a confidently
matched IPL record keep their editorial baselines. Aggregate data covers IPL
regular innings from 2008 through 31 May 2026; super overs are excluded.

## Source and regeneration

Derived from the IPL ball-by-ball dataset in
[ritesh-ojha/IPL-DATASET](https://github.com/ritesh-ojha/IPL-DATASET),
MIT License, Copyright (c) 2022 Ritesh Ojha. Source data: `csv/Ball_By_Ball_Match_Data.csv`.
The compact `src/data/ipl-career.json` is a modified, aggregated extract.
To rebuild it, download that CSV and run:

```
python3 scripts/build-ipl-ratings.py /path/to/Ball_By_Ball_Match_Data.csv
```

The source license is reproduced in `scripts/IPL-DATASET-LICENSE`.
