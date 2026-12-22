import type { Player } from '../types';
import { playerById } from './players';
import {
  MAX_OVERSEAS_XI,
  MAX_SQUAD,
  MIN_BOWLING_OPTIONS,
  MIN_INDIAN_SQUAD,
  MIN_INDIAN_XI,
  MIN_SQUAD,
  maxOverseasFor,
} from './constants';
import type { Lineup } from '../types';

export function isOverseas(p: Player): boolean {
  return p.country !== 'India';
}

export function isBowlingOption(p: Player): boolean {
  return p.role === 'Bowler' || p.role === 'All-rounder';
}

export function batScore(p: Player): number {
  return p.batting * 0.6 + p.t20 * 0.4;
}

export function bowlScore(p: Player): number {
  return p.bowling * 0.75 + p.t20 * 0.25;
}

/** Pick real bowling options first; only use part-timers for incomplete legacy XIs. */
export function selectBowlingAttack(fielders: Player[]): Player[] {
  const bySkill = (a: Player, b: Player) => bowlScore(b) - bowlScore(a);
  const specialists = fielders.filter(isBowlingOption).sort(bySkill);
  if (specialists.length >= MIN_BOWLING_OPTIONS) return specialists.slice(0, 6);
  const partTimers = fielders.filter((p) => !isBowlingOption(p) && p.role !== 'Wicketkeeper')
    .sort((a, b) => {
      const aBowls = a.bowlingStyle.toLowerCase() !== 'none';
      const bBowls = b.bowlingStyle.toLowerCase() !== 'none';
      return Number(bBowls) - Number(aBowls) || bySkill(a, b);
    });
  return [...specialists, ...partTimers].slice(0, MIN_BOWLING_OPTIONS);
}

export interface SquadStats {
  size: number;
  keepers: number;
  bowling: number;
  overseas: number;
  indian: number;
}

export function squadStats(ids: string[]): SquadStats {
  const squad = ids.map(playerById);
  return {
    size: squad.length,
    keepers: squad.filter((p) => p.role === 'Wicketkeeper').length,
    bowling: squad.filter(isBowlingOption).length,
    overseas: squad.filter(isOverseas).length,
    indian: squad.filter((p) => !isOverseas(p)).length,
  };
}

/**
 * The gaps a squad must close to field a legal XII and a legal XI. Each item is
 * a short phrase, so the auction can show it on one line.
 */
export function squadNeeds(ids: string[]): string[] {
  const st = squadStats(ids);
  const needs: string[] = [];
  if (st.size < MIN_SQUAD) needs.push(`${MIN_SQUAD - st.size} more`);
  if (st.keepers === 0) needs.push('keeper');
  if (st.indian < MIN_INDIAN_SQUAD) needs.push(`${MIN_INDIAN_SQUAD - st.indian} Indian`);
  if (st.bowling < MIN_BOWLING_OPTIONS) {
    const n = MIN_BOWLING_OPTIONS - st.bowling;
    needs.push(`${n} bowler${n === 1 ? '' : 's'}`);
  }
  return needs;
}

export interface XIReport {
  xi: string[];
  keepers: number;
  bowling: number;
  overseas: number;
  indian: number;
  warnings: string[];
}

/**
 * Pick a fair T20 XI: one keeper, five bowling options, then the best batters.
 * Hard rules: at most four overseas players and eleven players.
 */
export function xiReport(ids: string[]): XIReport {
  const squad: Player[] = ids.map(playerById);
  const picked: Player[] = [];
  const seen = new Set<string>();
  let overseas = 0;

  const take = (p: Player) => {
    picked.push(p);
    seen.add(p.id);
    if (isOverseas(p)) overseas += 1;
  };
  const canTake = (p: Player) =>
    picked.length < 11 && !seen.has(p.id) && (!isOverseas(p) || overseas < MAX_OVERSEAS_XI);
  const bowlPicked = () => picked.filter(isBowlingOption).length;

  const keeper = squad
    .filter((p) => p.role === 'Wicketkeeper')
    .sort((a, b) => b.t20 - a.t20)
    .find(canTake);
  if (keeper) take(keeper);

  [...squad]
    .filter(isBowlingOption)
    .sort((a, b) => bowlScore(b) - bowlScore(a))
    .forEach((p) => {
      if (bowlPicked() < MIN_BOWLING_OPTIONS && canTake(p)) take(p);
    });

  [...squad]
    .sort((a, b) => batScore(b) - batScore(a))
    .forEach((p) => {
      if (picked.length < 11 && canTake(p)) take(p);
    });

  const overseasPicked = picked.filter(isOverseas).length;
  const indianPicked = picked.length - overseasPicked;
  const warnings: string[] = [];
  if (picked.length < 11) warnings.push(`Only ${picked.length} players can be picked from this squad.`);
  if (!keeper) warnings.push('No wicketkeeper in this squad.');
  if (bowlPicked() < MIN_BOWLING_OPTIONS) {
    warnings.push(`Only ${bowlPicked()} bowling options in this XI. Five are needed.`);
  }
  if (indianPicked < MIN_INDIAN_XI) {
    warnings.push(
      `This squad has ${squad.filter((p) => !isOverseas(p)).length} Indian players. The IPL rule allows only ${MAX_OVERSEAS_XI} overseas players in an XI.`,
    );
  }

  return {
    xi: picked.map((p) => p.id),
    keepers: keeper ? 1 : 0,
    bowling: bowlPicked(),
    overseas: overseasPicked,
    indian: indianPicked,
    warnings,
  };
}

export function pickXI(ids: string[]): string[] {
  return xiReport(ids).xi;
}

export function benchOf(squad: string[], xi: string[]): string[] {
  return squad.filter((id) => !xi.includes(id));
}

/** True when a squad still needs a role player before the season starts. */
export function squadNeed(ids: string[]): 'keeper' | 'bowling' | 'size' | null {
  const st = squadStats(ids);
  if (st.keepers === 0) return 'keeper';
  if (st.bowling < MIN_BOWLING_OPTIONS) return 'bowling';
  if (st.size < MIN_SQUAD) return 'size';
  return null;
}

export function canAddToSquad(ids: string[], p: Player, maxSquad = MAX_SQUAD): boolean {
  const st = squadStats(ids);
  if (st.size >= maxSquad) return false;
  if (isOverseas(p) && st.overseas >= maxOverseasFor(maxSquad)) return false;
  if (isOverseas(p) && st.indian < MIN_INDIAN_SQUAD) {
    const roomAfter = maxSquad - (st.size + 1);
    if (roomAfter < MIN_INDIAN_SQUAD - st.indian) return false;
  }
  return true;
}

/** Sensible default order: specialist batters/keepers, then all-rounders, then bowlers. */
export function autoBattingOrder(ids: string[]): string[] {
  const tier = (p: Player) => p.role === 'Bowler' ? 2 : p.role === 'All-rounder' ? 1 : 0;
  return [...ids].sort((a, b) => {
    const pa = playerById(a), pb = playerById(b);
    return tier(pa) - tier(pb) || batScore(pb) - batScore(pa) || pa.name.localeCompare(pb.name);
  });
}

/** Best XI plus the best impact player from the same squad. */
export function pickLineup(ids: string[]): Lineup {
  const report = xiReport(ids);
  const overseasInXI = report.overseas;
  const rest = ids.filter((id) => !report.xi.includes(id)).map(playerById);
  const pool = overseasInXI >= MAX_OVERSEAS_XI ? rest.filter((p) => !isOverseas(p)) : rest;
  const impact = [...pool].sort((a, b) => b.t20 - a.t20)[0];
  const xi = autoBattingOrder(report.xi);
  return { xi, impact: impact ? impact.id : null };
}
