// The invite QR made by the lobby must be readable by the scanner library,
// and carry the same link the Share button sends (so a phone's own camera
// scanner opens the app too).
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { INVITE_PREFIX } from '../src/config.js';
import { b64urlEncode, b64urlDecode } from '../src/util.js';

const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const data = { v: 1, i: hex(32), k: hex(64), h: hex(64), n: 'Friday crew at Ann\'s', c: 1797785118 };
const base = 'https://example.github.io/bossrush/';
const link = base + '#/join/' + b64urlEncode(JSON.stringify(data));

const buf = await QRCode.toBuffer(link, { width: 280, margin: 2, errorCorrectionLevel: 'L' });
const png = PNG.sync.read(buf);
const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
assert.ok(code, 'QR decodes at 280px');
assert.equal(code.data, link, 'QR carries the share link verbatim');
assert.ok(code.data.startsWith(base + '#/join/'), 'QR is the URL the phone camera opens');

// The link decodes back to the invite text the joiner path expects.
const inviteText = INVITE_PREFIX + b64urlDecode(code.data.split('#/join/')[1]);
assert.deepEqual(JSON.parse(inviteText.slice(INVITE_PREFIX.length)), data);

console.log('qr: link of', link.length, 'chars → QR version', code.version, '— decodes correctly');
process.exit(0);
