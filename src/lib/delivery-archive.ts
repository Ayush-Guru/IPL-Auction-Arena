import type { Delivery, Innings } from '../types';
import { addShotMetadata } from './shot-metadata';

// Three URL-safe characters per delivery, using the scorecard's player ordering.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const PREFIX = 'd1:';
const MAX_DELIVERIES = 1000;

/** Compact recorded balls without discarding custom data we cannot represent. */
export function archiveInnings(inn: Innings, matchId: string, inningsIndex: 0 | 1): Innings {
  const balls = inn.deliveries;
  if (!balls?.length || balls.length > MAX_DELIVERIES) return inn;
  const synthetic = addShotMetadata(inn, inningsIndex, matchId).deliveries!;
  let packed = PREFIX;
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i], b = inn.batting.findIndex(row => row.playerId === ball.batterId), w = inn.bowling.findIndex(row => row.playerId === ball.bowlerId);
    if (Object.keys(ball).some(key => !['batterId', 'bowlerId', 'runs', 'extra', 'wicket', 'shotAngleDeg', 'shotLength'].includes(key))) return inn;
    if (b < 0 || b > 15 || w < 0 || w > 15 || !Number.isInteger(ball.runs) || ball.runs < 0 || ball.runs > 7 || (ball.extra !== null && ball.extra !== 'wide') || (ball.extra && ball.wicket)) return inn;
    const hasGeometry = ball.shotAngleDeg !== undefined || ball.shotLength !== undefined;
    if (hasGeometry && (ball.shotAngleDeg !== synthetic[i].shotAngleDeg || ball.shotLength !== synthetic[i].shotLength)) return inn;
    const flags = (ball.extra ? 1 : 0) | (ball.wicket ? 2 : 0) | (hasGeometry ? 4 : 0);
    const n = (b << 10) | (w << 6) | (ball.runs << 3) | flags;
    packed += ALPHABET[(n >>> 12) & 63] + ALPHABET[(n >>> 6) & 63] + ALPHABET[n & 63];
  }
  return { ...inn, deliveries: undefined, deliveryArchive: packed };
}

/** Invalid or unknown archives fall back to legacy over summaries. */
export function restoreInnings(inn: Innings, matchId: string, inningsIndex: 0 | 1): Innings {
  if (inn.deliveries?.length || !inn.deliveryArchive?.startsWith(PREFIX)) return inn;
  const data = inn.deliveryArchive.slice(PREFIX.length);
  if (!data.length || data.length % 3 || data.length / 3 > MAX_DELIVERIES) return inn;
  const balls: Delivery[] = [], hasGeometry: boolean[] = [];
  for (let i = 0; i < data.length; i += 3) {
    const a = ALPHABET.indexOf(data[i]), b = ALPHABET.indexOf(data[i + 1]), c = ALPHABET.indexOf(data[i + 2]);
    if (a < 0 || b < 0 || c < 0) return inn;
    const n = (a << 12) | (b << 6) | c;
    if (n > 0x3fff) return inn;
    const batter = inn.batting[(n >>> 10) & 15]?.playerId, bowler = inn.bowling[(n >>> 6) & 15]?.playerId;
    const runs = (n >>> 3) & 7, flags = n & 7;
    if (!batter || !bowler || (flags & 3) === 3 || ((flags & 4) && ((flags & 3) || runs === 0))) return inn;
    balls.push({ batterId: batter, bowlerId: bowler, runs, extra: flags & 1 ? 'wide' : null, wicket: Boolean(flags & 2) });
    hasGeometry.push(Boolean(flags & 4));
  }
  if (balls.reduce((sum, ball) => sum + ball.runs, 0) !== inn.runs || balls.filter(ball => !ball.extra).length !== inn.balls || balls.filter(ball => ball.wicket).length !== inn.wickets) return inn;
  const synthetic = addShotMetadata({ ...inn, deliveries: balls }, inningsIndex, matchId).deliveries!;
  return { ...inn, deliveries: balls.map((ball, i) => hasGeometry[i] ? synthetic[i] : ball) };
}
