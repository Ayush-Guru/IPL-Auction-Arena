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
