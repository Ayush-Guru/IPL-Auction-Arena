export type JerseyOption = 'home' | 'alternate';

const STORAGE_KEY = 'ipl-team-jersey-options-v1';

function readOptions(): Record<string, JerseyOption> {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, JerseyOption] => entry[1] === 'home' || entry[1] === 'alternate'));
  } catch {
    return {};
  }
}

export function getJerseyOption(teamCode: string): JerseyOption {
  return readOptions()[teamCode.toUpperCase()] ?? 'home';
}

export function saveJerseyOption(teamCode: string, option: JerseyOption) {
  const options = readOptions();
  options[teamCode.toUpperCase()] = option;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(options));
  } catch {
    /* Jersey selection remains usable for this screen when storage is unavailable. */
  }
}
