import type { Player } from '../types';
import { skillBreakdown } from '../lib/skill-breakdown';

/** Compact responsive skill panels. Parent gates the entire component in blind mode. */
export function PlayerSkillBreakdown({ player, className = '' }: { player: Player; className?: string }) {
  const skills = skillBreakdown(player);
  const groups = [
    { label: 'Batting', total: player.batting, rows: [['Technique', skills.batting.technique], ['Power', skills.batting.power], ['Consistency', skills.batting.consistency]] },
    { label: 'Bowling', total: player.bowling, rows: [['Pace', skills.bowling.pace], ['Spin', skills.bowling.spin], ['Variation', skills.bowling.variation]] },
    { label: 'Fielding', total: player.fielding, rows: [['Catching', skills.fielding.catching], ['Throwing', skills.fielding.throwing], ['Agility', skills.fielding.agility]] },
  ] as const;
  return <span className={`skill-breakdown ${className}`} aria-label="Detailed game skill estimates">
    {groups.map(group => <span className={`skill-panel skill-${group.label.toLowerCase()}`} key={group.label}>
      <span className="skill-panel-heading"><span>{group.label}</span><b>{group.total}<small> / 100</small></b></span>
      {group.rows.map(([label, value]) => <span className="skill-row" key={label}>
        <span className="skill-row-label"><span>{label}</span><b>{value}</b></span>
        <span className="skill-track" aria-hidden="true"><i style={{ width: `${value}%` }} /></span>
      </span>)}
    </span>)}
    <span className="skill-disclaimer">GAME ESTIMATES · NOT MEASURED STATS</span>
  </span>;
}
