import { characterDataUrl } from '../shared/art/character';
import { CAUSE_LABELS, PLAYER_COLORS, type PlayerPublic, type RoundResult } from '../shared/protocol';

interface Props { result: RoundResult; players: PlayerPublic[]; hostName: string | null }

export function Results({ result, players, hostName }: Props) {
  const byPid = new Map(players.map((p) => [p.pid, p]));
  const winner = result.winner ? byPid.get(result.winner) : undefined;
  const m = Math.floor(result.duration / 60), s = result.duration % 60;
  return (
    <div className="results">
      <div className="results-head">
        <div className="label">Fin de la manche · {m}:{String(s).padStart(2, '0')}</div>
        <h1 className="display results-title">
          {winner ? <><span style={{ color: PLAYER_COLORS[winner.color] }}>{winner.name}</span> survit</> : result.solo ? 'La Fosse a gagné' : 'Aucun survivant'}
        </h1>
      </div>
      <ol className="ranking">
        {result.ranking.map((r, i) => {
          const p = byPid.get(r.pid);
          if (!p) return null;
          const first = i === 0 && !!winner;
          return (
            <li key={r.pid} className={`rank${first ? ' first' : ''}`} style={{ borderColor: PLAYER_COLORS[p.color] }}>
              <span className="rank-n display">{i + 1}</span>
              <img src={characterDataUrl({ color: p.color, acc: p.acc, pose: first ? 'jump' : 'idle', width: 90 })} alt="" width={90} height={97} className={first ? '' : 'dead'} />
              <span className="rank-name" style={{ color: PLAYER_COLORS[p.color] }}>{p.name}</span>
              <span className="rank-cause">{r.cause ? CAUSE_LABELS[r.cause] : 'Toujours debout'}</span>
              <span className="rank-kills">{r.kills} kill{r.kills > 1 ? 's' : ''}</span>
            </li>
          );
        })}
      </ol>
      <p className="results-hint">{hostName ? `${hostName} peut relancer une manche ou revenir au salon depuis son téléphone.` : 'En attente de l’hôte.'}</p>
    </div>
  );
}
