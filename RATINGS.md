# T20 / IPL game ratings

These are **game estimates**, not official IPL ratings. The game uses no ODI or
Test ratings when pricing players, selecting lineups or simulating matches.
The existing T20-oriented baseline is adjusted using IPL career performance:

- Batting uses strike rate and runs per dismissal; bowling uses economy and
  balls per wicket. The adjustment is weighted by sample size, and is capped
  at 70%, so a few deliveries cannot dominate the estimate.
- Fielding and the baseline are editorial game estimates, not measured IPL
  statistics. A player without a confidently matched IPL record keeps their
  T20 baseline. Legends are compared over their recorded career, not current
  form; it is not a real-world ranking or a projection.
- The included compact aggregates cover IPL regular innings from 2008 through
  31 May 2026. Super overs are excluded. Ambiguous names are not guessed; some
  players who have appeared in the IPL may therefore use the baseline.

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
