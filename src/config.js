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

// Every event carries a NIP-40 expiration this many days after it was made, so
// relays may delete it afterwards. Your phone keeps its own copy regardless.
export const EXPIRY_DAYS = 90;

// After a won game has been quiet this long, each player's app asks relays to
// delete that player's events for it (NIP-09).
export const CLEANUP_AFTER_WIN_DAYS = 14;
export const PARTY_SIZE = 3;
