// The awards on the receipt. Each is given only when somebody earned it, in the order
// that they are printed. If there are too many, the last one gives way.

import { AWARDS } from './rules.js';

// A record stands until somebody beats it.
const record = (list) => list.reduce((most, one) => (one.ml > (most?.ml ?? 0) ? one : most), null);

export function awardsFor({ standings, rounds, handovers, slops }) {
  const given = [];
  const give = (kind, players, ml = null) => given.push({ kind, players, ml });

  // The lowest total. When a crowd shares it, nobody stands out.
  const steadiest = standings.filter((player) => player.total === standings[0].total);
  const standsOut = steadiest.length <= AWARDS.shared;
  if (standsOut) give('steadiest', steadiest);

  const handover = record(handovers);
  if (handover) give('handover', [handover.giver, handover.taker], handover.ml);

  const slop = record(slops);
  if (slop) give('slop', [slop.player], slop.ml);

  // Anyone who lost nothing in a whole round, unless that was everybody. In a game of
  // one round, the steadiest hands have already said it.
  const dry = standings.filter((player) => player.dry);
  if (dry.length && dry.length < standings.length && !(rounds === 1 && standsOut)) give('dry', dry);

  return given.slice(0, AWARDS.most);
}
