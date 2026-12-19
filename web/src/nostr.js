import { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent } from 'nostr-tools/pure';
import * as nip19 from 'nostr-tools/nip19';
import * as nip44 from 'nostr-tools/nip44';
import { hexToBytes } from './util.js';

export function makeIdentity(sk) {
  const pk = getPublicKey(sk);
  return { sk, pk, npub: nip19.npubEncode(pk), nsec: nip19.nsecEncode(sk) };
}

export const newIdentity = () => makeIdentity(generateSecretKey());

export function parseSecret(input) {
  const s = input.trim();
  if (s.startsWith('nsec1')) {
    const d = nip19.decode(s);
    if (d.type !== 'nsec') throw new Error('Not an nsec key');
    return d.data;
  }
  if (/^[0-9a-fA-F]{64}$/.test(s)) return hexToBytes(s.toLowerCase());
  throw new Error('Enter an nsec1… key or a 64-character hex secret key.');
}

// Game events are encrypted with NIP-44 v2 using the game's shared secret
// (exchanged in person through the invite QR code) as the conversation key.
export const encryptWith = (plaintext, keyHex) => nip44.v2.encrypt(plaintext, hexToBytes(keyHex));
export const decryptWith = (payload, keyHex) => nip44.v2.decrypt(payload, hexToBytes(keyHex));

export const signEvent = (template, sk) => finalizeEvent(template, sk);

export function verify(ev) {
  try { return verifyEvent(ev); } catch { return false; }
}
