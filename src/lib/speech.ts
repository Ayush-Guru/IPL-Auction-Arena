let enabled = true;

type SpeechKind = 'talk' | 'bid';

export function setSpeechEnabled(value: boolean) {
  enabled = value;
  if (!value) cancelSpeech();
}

export function cancelSpeech() {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* speech is optional */
  }
}

/**
 * Read one line aloud.
 *
 * `talk` lines are the news of the room: a lot, a sale, an unsold player. They
 * always clear the older queue, so the auctioneer never finishes a line about
 * the last player while the next one is already on the block.
 *
 * `bid` lines are short chatter. They never queue behind another line: if the
 * room is already talking, they are dropped.
 */
export function speak(text: string, kind: SpeechKind = 'talk') {
  if (!enabled) return;
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return;
  try {
    if (kind === 'bid' && (synth.speaking || synth.pending)) return;
    if (kind === 'talk') synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    utter.pitch = 0.95;
    utter.volume = 1;
    synth.speak(utter);
  } catch {
    /* ignore unsupported browsers */
  }
}
