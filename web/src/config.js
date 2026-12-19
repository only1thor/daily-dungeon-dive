// Nostr event kind for all game events (regular, stored by relays).
export const KIND = 4762;

// Common open relays. Players' clients use the union of their own list and the
// list carried in each game's invite, so everyone in a game shares relays.
export const DEFAULT_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://nostr.mom',
  'wss://relay.snort.social',
];

export const INVITE_PREFIX = 'bossrush:';
export const PARTY_SIZE = 3;
