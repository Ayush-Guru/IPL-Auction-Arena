/**
 * Real player photographs. Each name is looked up once on Wikipedia and the
 * picture link is kept in localStorage, so the auction shows the same face
 * on every screen and needs no photo files in the bundle.
 */
const CACHE_KEY = 'ipl-faces-v5';

type Cache = Record<string, string>; // '' means "looked up, no photo"

interface WikiPage {
  title?: string;
  description?: string;
  missing?: string;
  thumbnail?: { source?: string };
}

const CRICKET = /cricket|batsman|batter|bowler|all-rounder|wicket-?keeper/i;

let cache: Cache | null = null;
const pending = new Map<string, Promise<string | null>>();

function load(): Cache {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Cache;
  } catch {
    cache = {};
  }
  return cache;
}

function save() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(load()));
  } catch {
    // A full storage area must not break the auction.
  }
}

/** A photo we already know about, for a flicker-free first paint. */
export function cachedFace(name: string): string | null {
  const hit = load()[name];
  return hit ? hit : null;
}

function thumbnail(page: WikiPage | undefined): string | null {
  const src = page?.thumbnail?.source ?? '';
  if (!src) return null;
  // The page must be about a cricketer, so a hockey player or a namesake
  // never lands on a cricket card.
  const known = CRICKET.test(page?.description ?? '') || /cricketer/i.test(page?.title ?? '');
  if (!known) return null;
  // Keep the exact thumbnail size the API gave us (other widths can 400),
  // use the main upload host, and drop the tracking query.
  return src.split('?')[0].replace('thumb.wikimedia.org', 'upload.wikimedia.org');
}

async function query(title: string): Promise<WikiPage | undefined> {
  const url =
    'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1' +
    '&prop=pageimages|description&piprop=thumbnail&pithumbsize=640&titles=' +
    encodeURIComponent(title);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Photo lookup failed: ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage> } };
  return Object.values(data.query?.pages ?? {})[0];
}

/** "R. P. Singh (cricketer)" and "RP Singh" must count as the same name. */
function sameName(title: string | undefined, name: string): boolean {
  const clean = (s: string) =>
    s
      .replace(/\s*\([^)]*\)\s*$/, '')
      .toLowerCase()
      .replace(/\./g, '')
      .replace(/\s+/g, ' ')
      .trim();
  return clean(title ?? '') === clean(name);
}

/**
 * Last try: search the wiki. The article title may carry a middle name or a
 * tag such as "(South African cricketer)", so the name must still match and
 * the page must be about a cricketer. A namesake is never shown.
 */
async function search(name: string): Promise<WikiPage | undefined> {
  const url =
    'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*' +
    '&generator=search&gsrlimit=10&gsrsearch=' +
    encodeURIComponent(`${name} cricketer`) +
    '&prop=pageimages|description&piprop=thumbnail&pithumbsize=640';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Photo lookup failed: ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage> } };
  const pages = Object.values(data.query?.pages ?? {});
  return pages.find((p) => sameName(p.title, name) && thumbnail(p));
}

/** Look the photo up. Returns null when the player has no picture. */
export function faceUrl(name: string): Promise<string | null> {
  const store = load();
  if (store[name] !== undefined) {
    return Promise.resolve(store[name] || null);
  }
  const running = pending.get(name);
  if (running) return running;

  const job = (async (): Promise<string | null> => {
    try {
      let src = thumbnail(await query(name));
      // A plain name can be a disambiguation page. Try the cricket page next.
      if (!src) src = thumbnail(await query(`${name} (cricketer)`));
      // Then a wiki search, for titles like "David Miller (South African cricketer)".
      if (!src) src = thumbnail(await search(name));
      if (!src) {
        store[name] = '';
        save();
        return null;
      }
      store[name] = src;
      save();
      return src;
    } catch {
      // Offline or blocked: try again next time, and show the drawing.
      return null;
    }
  })().finally(() => pending.delete(name));

  pending.set(name, job);
  return job;
}
