import raw from '../data/players.json';
import cardAdditions from '../data/player-card-additions.json';

const allRawPlayers = [...raw as PlayerBase[], ...cardAdditions as PlayerBase[]];
import { IPL_LEGEND_NAMES, LEGEND_NAMES } from '../data/eras';
import type { Player, PlayerBase, PlayerPool } from '../types';
import { slug } from './format';
import { t20Ratings } from './ratings';
import { GOATED_IPL_RATINGS, GOATED_RATINGS } from '../data/goated';

// Explicit editorial balance decisions, independent of pool membership.
const IPL_OVR_OVERRIDES: Readonly<Record<string, number>> = {
  'Rinku Singh': 85,
  'Virender Sehwag': 94, 'Rahul Dravid': 90, 'Sourav Ganguly': 90, 'Ishan Kishan': 88, 'Dinesh Karthik': 91,
  'Faf du Plessis': 92, 'Kane Williamson': 92, 'Steve Smith': 92, 'Adam Gilchrist': 96, 'Shikhar Dhawan': 92,
  'Vaibhav Suryavanshi': 90, 'Prithvi Shaw': 84, 'Mayank Agarwal': 82, 'Ajinkya Rahane': 82, 'Devdutt Padikkal': 82,
  'Tilak Varma': 87, 'Riyan Parag': 86, 'Shivam Dube': 87, 'Washington Sundar': 89, 'Krunal Pandya': 84,
  'Bhuvneshwar Kumar': 97, 'Yuzvendra Chahal': 97, 'Kuldeep Yadav': 94, 'Harbhajan Singh': 95, 'Zaheer Khan': 94,
  'Irfan Pathan': 90, 'Deepak Chahar': 92, 'Arshdeep Singh': 94, 'Sandeep Sharma': 91, 'Varun Chakravarthy': 95,
  'Pat Cummins': 97, 'Mitchell Starc': 96, 'Josh Hazlewood': 94, 'Kagiso Rabada': 95, 'Dale Steyn': 96,
  'Robin Uthappa': 84, 'Ambati Rayudu': 82, 'Manish Pandey': 80, 'Nitish Rana': 83, 'Venkatesh Iyer': 85,
  'Vijay Shankar': 78, 'Amit Mishra': 83, 'Ashish Nehra': 91, 'Ishant Sharma': 80, 'Umesh Yadav': 84,
  'T Natarajan': 85, 'Prasidh Krishna': 84, 'Avesh Khan': 82, 'Harshal Patel': 85, 'Rahul Chahar': 83,
  'Ravi Bishnoi': 86, 'Piyush Chawla': 82, 'Quinton de Kock': 92, 'Ben Stokes': 91, 'Eoin Morgan': 86,
  'Jonny Bairstow': 86, 'Alex Hales': 84, 'Liam Livingstone': 90, 'Sam Curran': 86, 'Moeen Ali': 86,
  'Jason Roy': 83, 'Mitchell Marsh': 88, 'Marcus Stoinis': 88, 'David Miller': 86, 'Heinrich Klaasen': 91,
  'Wriddhiman Saha': 80,
  'Joe Root': 91,
  'Babar Azam': 91,
  'Brian Lara': 93,
  'Kumar Sangakkara': 92,
  'Mahela Jayawardene': 89,
  'Ricky Ponting': 92,
  'Jacques Kallis': 92,
  'Martin Guptill': 86,
  'Brendon McCullum': 90,
  'Hashim Amla': 87,
  'Aiden Markram': 85,
  'Tim David': 88,
  'Nicholas Pooran': 96,
  'Shimron Hetmyer': 84,
  'Shai Hope': 86,
  'Jason Holder': 87,
  'Rovman Powell': 84,
  'Evin Lewis': 83,
  'Imran Tahir': 95,
  'Wasim Akram': 96,
  'Waqar Younis': 93,
  'Shoaib Akhtar': 94,
  'Shahid Afridi': 90,
  'Mohammad Rizwan': 90,
  'Shaheen Afridi': 94,
  'Mohammad Amir': 88,
  'Mohammad Nabi': 85,
  'Mujeeb Ur Rahman': 89,
  'Angelo Mathews': 86,
  'Thisara Perera': 84,
  'Maheesh Theekshana': 87,
  'Wanindu Hasaranga': 91,
  'Sanath Jayasuriya': 92,
  'Jofra Archer': 91,
  'Kevin Pietersen': 89,
  'Shakib Al Hasan': 90,
  'Mustafizur Rahman': 89,
  'Tim Southee': 90,
  'Lockie Ferguson': 89,
  'Mitchell Santner': 83,
  'Devon Conway': 86,
  'Daryl Mitchell': 85,
  'Ross Taylor': 83,
  'Daniel Vettori': 84,
  'Adam Zampa': 89,
  'Shane Warne': 97,
  'Glenn McGrath': 91,
  'Andrew Symonds': 89,
  'Michael Hussey': 85,
  'Matthew Hayden': 84,
  'Shardul Thakur': 82,
  'Mayank Yadav': 87,
  'Ayush Mhatre': 86, 'Kartik Sharma': 82, 'Dewald Brevis': 85, 'Prashant Veer': 78,
  'Will Jacks': 84, 'Jamie Overton': 84, 'Rahul Tripathi': 79, 'Matthew Breetzke': 79, 'Shubham Dubey': 78, 'R Smaran': 75,
  'Naman Dhir': 89, 'AM Ghazanfar': 87, 'Ashwani Kumar': 82,
  'Jitesh Sharma': 83, 'Suyash Sharma': 85, 'Finn Allen': 89, 'Harpreet Brar': 80,
  'Shahrukh Khan': 78, 'Rahul Tewatia': 84, 'Ayush Badoni': 81, 'Abdul Samad': 80,
  'Digvesh Rathi': 82, 'Pathum Nissanka': 83, 'Vipraj Nigam': 81, 'Auqib Nabi': 82,
  'Lhuan-dre Pretorius': 81, 'Tushar Deshpande': 82, 'Nitish Kumar Reddy': 86,
  'Aniket Verma': 80, 'Harsh Dubey': 82,
  'Mukesh Kumar': 80,
  'Yash Dayal': 81,
  'Dhruv Jurel': 84,
  'Sai Sudharsan': 88,
  'Rajat Patidar': 86,
  'Karun Nair': 79,
  'Abhishek Porel': 83,
  'Nehal Wadhera': 82,
  'Angkrish Raghuvanshi': 82,
  'Ramandeep Singh': 81,
  'Shahbaz Ahmed': 80,
  'Anukul Roy': 76,
  'Kumar Kartikeya': 81,
  'Akash Deep': 82,
  'Khaleel Ahmed': 85,
  'Shivam Mavi': 82,
  'Navdeep Saini': 81,
  'Chetan Sakariya': 80,
  'Jaydev Unadkat': 82,
  'Murugan Ashwin': 80,
  'Siddarth Kaul': 81,
  'Anil Kumble': 97,
  'Javagal Srinath': 90,
  'VVS Laxman': 83,
  'Mohammad Kaif': 81,
  'Pravin Tambe': 79,
  'RP Singh': 82,
  'Munaf Patel': 83,
  'Pragyan Ojha': 82,
  'Murali Vijay': 78,
  'Ajit Agarkar': 82,
  'Murali Kartik': 80,
  'Lakshmipathy Balaji': 84,
  'Vinay Kumar': 82,
  'Ashok Dinda': 80,
  'Manoj Tiwary': 77,
  'S Badrinath': 77,
  'Dinesh Mongia': 78,
  'Joginder Sharma': 77,
  'Abhishek Nayar': 80,
  'Swapnil Asnodkar': 78,
  'Tirumalasetti Suman': 77,
  'Sarfaraz Khan': 82,
  'Kumar Kushagra': 78,
  'Vaibhav Arora': 82,
  'Sameer Rizvi': 80,
  'Rachin Ravindra': 88,
  'Ruturaj Gaikwad': 87,
  'Abhishek Sharma': 91,
  'Glenn Phillips': 88,
  'Kyle Jamieson': 83,
  'Matt Henry': 88,
  'Will O\'Rourke': 80,
  'Marco Jansen': 87,
  'Anrich Nortje': 88,
  'Lungi Ngidi': 85,
  'Keshav Maharaj': 84,
  'Tabraiz Shamsi': 87,
  'Tristan Stubbs': 87,
  'Harry Brook': 91,
  'Phil Salt': 89,
  'Mark Wood': 88,
  'Adil Rashid': 87,
  'Ben Duckett': 84,
  'Josh Inglis': 87,
  'Cameron Green': 88,
  'Nathan Ellis': 86,
  'Spencer Johnson': 84,
  'Matheesha Pathirana': 90,
  'Kusal Mendis': 85,
  'Dasun Shanaka': 82,
  'Rahmanullah Gurbaz': 86,
  'Noor Ahmad': 88,
  'Fazalhaq Farooqi': 84,
  'Azmatullah Omarzai': 82,
  'Haris Rauf': 89,
  'Naseem Shah': 86,
  'Saim Ayub': 85,
  'Taskin Ahmed': 85,
  'Litton Das': 82,
  'Alzarri Joseph': 83,
  'Akeal Hosein': 86,
  'Romario Shepherd': 82,
  'Sherfane Rutherford': 84,
  'Paul Stirling': 83,
  'Mark Adair': 81,
  'Sikandar Raza': 85,
  'Blessing Muzarabani': 80,
  'Sandeep Lamichhane': 80,
  'Dipendra Singh Airee': 77,
  'Scott Edwards': 75,
  'Bas de Leede': 77,
  'David Wiese': 80,
  'Gerhard Erasmus': 77,
};

// User-facing OVRs reflect IPL careers, not Test/ODI stature. The curated
// shortlist anchors household names; other players use sample-weighted IPL stats.
export const PLAYERS: Player[] = allRawPlayers.map((p) => {
  const rated = t20Ratings(p);
  return { ...rated, t20: IPL_OVR_OVERRIDES[p.name] ?? GOATED_IPL_RATINGS[p.name] ?? rated.t20, id: slug(p.name) };
});

// IPL variants have stable distinct IDs and retired cards remain resolvable.
export const GOATED_IPL_PLAYERS: Player[] = allRawPlayers.filter(p => Object.prototype.hasOwnProperty.call(GOATED_IPL_RATINGS, p.name)).map(p => {
  const base = t20Ratings(p);
  const rating = IPL_OVR_OVERRIDES[p.name] ?? GOATED_IPL_RATINGS[p.name];
  return { ...base, t20: rating, id: `${slug(p.name)}-ipl` };
});
// Keep retired IPL-card IDs resolvable for games saved before the pool refresh.
const retiredIplRatings: Record<string, number> = { 'Kumar Sangakkara': 87, 'Ricky Ponting': 86, 'Jacques Kallis': 91, 'Glenn McGrath': 86 };
const retiredIplCards: Player[] = allRawPlayers.filter(p => p.name in retiredIplRatings).map(p => ({ ...t20Ratings(p), t20: retiredIplRatings[p.name], id: `${slug(p.name)}-ipl` }));
const byId = new Map<string, Player>([...PLAYERS, ...GOATED_IPL_PLAYERS, ...retiredIplCards].map((p) => [p.id, p]));
export function legacyGoatedPlayers(): Player[] { return PLAYERS.filter(p => Object.prototype.hasOwnProperty.call(GOATED_RATINGS, p.name)); }
/** Players who have left the IPL. They are not in the "current stars" pool. */
const retiredIds = new Set(LEGEND_NAMES.map((name) => slug(name)));
/** The legends pool: retired greats and the greats who still play in the IPL. */
const legendIds = new Set(IPL_LEGEND_NAMES.map((name) => slug(name)));

export function playerById(id: string): Player {
  const p = byId.get(id);
  if (!p) throw new Error(`Unknown player ${id}`);
  return p;
}

export function isLegend(player: Player): boolean {
  return legendIds.has(player.id);
}

export function isRetired(player: Player): boolean {
  return retiredIds.has(player.id);
}

export function playersForPool(pool: PlayerPool): Player[] {
  if (pool === 'goated') return GOATED_IPL_PLAYERS;
  if (pool === 'legends') return PLAYERS.filter(isLegend);
  if (pool === 'current') return PLAYERS.filter((p) => !isRetired(p));
  return PLAYERS;
}

export const POOL_NAMES: Record<PlayerPool, string> = {
  mixed: 'All players',
  current: 'Current stars',
  legends: 'IPL legends',
  goated: 'GOATED IPL 60',
};
