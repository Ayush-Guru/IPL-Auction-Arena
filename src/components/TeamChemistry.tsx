import { teamChemistry } from '../lib/team-development';

export function TeamChemistry({ xi }: { xi: string[] }) {
  const chemistry = teamChemistry(xi);
  return <section className="team-chemistry" aria-label="Team chemistry">
    <div><span>XI CHEMISTRY</span><strong>{chemistry.score}/100</strong></div>
    <div className="chemistry-track"><i style={{ width: `${chemistry.score}%` }}/></div>
    <p>{chemistry.notes.join(' · ')}</p>
    <small>Balanced combinations give a small match-day boost.</small>
  </section>;
}
