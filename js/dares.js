// The dares. {drink} becomes tea or coffee.
//
// Every one is gentle: the phone stays in a hand, screen up, between the waist
// and the chin. No more than two steps, one slow turn, and eyes stay open.
// `seated` is the same dare for somebody sitting down.

export const HOUSE_BLEND = [
  { id: 'house-1', text: 'Swap hands. Then swap back.', seconds: 10, level: 'easy' },
  { id: 'house-2', text: 'Stand up, then sit down as if the chair is brand new.', seconds: 12, level: 'easy',
    seated: 'Shuffle forward in your seat, then shuffle back.' },
  { id: 'house-3', text: 'Turn one full circle on the spot, slowly.', seconds: 15, level: 'medium',
    seated: 'Draw one big slow circle in the air with the cup.' },
  { id: 'house-4', text: 'Hold the cup at arm’s length and count down from ten.', seconds: 12, level: 'easy' },
  { id: 'house-5', text: 'Pat your head ten times with your free hand.', seconds: 10, level: 'easy' },
  { id: 'house-6', text: 'Shrug five times, as if nobody told you anything.', seconds: 10, level: 'easy' },
  { id: 'house-7', text: 'Wave as if you have spotted an old friend at the airport.', seconds: 10, level: 'easy' },
  { id: 'house-8', text: 'Take two steps forward, look round, then step back.', seconds: 12, level: 'medium',
    seated: 'Lean forward, look round, then sit back.' },
  { id: 'house-9', text: 'Bow to the person on your left.', seconds: 10, level: 'easy' },
  { id: 'house-10', text: 'Write your first name in the air with the cup.', seconds: 15, level: 'hard' },
  { id: 'house-11', text: 'Lift the cup to chin height, then down to waist height, twice.', seconds: 12, level: 'medium' },
  { id: 'house-12', text: 'Touch your nose, your shoulder and your knee with your free hand.', seconds: 10, level: 'medium' },
  { id: 'house-13', text: 'Look over each shoulder. Something is definitely behind you.', seconds: 10, level: 'medium' },
  { id: 'house-14', text: 'Swap hands three times while saying your full name.', seconds: 12, level: 'medium' },
  { id: 'house-15', text: 'March on the spot for ten steps, knees low, chin up.', seconds: 12, level: 'medium',
    seated: 'March your feet on the floor for ten steps.' },
  { id: 'house-16', text: 'Conduct an orchestra with your free hand. Finish big.', seconds: 12, level: 'medium' },
  { id: 'house-17', text: 'Have a long Monday-morning stretch with your free arm.', seconds: 10, level: 'easy' },
  { id: 'house-18', text: 'Answer an invisible phone and argue about parking.', seconds: 15, level: 'easy' },
  { id: 'house-19', text: 'Draw a square in the air with the cup. Sharp corners.', seconds: 12, level: 'hard' },
  { id: 'house-20', text: 'Rock from foot to foot as if you are on a ferry.', seconds: 12, level: 'medium',
    seated: 'Sway from side to side as if you are on a ferry.' },
  { id: 'house-21', text: 'Put on an invisible coat with one arm.', seconds: 15, level: 'medium' },
  { id: 'house-22', text: 'Fake three sneezes, each one bigger than the last.', seconds: 10, level: 'hard' },
  { id: 'house-23', text: 'Laugh like a villain until the ring runs out.', seconds: 10, level: 'medium' },
  { id: 'house-24', text: 'Point at everyone in the room and say their names.', seconds: 12, level: 'medium' },
];

// Five seconds each, for Quick Round.
export const QUICK = [
  { id: 'quick-1', text: 'Swap hands', seconds: 5 },
  { id: 'quick-2', text: 'Turn once', seconds: 5, seated: 'Look all round' },
  { id: 'quick-3', text: 'Stand, then sit', seconds: 5, seated: 'Lean in, lean out' },
  { id: 'quick-4', text: 'Salute', seconds: 5 },
  { id: 'quick-5', text: 'Tap both shoulders', seconds: 5 },
  { id: 'quick-6', text: 'Wave at everyone', seconds: 5 },
  { id: 'quick-7', text: 'Nod five times', seconds: 5 },
  { id: 'quick-8', text: 'One step out, one step back', seconds: 5, seated: 'Shuffle out, shuffle back' },
  { id: 'quick-9', text: 'Touch your knee', seconds: 5 },
  { id: 'quick-10', text: 'Raise it, lower it', seconds: 5 },
  { id: 'quick-11', text: 'Shrug three times', seconds: 5 },
  { id: 'quick-12', text: 'Look behind you', seconds: 5 },
  { id: 'quick-13', text: 'Point at the nearest window', seconds: 5 },
  { id: 'quick-14', text: 'Take a bow', seconds: 5 },
  { id: 'quick-15', text: 'Pat your head', seconds: 5 },
  { id: 'quick-16', text: 'Draw a circle with the cup', seconds: 5 },
  { id: 'quick-17', text: 'Tap your foot ten times', seconds: 5 },
  { id: 'quick-18', text: 'Fake a sneeze', seconds: 5 },
  { id: 'quick-19', text: 'High-five a neighbour', seconds: 5 },
  { id: 'quick-20', text: 'Blow on your {drink}', seconds: 5 },
  { id: 'quick-21', text: 'Arm out, arm in', seconds: 5 },
  { id: 'quick-22', text: 'Lean left, lean right', seconds: 5 },
  { id: 'quick-23', text: 'Flap your free arm', seconds: 5 },
  { id: 'quick-24', text: 'Roll your shoulders', seconds: 5 },
];

// The words a player sees and hears.
export const wording = (dare, { drink = 'tea', seated = false } = {}) =>
  ((seated && dare.seated) || dare.text).replaceAll('{drink}', drink);
