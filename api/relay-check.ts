// Temporary integration probe; removed after checking the hosted relay.
import { RelayPeer } from '../src/lib/relay';

export default async function handler(_req: unknown, res: { status: (code: number) => { json: (v: unknown) => void } }) {
  const room = 'diagnostic-' + Math.random().toString(36).slice(2);
  let stage = 'initializing';
  const peers: RelayPeer[] = [];
  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        const host = new RelayPeer(room, true); peers.push(host);
        host.on('error', reject);
        host.on('connection', link => { stage = 'host-received-connection';
          link.on('data', (text: string) => text === 'ping' ? link.send('pong') : reject(new Error('unexpected payload')));
        });
        host.on('open', () => { stage = 'host-open';
          const guest = new RelayPeer(room, false); peers.push(guest);
          guest.on('error', reject);
          guest.on('open', () => { stage = 'guest-open';
            const link = guest.connect(room);
            link.on('open', () => { stage = 'data-link-open'; link.send('ping'); });
            link.on('error', reject);
            link.on('data', (text: string) => text === 'pong' ? resolve() : reject(new Error('unexpected payload')));
          });
        });
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('relay timeout')), 5000)),
    ]);
    res.status(200).json({ relay: 'ok' });
  } catch (error) {
    res.status(200).json({ relay: 'failed', stage, error: String((error as { type?: string; message?: string })?.type ?? (error as Error)?.message ?? 'unknown') });
  } finally {
    peers.forEach(p => p.destroy());
  }
}
