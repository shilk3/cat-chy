/**
 * Keeps leaderboard names kid-friendly: 1–12 letters, digits and spaces, and
 * nothing that reads as rude once common letter swaps are undone ("sh1t") and
 * stretched letters squashed ("fuuuck").
 *
 * Strong words are blocked anywhere in a name. Short words that hide inside
 * ordinary ones ("ass" in "class", "hell" in "hello") are blocked only as a
 * whole word. No filter is perfect: remove anything that slips through with
 *   DELETE FROM daily_times WHERE name = '...';
 */
const ANYWHERE = [
  'fuck', 'fuk', 'shit', 'bitch', 'cunt', 'pussy', 'penis', 'vagina', 'porn', 'slut', 'whore',
  'rape', 'pedo', 'nazi', 'hitler', 'nigg', 'faggot', 'retard', 'dildo', 'jizz', 'wank', 'twat',
  'bastard', 'bollock', 'asshole', 'dickhead', 'suicide', 'horny', 'nude', 'naked', 'boob',
];
const WHOLE_WORD = [
  'ass', 'arse', 'tit', 'tits', 'cum', 'hoe', 'pee', 'poop', 'fart', 'sex', 'anal', 'anus', 'butt',
  'balls', 'piss', 'dick', 'cock', 'prick', 'crap', 'damn', 'hell', 'kill', 'die', 'kkk', 'kys',
  'wtf', 'stfu', 'gtfo', 'fck', 'sht', 'thot', 'milf', 'spic', 'chink', 'kike', 'dyke', 'fag',
  'meth', 'weed', 'drug', 'drugs', 'tranny', 'nipple',
];

const SWAPS: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g',
};

const squash = (s: string) => s.replace(/(.)\1+/g, '$1');

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9 ]{1,12}$/.test(name)) return null;
  const words = name
    .toLowerCase()
    .replace(/[0-9]/g, (c) => SWAPS[c] ?? ' ')
    .split(' ')
    .filter(Boolean);
  const joined = words.join('');
  for (const w of ANYWHERE) {
    if (joined.includes(w) || squash(joined).includes(squash(w))) return null;
  }
  for (const word of words) {
    if (WHOLE_WORD.includes(word) || WHOLE_WORD.includes(squash(word))) return null;
  }
  return name;
}
