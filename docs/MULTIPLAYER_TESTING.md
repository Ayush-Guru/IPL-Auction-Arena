# Multiplayer game-night checklist

The host's browser owns the room and match progression. Local automated tests
use a mock Realtime service; a successful local test or a green service-health
indicator does **not** prove that a live game works across phones and networks.
Test a preview with friends before promoting it to the public site.

## Before starting

1. Have everyone open the same preview/version. Use a **new room** rather than
   an old room code. Keep the host tab open and in the foreground when possible.
2. Use distinct player names. Each friend joins with the code and picks a free
   team; the host waits for all players before starting.
3. Include both Wi-Fi and mobile data if available. Note browser, device,
   time, and auction mode for any issue; do not share secrets or private bids.

## Auction

- **Open:** Two friends bid close together; each sees either host confirmation
  or a clear reason to retry. The host and guests must agree on the leading
  team and price. If both try the same price, one can legitimately be rejected
  after the other bid arrives. While a bid is pending, bid buttons should stay
  disabled; confirmation should follow the host's updated room snapshot. Verify
  the displayed total and if-won purse estimate, a sale, and updated squads.
- **Sealed:** Several friends submit different amounts together. They should
  see only their own amount and the others' submitted status before reveal.
  Update one bid; confirm the revealed winner and price with the players.
- **Duel:** Pick different or the same cards and submit secret bids. Check
  host confirmations, timer, direct winners, fallback allocations, each
  team's own price, the private purse preview and automatic next round. Open a
  selected player's profile and verify ratings remain hidden in blind mode.
- **Keep or Give:** Each friend takes a turn; the selected player goes to the
  chooser and the other to the opponent. Verify that both screens advance.

A timeout means confirmation was not received; it does **not** prove the host
rejected the action. Check the current authoritative bid before trying again.

## Drop and match

- Briefly disable one guest's network, then restore it. Check the reconnect
  banner, same-name seat recovery, current lot and bid, and a new confirmed
  action. Repeat with the host's connection: its reconnect banner should appear,
  the active auction timer or match replay should stop, and play should resume
  with the remaining time after reconnection. Repeat for sealed and Duel clocks
  and the final countdown. A guest-only interruption does not pause the host.
- Have several guests confirm their XI and impact player at the same time.
  Each should see confirmation and the host should see every team ready.
- Start the season and change Cinema/Watch/Fast on the host. Guests should see
  the same match and over and must not have independent playback controls.
- In final preparation, both finalists should change their batting order and
  wait for host confirmation. Confirm both changes remain on the host.
- Verify the impact substitute is shown at the innings break, and that the
  final scoreboard and awards appear. Don't compare unrevealed scorecards.

Record whether a failure is reproducible and whether the host or guests saw
it. A preview test uses the real configured Realtime project unless explicitly
pointed at a mock; it is not a separate production database.

## Offline and configuration notes

Production builds can be installed on supported browsers. After the first online
load and successful service-worker installation, the app shell and bundled audio
are available offline. Wikimedia portraits are cached as they are viewed (up to
120); unseen portraits may fall back to the illustration when offline. Browser
storage can be cleared or evicted, and an online room still needs the network and
an open host. The app uses the browser Cache API for the app shell and Wikimedia photos. Optional user-imported transparent cutouts are stored locally in IndexedDB and are never sent to the room.

The default Supabase project is unchanged. To use a different project, set
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` at build time (see
`.env.example`). Only a browser publishable/anon key belongs in these variables;
never put a service-role or secret key in a Vite environment variable.

The current relay accepts room codes and display names as invitations, not as
proof of identity. Share invitations only with trusted friends. Dropping invalid
messages and limiting their size improves resilience but does not verify a
participant’s real identity; matching a claimed ID to public presence alone
would not provide that.

Hosts now approve each new connection, including reconnects. The request displays
only the name supplied by that browser: confirm the person through a trusted
channel before approving. The approval step is not a substitute for authenticated
accounts, and the current host-owned session still stops when the host leaves.

Room protocol v3 authenticates the routing fields and close signal with the
established link key. Chunk assemblies are independently bounded and expire;
invalid or unauthenticated frames do not close an established link. This protects the
frame only once a link is established: the initial key exchange and presence
claims still do not verify a person's identity, and approval remains essential.
Older v2 clients cannot join v3 rooms: all players should reload/update before
starting a new session. Real Supabase connectivity and adverse-network behavior
still require a live multi-device test.


## Live Realtime integration workflow

The separate **Live Supabase integration** GitHub Actions workflow runs the host/guest browser scenario against the configured Supabase Realtime project with no local mock. It uses temporary synthetic players and an ephemeral room; it does not test physical devices, authenticated identity, host migration, malicious peers, or all network conditions. The workflow can also be run manually with `gh workflow run live-supabase.yml --ref <current-branch>` once the workflow exists on the default branch. Normal `npm run test:browser` continues to use the mock. Never include real room codes or bids in logs.

The automated browser scenario also briefly disconnects and reconnects a guest,
checks host reapproval, and confirms the guest sees the existing lead. Browser
network emulation closes the Realtime WebSocket explicitly; it is not a
substitute for testing real mobile-network changes. Established guests now wait
for the transport to return rather than exhausting retries while it is offline;
they can leave the room from the reconnect banner. Each new guest handshake uses
a fresh routing ID so delayed server presence cleanup does not block a reconnect;
the mock test simulates a stale presence. Browser offline events also stop actions
without waiting for a transport heartbeat; online events alone do not prove the
network or the host is reachable. Routing IDs are not authentication. Real-device
and adverse-network testing is still needed.
