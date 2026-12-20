/** Supabase Realtime transport. Room messages use per-connection ECDH/AES-GCM;
 * the public room topic never carries an opponent's bids or state in plaintext.
 * Room codes are invitations, not authentication against a malicious participant.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

const URL = import.meta.env.VITE_SUPABASE_URL || 'https://hhricvzlgyseflrjnvfr.supabase.co';
// Publishable key: safe for browsers; the project has no exposed game tables.
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_TTscIS2PT59XRX9bePBF8A_k6vMEpcB';
type Listener = (...args: any[]) => void;
class Events {
  private listeners = new Map<string, Listener[]>();
  on(event: string, callback: Listener) { this.listeners.set(event, [...(this.listeners.get(event) ?? []), callback]); return this; }
  emit(event: string, ...args: any[]) { (this.listeners.get(event) ?? []).forEach(fn => fn(...args)); }
}
type Envelope = { t: 'hello' | 'welcome' | 'data' | 'bye'; from: string; to?: string; pub?: JsonWebKey; iv?: string; payload?: string; part?: number; total?: number; messageId?: string };
// More than enough for current season snapshots while bounding per-message memory.
const CHUNK_BYTES = 48_000;
const MAX_CHUNKS = 24;
const MAX_ASSEMBLIES = 4;
const ASSEMBLY_TTL_MS = 30_000;
const enc = new TextEncoder();
const dec = new TextDecoder();
// Bind routing and chunk metadata to each authenticated frame. The room code
// and initial key exchange still do not authenticate participant identity.
const frameAAD = (m: Envelope) => enc.encode(JSON.stringify(['room-v3', m.t, m.from, m.to, m.messageId, m.part, m.total]));
const to64 = (data: ArrayBuffer | Uint8Array) => {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const from64 = (data: string) => Uint8Array.from(atob(data), c => c.charCodeAt(0));
const gen = () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
async function shared(privateKey: CryptoKey, publicKey: JsonWebKey) {
  const remote = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: remote }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export class RelayLink extends Events {
  open = false;
  private key: CryptoKey | null = null;
  private closed = false;
  get terminated() { return this.closed; }
  private outgoing: Promise<void> = Promise.resolve();
  private incoming: Promise<void> = Promise.resolve();
  private pending: Envelope[] = [];
  private pieces = new Map<string, { total: number; chunks: Uint8Array[]; size: number; created: number }>();
  constructor(public peer: string, private owner: RelayPeer) { super(); }
  ready(key: CryptoKey) {
    if (this.closed) return;
    this.key = key; this.open = true;
    this.emit('open');
    this.pending.splice(0).forEach(m => this.receive(m));
  }
  send(data: string) {
    if (!this.open || !this.key || this.closed) return;
    const key = this.key;
    this.outgoing = this.outgoing.then(async () => {
      const bytes = enc.encode(data);
      // Realtime Free permits 256 KB per broadcast; encrypt smaller chunks so
      // long seasons remain below the limit after base64 and JSON overhead.
      const total = Math.max(1, Math.ceil(bytes.length / CHUNK_BYTES));
      if (total > MAX_CHUNKS) { this.emit('error', new Error('Room message is too large.')); return; }
      const messageId = crypto.randomUUID();
      for (let part = 0; part < total; part++) {
        if (this.closed) return;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const frame: Envelope = { t: 'data', from: this.owner.id, to: this.peer, messageId, part, total };
        const payload = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: frameAAD(frame) }, key, bytes.subarray(part * CHUNK_BYTES, (part + 1) * CHUNK_BYTES));
        await this.owner.post({ ...frame, iv: to64(iv), payload: to64(payload) });
      }
    }).catch(() => { this.emit('error', new Error('Room message could not be sent.')); this.close(); });
  }
  receive(message: Envelope) {
    if (this.closed) return;
    if (!this.key) { if (this.pending.length < MAX_CHUNKS) this.pending.push(message); return; }
    const key = this.key;
    this.incoming = this.incoming.then(async () => {
      if (this.closed || (message.t !== 'data' && message.t !== 'bye') || message.from !== this.peer || message.to !== this.owner.id || typeof message.iv !== 'string' || typeof message.payload !== 'string' || typeof message.messageId !== 'string' || !message.messageId || !Number.isInteger(message.part) || !Number.isInteger(message.total)) return;
      const part = message.part!, total = message.total!;
      if (part < 0 || total < 1 || total > MAX_CHUNKS || part >= total || message.payload.length > 64_024 || message.iv.length > 32 || message.messageId.length > 64) return;
      if (message.t === 'bye' && (part !== 0 || total !== 1)) return;
      const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(message.iv), additionalData: frameAAD(message) }, key, from64(message.payload)));
      if (plain.length > CHUNK_BYTES) return;
      if (message.t === 'bye') { if (dec.decode(plain) === 'bye') this.end(); return; }
      const now = Date.now();
      for (const [id, assembly] of this.pieces) if (now - assembly.created > ASSEMBLY_TTL_MS) this.pieces.delete(id);
      let entry = this.pieces.get(message.messageId);
      if (part === 0 && !entry) {
        if (this.pieces.size >= MAX_ASSEMBLIES) return;
        entry = { total, chunks: [], size: 0, created: now }; this.pieces.set(message.messageId, entry);
      }
      if (!entry || entry.total !== total || part !== entry.chunks.length) return;
      entry.chunks.push(plain); entry.size += plain.length;
      if (entry.chunks.length === total) {
        const joined = new Uint8Array(entry.size); let offset = 0;
        for (const chunk of entry.chunks) { joined.set(chunk, offset); offset += chunk.length; }
        this.pieces.delete(message.messageId);
        if (!this.closed) this.emit('data', dec.decode(joined));
      }
    }).catch(() => {
      // Discard an invalid packet without taking down an otherwise healthy link.
      // The next full snapshot can still be delivered normally.
    });
  }
  close() {
    if (this.closed) return;
    const key = this.key;
    if (key) {
      const frame: Envelope = { t: 'bye', from: this.owner.id, to: this.peer, messageId: crypto.randomUUID(), part: 0, total: 1 };
      const iv = crypto.getRandomValues(new Uint8Array(12));
      void crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: frameAAD(frame) }, key, enc.encode('bye'))
        .then(payload => this.owner.post({ ...frame, iv: to64(iv), payload: to64(payload) })).catch(() => {});
    }
    this.end();
  }
  end() { if (this.closed) return; this.closed = true; this.open = false; this.pending.length = 0; this.pieces.clear(); this.owner.remove(this); this.emit('close'); }
}

export class RelayPeer extends Events {
  id: string;
  private channel: RealtimeChannel;
  private client: SupabaseClient;
  private host: boolean;
  private roomId: string;
  private keypair: CryptoKeyPair | null = null;
  private publicKey: JsonWebKey | null = null;
  private links = new Map<string, RelayLink>();
  private connecting = new Set<string>();
  private seen = new Set<string>();
  private stopped = false;
  private announced = false;
  private helloTimer: ReturnType<typeof setInterval> | null = null;
  // Browser offline signals are advisory, but are useful to immediately stop
  // accepting actions instead of waiting for a websocket heartbeat timeout.
  private browserOffline = () => { if (!this.stopped) this.emit('status', 'reconnecting'); };
  private browserOnline = () => {
    if (!this.stopped && this.client.realtime.isConnected() && this.channel.state === 'joined') this.emit('status', 'connected');
  };
  constructor(roomId: string, host: boolean, client = createClient(URL, KEY)) {
    super();
    this.roomId = roomId; this.host = host; this.client = client;
    this.id = crypto.randomUUID();
    this.channel = client.channel(`room-v3-${roomId}`, { config: { broadcast: { self: false, ack: true }, presence: { key: this.id } } });
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', this.browserOffline);
      window.addEventListener('online', this.browserOnline);
    }
    this.channel.on('broadcast', { event: 'wire' }, ({ payload }) => { void this.message(payload as Envelope); });
    this.channel.on('presence', { event: 'sync' }, () => this.presence());
    this.channel.subscribe(status => {
      if (this.stopped) return;
      if (status === 'SUBSCRIBED') {
        this.emit('status', typeof navigator !== 'undefined' && navigator.onLine === false ? 'reconnecting' : 'connected');
        void this.channel.track({ id: this.id, host: this.host }).then(result => {
          if (result !== 'ok' && !this.stopped) {
            this.emit('status', 'reconnecting');
            this.emit('error', { type: 'server' });
          }
        }).catch(() => {
          if (!this.stopped) { this.emit('status', 'reconnecting'); this.emit('error', { type: 'network' }); }
        });
        if (!this.host && !this.announced) { this.announced = true; this.emit('open', this.id); }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.emit('status', 'reconnecting');
        this.emit('error', { type: 'network' });
      }
    });
  }
  private presence() {
    if (this.stopped) return;
    const all = Object.values(this.channel.presenceState()).flat() as { id?: string; host?: boolean }[];
    if (this.host && !this.announced) {
      if (all.some(p => p.host && p.id !== this.id)) { this.emit('error', { type: 'unavailable-id' }); return; }
      if (all.some(p => p.id === this.id)) { this.announced = true; this.emit('open', this.roomId); }
    }
    for (const id of this.links.keys()) {
      if (all.some(p => p.id === id)) this.seen.add(id);
      else if (this.seen.has(id)) { this.seen.delete(id); this.links.get(id)?.end(); }
    }
  }
  async post(m: Envelope) {
    if (this.stopped) return;
    const result = await this.channel.send({ type: 'broadcast', event: 'wire', payload: m });
    if (result !== 'ok') throw new Error('Room server unavailable');
  }
  connect(_roomId: string): RelayLink {
    const link = new RelayLink('host', this); // peer id is replaced once the host answers.
    // A fast reconnect can precede the server's presence-leave event. Give the
    // new handshake a fresh address so a stale host-side link cannot swallow it.
    // This is a routing identifier, not an authenticated identity.
    this.id = crypto.randomUUID();
    if (this.helloTimer) { clearInterval(this.helloTimer); this.helloTimer = null; }
    void this.channel.track({ id: this.id, host: false }).then(result => {
      if (result !== 'ok') throw new Error('Room presence unavailable');
      if (!this.stopped && !link.terminated) return this.begin(link);
    }).catch(() => { if (!this.stopped && !link.terminated) { this.emit('error', { type: 'network' }); link.end(); } });
    return link;
  }
  private async begin(link: RelayLink) {
    try {
      const keypair = await gen();
      const publicKey = await crypto.subtle.exportKey('jwk', keypair.publicKey);
      if (this.stopped || link.terminated) return;
      this.keypair = keypair; this.publicKey = publicKey;
      const hello = () => { if (!this.stopped && !link.terminated && !link.open && this.publicKey) void this.post({ t: 'hello', from: this.id, pub: this.publicKey }).catch(() => this.emit('error', { type: 'network' })); };
      this.links.set('host', link);
      hello();
      this.helloTimer = setInterval(hello, 2000);
    } catch { this.emit('error', { type: 'network' }); }
  }
  private async message(m: Envelope) {
    if (this.stopped || !m || m.from === this.id || (m.to && m.to !== this.id)) return;
    try {
      if (this.host && m.t === 'hello' && m.pub && !this.links.has(m.from) && !this.connecting.has(m.from)) {
        this.connecting.add(m.from);
        const pair = await gen();
        const key = await shared(pair.privateKey, m.pub);
        const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
        const link = new RelayLink(m.from, this); this.links.set(m.from, link); this.connecting.delete(m.from);
        this.emit('connection', link);
        this.presence();
        await this.post({ t: 'welcome', from: this.id, to: m.from, pub });
        link.ready(key);
      } else if (!this.host && m.t === 'welcome' && m.pub && this.keypair) {
        const link = this.links.get('host');
        if (!link || link.open) return;
        const key = await shared(this.keypair.privateKey, m.pub);
        if (link.open) return;
        this.links.delete('host'); link.peer = m.from; this.links.set(m.from, link);
        if (this.helloTimer) { clearInterval(this.helloTimer); this.helloTimer = null; }
        link.ready(key);
        this.presence();
      } else if (m.t === 'data' || m.t === 'bye') {
        const link = this.links.get(m.from) ?? (!this.host ? this.links.get('host') : undefined);
        link?.receive(m);
      }
    } catch { this.emit('error', { type: 'network' }); }
  }
  remove(link: RelayLink) { if (this.links.get(link.peer) === link) this.links.delete(link.peer); }
  destroy() {
    if (this.stopped) return;
    for (const link of [...this.links.values()]) link.close();
    this.stopped = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', this.browserOffline);
      window.removeEventListener('online', this.browserOnline);
    }
    if (this.helloTimer) clearInterval(this.helloTimer);
    void this.client.removeChannel(this.channel);
  }
}
