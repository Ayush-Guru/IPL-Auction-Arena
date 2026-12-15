"""Build compact IPL career aggregates from the source CSV; see RATINGS.md.
Usage: python3 scripts/build-ipl-ratings.py path/to/Ball_By_Ball_Match_Data.csv
"""
import collections
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
players = json.loads((ROOT / 'src/data/players.json').read_text())
rows = list(csv.DictReader(open(sys.argv[1], encoding='utf-8', newline='')))
names = {row[k] for row in rows for k in ('Batter', 'Bowler')}
# Spellings verified against the source's player names; ambiguous matches stay unmatched.
ALIASES = {
    'Rohit Sharma': 'RG Sharma', 'Dinesh Karthik': 'KD Karthik',
    'Prasidh Krishna': 'M Prasidh Krishna', 'Dwayne Bravo': 'DJ Bravo',
    'Lasith Malinga': 'SL Malinga', 'Thisara Perera': 'NLTC Perera',
    'Mahela Jayawardene': 'DPMD Jayawardene', 'Ross Taylor': 'LRPL Taylor',
    'Sai Sudharsan': 'B Sai Sudharsan', 'Vinay Kumar': 'R Vinay Kumar',
    'Rinku Singh': 'RK Singh', 'Cameron Green': 'C Green',
    'Navdeep Saini': 'Navdeep Saini',
}
def words(s):
    return re.sub(r'[^a-z ]', '', s.lower()).split()
def candidates(name):
    if name in ALIASES:
        return [ALIASES[name]] if ALIASES[name] in names else []
    exact = [n for n in names if words(n) == words(name)]
    if exact:
        return exact
    p = words(name)
    result = []
    for n in names:
        q = words(n)
        if len(p) < 2 or len(q) != 2 or p[-1] != q[-1]:
            continue
        # An abbreviated initial can match a first name; a full name cannot.
        if len(q[0]) <= 4 and q[0][0] == p[0][0] and (len(p[0]) > 4 or p[0] == q[0]):
            result.append(n)
    return result

choices = {p['name']: candidates(p['name']) for p in players}
counts = collections.Counter(v[0] for v in choices.values() if len(v) == 1)
mapping = {v[0]: k for k, v in choices.items() if len(v) == 1 and counts[v[0]] == 1}
stats = collections.defaultdict(lambda: {'batBalls': 0, 'runs': 0, 'outs': 0, 'bowlBalls': 0, 'conceded': 0, 'wickets': 0})
bowler_wickets = {'bowled', 'caught', 'caught and bowled', 'lbw', 'stumped', 'hit wicket'}
for r in rows:
    if r['Innings'] not in ('1', '2'):  # no super overs
        continue
    extra = set(r['ExtraType'].strip().lower().split(','))
    bat, bowler = r['Batter'], r['Bowler']
    if bat in mapping:
        b = stats[mapping[bat]]
        b['runs'] += int(r['BatsmanRun'])
        if 'wides' not in extra: b['batBalls'] += 1
    if r['PlayerOut'] in mapping and r['Kind'].strip().lower() != 'retired hurt':
        stats[mapping[r['PlayerOut']]]['outs'] += 1
    if bowler in mapping:
        b = stats[mapping[bowler]]
        if not extra.intersection({'wides', 'noballs'}): b['bowlBalls'] += 1
        b['conceded'] += int(r['BatsmanRun']) + (1 if 'noballs' in extra and extra.intersection({'byes', 'legbyes'}) else int(r['ExtrasRun']) if extra.intersection({'wides', 'noballs'}) else 0)
        if r['Kind'].strip().lower() in bowler_wickets: b['wickets'] += 1
out = {name: stats[name] for name in sorted(stats)}
(ROOT / 'src/data/ipl-career.json').write_text(json.dumps(out, separators=(',', ':')) + '\n')
print(f'{len(out)} of {len(players)} players matched to IPL data; {len(players) - len(out)} use the T20 baseline.')
