/** Auctioneer commentary in English, Hinglish or Hindi. Numbers are spelled out so a
 *  system voice never reads "2.4" as "two point four" or "two dot four". */
export type CommentaryLanguage = 'en' | 'hinglish' | 'hi';

const KEY = 'guru-commentary-language';

export const commentaryLanguageOptions: { id: CommentaryLanguage; label: string; sample: string }[] = [
  { id: 'en', label: 'English', sample: 'Sold to Mumbai Indians for two crore forty lakh.' },
  { id: 'hinglish', label: 'Hinglish', sample: 'Bik gaya Mumbai Indians ko, do crore chalis lakh mein!' },
  { id: 'hi', label: 'हिंदी', sample: 'बिक गया मुंबई इंडियंस को, दो करोड़ चालीस लाख में!' },
];

export function commentaryLanguage(): CommentaryLanguage {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'hi' || saved === 'hinglish' ? saved : 'en';
  } catch {
    return 'en';
  }
}

export function setCommentaryLanguage(value: CommentaryLanguage) {
  try { localStorage.setItem(KEY, value); } catch { /* storage is optional */ }
}

const ENGLISH = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const ENGLISH_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const ROMAN = ['shunya', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhah', 'saat', 'aath', 'nau', 'das',
  'gyarah', 'barah', 'terah', 'chaudah', 'pandrah', 'solah', 'satrah', 'atharah', 'unnis', 'bees',
  'ikkees', 'baees', 'teis', 'chaubees', 'pachchees', 'chhabbees', 'sattaees', 'atthaees', 'unatees',
  'tees', 'ikatees', 'battees', 'taintis', 'chauntis', 'paintis', 'chhattis', 'saintis', 'adtees', 'unchalis',
  'chalis', 'iktalis', 'bayalis', 'taintalis', 'chavalis', 'paintalis', 'chhiyalis', 'saintalis', 'adtalis', 'unchaas',
  'pachaas', 'ikyavan', 'bavan', 'tirepan', 'chauvan', 'pachpan', 'chhappan', 'sattavan', 'atthavan', 'unsath',
  'saath', 'iksath', 'basath', 'tiresath', 'chaunsath', 'painsath', 'chhiyasath', 'sadsath', 'adsath', 'unhattar',
  'sattar', 'ikahattar', 'bahattar', 'tihattar', 'chauhattar', 'pachahattar', 'chhihattar', 'satahattar', 'athahattar', 'unasi',
  'assi', 'ikyasi', 'bayasi', 'tirasi', 'chaurasi', 'pachasi', 'chhiyasi', 'sattasi', 'atthasi', 'navasi',
  'nabbe', 'ikyanave', 'banave', 'tiranave', 'chauranave', 'pachanave', 'chhiyanave', 'sattanave', 'atthanave', 'ninyanave'];

const DEVA = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस',
  'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस', 'बीस',
  'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरेसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे'];

function underHundred(value: number, lang: CommentaryLanguage): string {
  const n = Math.max(0, Math.min(99, Math.round(value)));
  if (lang === 'hi') return DEVA[n];
  if (lang === 'hinglish') return ROMAN[n];
  if (n < 20) return ENGLISH[n];
  const tens = Math.floor(n / 10);
  const unit = n % 10;
  return unit ? `${ENGLISH_TENS[tens]}-${ENGLISH[unit]}` : ENGLISH_TENS[tens];
}

const UNITS: Record<CommentaryLanguage, { crore: string; lakh: string }> = {
  en: { crore: 'crore', lakh: 'lakh' },
  hinglish: { crore: 'crore', lakh: 'lakh' },
  hi: { crore: 'करोड़', lakh: 'लाख' },
};

/** Bid amounts are stored in crores; speak them as cricket money. */
export function amountWords(croreAmount: number, lang: CommentaryLanguage = commentaryLanguage()): string {
  const totalLakh = Math.max(0, Math.round(croreAmount * 100));
  const crores = Math.floor(totalLakh / 100);
  const lakhs = totalLakh % 100;
  const pieces: string[] = [];
  if (crores > 0) pieces.push(`${underHundred(crores, lang)} ${UNITS[lang].crore}`);
  if (lakhs > 0) pieces.push(`${underHundred(lakhs, lang)} ${UNITS[lang].lakh}`);
  return pieces.length ? pieces.join(' ') : underHundred(0, lang);
}

const TEAM_NAMES_HI: Record<string, string> = {
  'Mumbai Indians': 'मुंबई इंडियंस',
  'Chennai Super Kings': 'चेन्नई सुपर किंग्स',
  'Royal Challengers Bengaluru': 'रॉयल चैलेंजर्स बेंगलुरु',
  'Royal Challengers Bangalore': 'रॉयल चैलेंजर्स बैंगलोर',
  'Kolkata Knight Riders': 'कोलकाता नाइट राइडर्स',
  'Delhi Capitals': 'दिल्ली कैपिटल्स',
  'Rajasthan Royals': 'राजस्थान रॉयल्स',
  'Sunrisers Hyderabad': 'सनराइजर्स हैदराबाद',
  'Punjab Kings': 'पंजाब किंग्स',
  'Gujarat Titans': 'गुजरात टाइटंस',
  'Lucknow Super Giants': 'लखनऊ सुपर जायंट्स',
};

function teamName(team: string, lang: CommentaryLanguage): string {
  return lang === 'hi' ? TEAM_NAMES_HI[team] ?? team : team;
}

/** A live bid, e.g. "Two crore forty lakh to Mumbai Indians." */
export function bidLine(bidCrore: number, team: string, lang: CommentaryLanguage = commentaryLanguage()): string {
  const amount = amountWords(bidCrore, lang);
  const name = teamName(team, lang);
  if (lang === 'hi') return `${amount}, ${name} के नाम।`;
  if (lang === 'hinglish') return `${amount}, ${name} ke naam.`;
  return `${amount} to ${name}.`;
}

/** The hammer, e.g. "Sold to Mumbai Indians for two crore forty lakh." */
export function saleLine(bidCrore: number, team: string, lang: CommentaryLanguage = commentaryLanguage()): string {
  const amount = amountWords(bidCrore, lang);
  const name = teamName(team, lang);
  if (lang === 'hi') return `बिक गया ${name} को, ${amount} में! अगला खिलाड़ी।`;
  if (lang === 'hinglish') return `Bik gaya ${name} ko, ${amount} mein! Agla khiladi.`;
  return `Sold to ${name} for ${amount}. Next player.`;
}

export function unsoldLine(lang: CommentaryLanguage = commentaryLanguage()): string {
  if (lang === 'hi') return 'अनसोल्ड! अगला खिलाड़ी।';
  if (lang === 'hinglish') return 'Unsold! Agla khiladi.';
  return 'Unsold. Next player.';
}

export function welcomeLine(lang: CommentaryLanguage = commentaryLanguage()): string {
  if (lang === 'hi') return 'एरिना में स्वागत है। अगला खिलाड़ी।';
  if (lang === 'hinglish') return 'Arena mein swagat hai. Agla khiladi.';
  return 'Welcome to the arena. Next player.';
}

/** Opening call for the lot on the block. */
export function playerLine(name: string, lang: CommentaryLanguage = commentaryLanguage()): string {
  if (lang === 'hi') return `अगला खिलाड़ी, ${name}।`;
  if (lang === 'hinglish') return `Agla khiladi, ${name}.`;
  return `Next player, ${name}.`;
}

/** Announcement prefix, kept separate so a recorded name clip can stay in charge. */
export function cueLine(kind: 'welcome' | 'sold' | 'unsold' | undefined, sale: { team: string; price: number } | undefined, lang: CommentaryLanguage = commentaryLanguage()): string {
  if (kind === 'sold' && sale) return saleLine(sale.price, sale.team, lang);
  if (kind === 'unsold') return unsoldLine(lang);
  if (kind === 'welcome') return welcomeLine(lang);
  return '';
}
