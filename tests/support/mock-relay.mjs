import { WebSocketServer } from 'ws';

/** Minimal local Realtime-shaped relay for functional room tests; not a production server. */
export async function startMockRelay() {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const clients = new Set(), ghosts = new Set(), ghostTimers = new Set();
  let nextLeaveDelay = 0;
  const send = (client, topic, event, payload, ref = null, join = null) => { if (client.readyState === 1) client.send(JSON.stringify([join, ref, topic, event, payload])); };
  const presence = topic => {
    const entries = {};
    for (const client of [...clients, ...ghosts]) if (client.topic === topic && client.presence) {
      (entries[client.key] ??= { metas: [] }).metas.push({ ...client.presence, phx_ref: client.phxref });
    }
    return entries;
  };
  const notify = (client, joins, leaves) => {
    for (const peer of clients) if (peer.topic === client.topic) send(peer, peer.topic, 'presence_diff', { joins, leaves }, null, peer.join);
  };
  server.on('connection', client => {
    clients.add(client);
    client.on('message', (raw, binary) => {
      try {
        let message;
        if (binary) {
          let offset = 7; const fields = [];
          for (let i = 1; i <= 5; i++) { fields.push(raw.subarray(offset, offset + raw[i]).toString()); offset += raw[i]; }
          const [join, ref, topic, event] = fields;
          message = [join, ref, topic, 'broadcast', { type: 'broadcast', event, payload: JSON.parse(raw.subarray(offset).toString()) }];
        } else message = JSON.parse(raw);
        const [join, ref, topic, event, payload] = message;
        const reply = (response = {}) => send(client, topic, 'phx_reply', { status: 'ok', response }, ref, join);
        if (event === 'phx_join') {
          client.topic = topic; client.join = ref; client.key = payload.config.presence.key; client.phxref = Math.random().toString(36).slice(2);
          reply(); send(client, topic, 'presence_state', presence(topic), null, client.join);
        } else if (event === 'presence' && payload.event === 'track') {
          client.presence = payload.payload;
          notify(client, { [client.key]: { metas: [{ ...client.presence, phx_ref: client.phxref }] } }, {}); reply();
        } else if (event === 'broadcast') {
          for (const peer of clients) if (peer !== client && peer.topic === topic) send(peer, topic, 'broadcast', payload, null, peer.join);
          reply();
        } else if (event === 'phx_leave') { reply(); client.close(); } else reply();
      } catch { /* Invalid mock packets are ignored. */ }
    });
    client.on('close', () => {
      clients.delete(client);
      const delay = nextLeaveDelay; nextLeaveDelay = 0;
      const leave = () => {
        ghosts.delete(client);
        if (client.presence) notify(client, {}, { [client.key]: { metas: [{ ...client.presence, phx_ref: client.phxref }] } });
      };
      if (delay && client.presence) {
        ghosts.add(client);
        const timer = setTimeout(() => { ghostTimers.delete(timer); leave(); }, delay);
        ghostTimers.add(timer);
      } else leave();
    });
  });
  return {
    port: server.address().port,
    delayNextLeave: ms => { nextLeaveDelay = ms; },
    close: () => new Promise(resolve => {
      nextLeaveDelay = 0;
      for (const timer of ghostTimers) clearTimeout(timer);
      for (const client of clients) client.terminate();
      server.close(resolve);
    }),
  };
}
