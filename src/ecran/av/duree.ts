// La durée annoncée par une carte (« pendant trente secondes », « 2 min »), pour le chrono.
// Marche aussi avec les cartes écrites par les joueurs.
const N: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
};
const WORD = Object.keys(N).sort((a, b) => b.length - a.length).join('|');
const RE = new RegExp(`(?<![\\p{L}\\d])(\\d{1,3}|(?:${WORD})(?:[ -](?:et[ -])?(?:${WORD}))*) ?(secondes?|sec|s|minutes?|min|mn)(?![\\p{L}\\d])`, 'iu');

/** En secondes, entre 5 s et 5 min. null : pas de chrono. */
export function cardSeconds(text: string): number | null {
  const m = RE.exec(text);
  if (!m) return null;
  const n = /^\d/.test(m[1]) ? Number(m[1]) : m[1].toLowerCase().split(/[ -]/).reduce((t, w) => t + (N[w] ?? 0), 0);
  const secs = m[2].toLowerCase().startsWith('m') ? n * 60 : n;
  return secs >= 5 && secs <= 300 ? secs : null;
}
