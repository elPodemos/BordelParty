// Répliques du commentateur. {v} = la victime, {k} = le tueur, {w} = le gagnant.
// Tournures neutres : on ne connaît pas le genre des joueurs.
import type { DeathCause } from '../../shared/protocol';

const ALONE: Record<DeathCause, string[]> = {
  chute: [
    '{v} a voulu voir ce qu’il y avait en bas. Spoiler : la mort.',
    '{v} saute dans le vide sans l’aide de personne. Quelle autonomie.',
    '{v} vient de découvrir la gravité. Elle ne pardonne pas.',
    '{v} a raté une marche. Il n’y avait pas de marche.',
  ],
  scie: [
    'La scie vient de débiter {v} en tranches fines. Parfait pour les sushis.',
    'La scie a transformé {v} en puzzle de quatre pièces.',
    '{v} a voulu caresser la scie. Elle n’aime pas qu’on la touche.',
  ],
  presse: [
    'La presse vient d’aplatir {v} comme une crêpe. Ça fera de la place sur le canapé.',
    '{v} est désormais disponible en format galette.',
    'La presse est tombée sur {v}. Il ne reste qu’un joli tapis rouge.',
  ],
  tronconneuse: [
    '{v} a joué avec la tronçonneuse. La tronçonneuse a gagné.',
  ],
  fusil: [
    '{v} a regardé dans le canon pour voir. Il n’y a plus rien à voir.',
  ],
  grenade: [
    '{v} a gardé sa grenade un peu trop longtemps. On retrouvera des bouts jusqu’au Nouvel An.',
    'La grenade de {v} lui revient en pleine figure. Le karma, version explosive.',
  ],
  hache: [
    'La hache-pendule a coupé {v} en deux. Proprement, au moins.',
    '{v} a voulu passer sous la hache. Timing raté, corps raté.',
  ],
  pics: [
    'Le mur de pics a transformé {v} en brochette. Yakitori !',
    '{v} n’a pas couru assez vite. Le mur, si.',
  ],
  bambou: [
    'Un bambou est tombé sur {v}. La nature reprend ses droits.',
    'Écrasement de {v} par un bambou. Les pandas sont jaloux.',
  ],
  feu: [
    '{v} est maintenant croustillant. Odeur de barbecue sur tout le sanctuaire.',
    'Il ne reste de {v} qu’un petit tas de cendres. Fumant.',
  ],
  ebouillante: [
    '{v} a pris un bain bien trop chaud. Cuisson à point.',
    'Les sources chaudes ont cuit {v} comme un œuf onsen.',
  ],
  noyade: [
    '{v} a voulu nager avec les carpes. Les carpes avaient faim.',
    'Plouf. {v} découvre que l’eau du sanctuaire n’est pas bénite.',
  ],
  trappe: [
    '{v} passe à la trappe. Littéralement.',
    '{v} a disparu dans le plancher. On n’en parle plus.',
    'Le plancher a mangé {v}. Il avait faim.',
  ],
};

const KILLED: Record<DeathCause, string[]> = {
  chute: [
    '{k} a balancé {v} dans le vide comme un sac de linge sale.',
    '{v} s’envole grâce à {k}. Atterrissage prévu : jamais.',
    '{k} vient d’expédier {v} en aller simple pour l’au-delà.',
    '{k} a fait voler {v}. Pas très loin, mais très bas.',
  ],
  scie: [
    '{k} a poussé {v} dans la scie. Il y en a partout, merci {k}.',
    '{k} a servi {v} à la scie, en tranches. Bon appétit.',
  ],
  presse: [
    '{k} a coincé {v} sous la presse. Crêpe party chez {k}.',
    'La presse aplatit {v}, avec l’aimable participation de {k}.',
  ],
  tronconneuse: [
    '{k} a sorti la tronçonneuse. {v} est maintenant livrable en kit.',
    '{k} découpe {v} en deux à la tronçonneuse. Massacre au matsuri.',
    'Vroum vroum. {k} a transformé {v} en tartare.',
  ],
  fusil: [
    '{k} a tiré sur {v} à bout portant. La tête de {v} est partie en vacances.',
    'Boum. {k} vient de repeindre l’estrade avec {v}.',
    '{k} a un fusil, {v} avait un visage. Avait.',
  ],
  grenade: [
    '{k} a offert une grenade à {v}. Petit cadeau, gros effet.',
    'La grenade de {k} a éparpillé {v} aux quatre coins du matsuri.',
    '{k} et sa grenade ont fait de {v} un feu d’artifice. En avance pour le Nouvel An.',
  ],
  hache: [
    '{k} a poussé {v} sous la hache-pendule. Deux moitiés pour le prix d’une.',
  ],
  pics: [
    '{k} a plaqué {v} contre le mur de pics. Yakitori maison.',
  ],
  bambou: [
    '{k} a servi {v} au bambou. Écrasement garanti.',
  ],
  feu: [
    '{k} a fait griller {v}. Quelqu’un a des chamallows ?',
    'Barbecue offert par {k}, avec {v} comme brochette.',
  ],
  ebouillante: [
    '{k} a plongé {v} dans les sources bouillantes. Bon appétit.',
  ],
  noyade: [
    '{k} a jeté {v} à l’eau. Bon appétit les carpes.',
    '{k} offre {v} en sacrifice à la rivière. Les dieux apprécient.',
  ],
  trappe: [
    '{k} a tiré le levier. Adieu {v}, on t’aimait bien. Un peu.',
    '{k} a ouvert le plancher sous les pieds de {v}. Classe.',
  ],
};

const WIN = [
  'Il ne reste que {w} debout. Couvert du sang des autres, mais debout.',
  'Victoire pour {w} ! Les autres sont en morceaux, littéralement.',
  'Victoire de {w}. Pensez à nettoyer l’estrade.',
];

export const SUDDEN = 'Mort subite ! Tout s’accélère, priez pour vos âmes.';
export const NOBODY = 'Plus personne de vivant. Bravo, bande de génies.';

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

export function deathLine(cause: DeathCause, victim: string, killer: string | null): string {
  const tpl = killer ? pick(KILLED[cause]) : pick(ALONE[cause]);
  return tpl.replaceAll('{v}', victim).replaceAll('{k}', killer ?? '');
}

export function winLine(winner: string): string {
  return pick(WIN).replaceAll('{w}', winner);
}
