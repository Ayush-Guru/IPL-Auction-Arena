/**
 * Hand-set features for well-known players, so the cartoon portrait reads as
 * that person: hair, beard, skin tone, cap or turban and the smile.
 *
 * Faces are still drawings, not photos. Every other player gets a stable face
 * from their name, so the same player looks the same on every screen.
 */
export interface PlayerLook {
  /** 0 light to 6 deep. */
  skin: number;
  /** Hair style 0-5. */
  hair: number;
  /** Hair colour 0-5. */
  hairColor: number;
  /** 0 clean, 1 stubble, 2 full beard, 3 goatee, 4 moustache + chin. */
  beard: number;
  /** 0 cap, 1 helmet, 2 headband, 3 bare head. */
  gear: number;
  /** 0 small smile, 1 open smile, 2 calm mouth. */
  smile: number;
  long?: boolean;
  bald?: boolean;
  moustache?: boolean;
  turban?: boolean;
  /** 0 oval, 1 long, 2 square jaw. */
  face?: 0 | 1 | 2;
}

type Look = Partial<PlayerLook>;

const LOOKS: Record<string, Look> = {
  // India
  'rohit-sharma': { skin: 2, hair: 0, beard: 2, gear: 0, smile: 1, face: 2 },
  'virat-kohli': { skin: 1, hair: 0, beard: 1, gear: 0, smile: 0, moustache: true, face: 1 },
  'shubman-gill': { skin: 1, hair: 0, beard: 0, gear: 0, smile: 0 },
  'yashasvi-jaiswal': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 1 },
  'kl-rahul': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 2 },
  'rishabh-pant': { skin: 2, hair: 0, beard: 1, gear: 1, smile: 1 },
  'ms-dhoni': { skin: 2, hair: 5, beard: 3, gear: 3, smile: 0, long: true },
  'suresh-raina': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 1 },
  'shreyas-iyer': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0 },
  'ajinkya-rahane': { skin: 2, hair: 0, beard: 0, gear: 1, smile: 2 },
  'suryakumar-yadav': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 1 },
  'ishan-kishan': { skin: 3, hair: 1, beard: 0, gear: 1, smile: 1 },
  'sanju-samson': { skin: 3, hair: 1, beard: 2, gear: 1, smile: 0, long: true },
  'ruturaj-gaikwad': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 0 },
  'abhishek-sharma': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 1 },
  'yuvraj-singh': { skin: 1, hair: 0, beard: 0, gear: 0, smile: 1, face: 2 },
  'virender-sehwag': { skin: 2, hair: 3, beard: 1, gear: 0, smile: 1, bald: true },
  'gautam-gambhir': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 2 },
  'sachin-tendulkar': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0 },
  'rahul-dravid': { skin: 2, hair: 0, beard: 0, gear: 1, smile: 2, face: 1 },
  'sourav-ganguly': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0, face: 1 },
  'dinesh-karthik': { skin: 2, hair: 0, beard: 0, gear: 1, smile: 1 },
  'robin-uthappa': { skin: 3, hair: 0, beard: 1, gear: 1, smile: 0 },
  'rinku-singh': { skin: 3, hair: 0, beard: 1, gear: 0, smile: 1 },
  'tilak-varma': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0 },
  'shivam-dube': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 1 },
  'washington-sundar': { skin: 3, hair: 1, beard: 0, gear: 0, smile: 0 },
  'axar-patel': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 0 },
  'ravindra-jadeja': { skin: 3, hair: 2, beard: 2, gear: 0, smile: 1 },
  'hardik-pandya': { skin: 2, hair: 4, beard: 2, gear: 0, smile: 0 },
  'krunal-pandya': { skin: 3, hair: 0, beard: 2, gear: 0, smile: 0 },
  'jasprit-bumrah': { skin: 2, hair: 2, beard: 1, gear: 0, smile: 2, face: 1 },
  'mohammed-shami': { skin: 3, hair: 0, beard: 2, gear: 0, smile: 0 },
  'mohammed-siraj': { skin: 4, hair: 2, beard: 2, gear: 0, smile: 1 },
  'bhuvneshwar-kumar': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0 },
  'yuzvendra-chahal': { skin: 1, hair: 0, beard: 0, gear: 0, smile: 1 },
  'kuldeep-yadav': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0, face: 0 },
  'ravichandran-ashwin': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 0, face: 1 },
  'harbhajan-singh': { skin: 2, hair: 0, beard: 2, gear: 0, smile: 0, turban: true },
  'zaheer-khan': { skin: 2, hair: 3, beard: 2, gear: 0, smile: 0 },
  'irfan-pathan': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 1 },
  'ashish-nehra': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0, moustache: true },
  'ishant-sharma': { skin: 2, hair: 5, beard: 1, gear: 0, smile: 0, long: true },
  'deepak-chahar': { skin: 2, hair: 1, beard: 1, gear: 0, smile: 0 },
  't-natarajan': { skin: 3, hair: 1, beard: 0, gear: 0, smile: 0 },
  'arshdeep-singh': { skin: 2, hair: 0, beard: 2, gear: 0, smile: 0, turban: true },
  'harshal-patel': { skin: 3, hair: 1, beard: 1, gear: 0, smile: 1 },
  'ravi-bishnoi': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 1 },
  'varun-chakravarthy': { skin: 3, hair: 0, beard: 0, gear: 0, smile: 0 },
  'shikhar-dhawan': { skin: 2, hair: 0, beard: 2, gear: 0, smile: 1, moustache: true },
  'shardul-thakur': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 0 },
  'anil-kumble': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0, face: 2 },
  'javagal-srinath': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0, moustache: true },
  'vvs-laxman': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0, face: 2 },
  'mohammad-kaif': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 1 },
  'ajit-agarkar': { skin: 2, hair: 1, beard: 1, gear: 0, smile: 0 },
  'murali-vijay': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 0 },
  'lakshmipathy-balaji': { skin: 3, hair: 0, beard: 1, gear: 0, smile: 0 },

  // Overseas
  'ab-de-villiers': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 1 },
  'chris-gayle': { skin: 5, hair: 0, beard: 2, gear: 0, smile: 0, face: 2 },
  'david-warner': { skin: 0, hair: 0, beard: 0, gear: 0, smile: 0, moustache: true },
  'faf-du-plessis': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 2, face: 2 },
  'kane-williamson': { skin: 0, hair: 3, beard: 1, gear: 0, smile: 2, face: 1 },
  'steve-smith': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'joe-root': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'babar-azam': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 2 },
  'brian-lara': { skin: 4, hair: 2, beard: 1, gear: 0, smile: 0 },
  'kumar-sangakkara': { skin: 3, hair: 0, beard: 0, gear: 1, smile: 0 },
  'mahela-jayawardene': { skin: 3, hair: 0, beard: 0, gear: 0, smile: 2 },
  'adam-gilchrist': { skin: 0, hair: 0, beard: 0, gear: 1, smile: 1 },
  'ricky-ponting': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0, face: 2 },
  'jacques-kallis': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'hashim-amla': { skin: 3, hair: 0, beard: 1, gear: 0, smile: 0, face: 1 },
  'quinton-de-kock': { skin: 0, hair: 0, beard: 1, gear: 1, smile: 1 },
  'aiden-markram': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'ben-stokes': { skin: 1, hair: 0, beard: 1, gear: 0, smile: 0, face: 2 },
  'jos-buttler': { skin: 0, hair: 0, beard: 1, gear: 1, smile: 1 },
  'eoin-morgan': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0, face: 1 },
  'jonny-bairstow': { skin: 0, hair: 0, beard: 1, gear: 1, smile: 0 },
  'liam-livingstone': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0, face: 2 },
  'sam-curran': { skin: 0, hair: 0, beard: 0, gear: 0, smile: 0 },
  'moeen-ali': { skin: 1, hair: 0, beard: 2, gear: 0, smile: 0 },
  'jason-roy': { skin: 3, hair: 1, beard: 1, gear: 0, smile: 0 },
  'glenn-maxwell': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 1 },
  'mitchell-marsh': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0, face: 1 },
  'marcus-stoinis': { skin: 0, hair: 0, beard: 2, gear: 0, smile: 0 },
  'travis-head': { skin: 0, hair: 0, beard: 0, gear: 0, smile: 1, moustache: true },
  'david-miller': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'heinrich-klaasen': { skin: 0, hair: 0, beard: 2, gear: 1, smile: 0, face: 2 },
  'tim-david': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0 },
  'nicholas-pooran': { skin: 5, hair: 0, beard: 2, gear: 1, smile: 1 },
  'kieron-pollard': { skin: 5, hair: 2, beard: 2, gear: 0, smile: 0, face: 2 },
  'dwayne-bravo': { skin: 4, hair: 0, beard: 2, gear: 0, smile: 1 },
  'andre-russell': { skin: 5, hair: 1, beard: 2, gear: 3, smile: 0, face: 2 },
  'sunil-narine': { skin: 5, hair: 0, beard: 1, gear: 0, smile: 0 },
  'shimron-hetmyer': { skin: 5, hair: 1, beard: 2, gear: 0, smile: 0 },
  'shai-hope': { skin: 4, hair: 1, beard: 1, gear: 1, smile: 0 },
  'jason-holder': { skin: 5, hair: 1, beard: 2, gear: 0, smile: 0, face: 1 },
  'roovman-powell': { skin: 5, hair: 1, beard: 2, gear: 0, smile: 1 },
  'evin-lewis': { skin: 5, hair: 0, beard: 1, gear: 0, smile: 0 },
  'imran-tahir': { skin: 2, hair: 0, beard: 2, gear: 0, smile: 1 },
  'wasim-akram': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0, moustache: true },
  'waqar-younis': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0 },
  'shoaib-akhtar': { skin: 2, hair: 5, beard: 0, gear: 0, smile: 0, long: true },
  'shahid-afridi': { skin: 2, hair: 2, beard: 0, gear: 0, smile: 1 },
  'mohammad-rizwan': { skin: 2, hair: 2, beard: 2, gear: 1, smile: 0 },
  'shaheen-afridi': { skin: 2, hair: 5, beard: 1, gear: 0, smile: 0, long: true },
  'mohammad-amir': { skin: 2, hair: 0, beard: 1, gear: 0, smile: 0 },
  'rashid-khan': { skin: 3, hair: 2, beard: 2, gear: 0, smile: 1 },
  'mohammad-nabi': { skin: 3, hair: 0, beard: 2, gear: 0, smile: 0 },
  'mujeeb-ur-rahman': { skin: 4, hair: 2, beard: 0, gear: 0, smile: 0, face: 0 },
  'lasith-malinga': { skin: 4, hair: 2, beard: 2, gear: 0, smile: 0, long: true },
  'angelo-mathews': { skin: 3, hair: 0, beard: 1, gear: 0, smile: 0, face: 0 },
  'thisara-perera': { skin: 3, hair: 1, beard: 1, gear: 0, smile: 0 },
  'wanindu-hasaranga': { skin: 4, hair: 2, beard: 0, gear: 0, smile: 0 },
  'sanath-jayasuriya': { skin: 4, hair: 0, beard: 1, gear: 0, smile: 0 },
  'jofra-archer': { skin: 5, hair: 2, beard: 2, gear: 0, smile: 1 },
  'kevin-pietersen': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'shakib-al-hasan': { skin: 2, hair: 0, beard: 0, gear: 0, smile: 0 },
  'mustafizur-rahman': { skin: 3, hair: 0, beard: 0, gear: 0, smile: 0 },
  'trent-boult': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'tim-southee': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'lockie-ferguson': { skin: 1, hair: 0, beard: 1, gear: 0, smile: 2 },
  'mitchell-santner': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'devon-conway': { skin: 1, hair: 0, beard: 1, gear: 1, smile: 2 },
  'daryl-mitchell': { skin: 0, hair: 0, beard: 2, gear: 0, smile: 0 },
  'ross-taylor': { skin: 3, hair: 0, beard: 1, gear: 0, smile: 1, face: 2 },
  'daniel-vettori': { skin: 0, hair: 0, beard: 0, gear: 0, smile: 0 },
  'pat-cummins': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 2 },
  'mitchell-starc': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 1 },
  'josh-hazlewood': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 2 },
  'adam-zampa': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 1 },
  'shane-warne': { skin: 0, hair: 2, beard: 0, gear: 0, smile: 1, moustache: true },
  'glenn-mcgrath': { skin: 0, hair: 0, beard: 0, gear: 0, smile: 0, face: 1 },
  'andrew-symonds': { skin: 0, hair: 2, beard: 1, gear: 0, smile: 0 },
  'michael-hussey': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'matthew-hayden': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 0 },
  'kagiso-rabada': { skin: 5, hair: 1, beard: 1, gear: 0, smile: 1 },
  'dale-steyn': { skin: 0, hair: 0, beard: 2, gear: 0, smile: 0 },
  'martin-guptill': { skin: 3, hair: 1, beard: 0, gear: 0, smile: 0 },
  'brendon-mccullum': { skin: 0, hair: 0, beard: 1, gear: 0, smile: 1 },
  'alex-hales': { skin: 1, hair: 0, beard: 1, gear: 0, smile: 0 },
};

export function lookFor(id: string): Look {
  return LOOKS[id] ?? {};
}
