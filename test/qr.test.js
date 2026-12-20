// The invite QR made by the lobby must be readable by the scanner library.
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { INVITE_PREFIX } from '../src/config.js';

const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const invite = INVITE_PREFIX + JSON.stringify({ v: 1, i: hex(32), k: hex(64), h: hex(64), n: 'Friday crew at Ann\'s', c: 1797785118 });
const buf = await QRCode.toBuffer(invite, { width: 280, margin: 2, errorCorrectionLevel: 'L' });
const png = PNG.sync.read(buf);
const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
assert.equal(code && code.data, invite);
console.log('qr: invite of', invite.length, 'chars → QR version', code.version, '— decodes correctly');
