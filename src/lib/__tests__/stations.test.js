import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATTERPORT_BASE, SITE_URL, stationLink, tourUrl, rememberScan, takePendingScan, scanTokenFrom } from '../stations.js';
import { whatsappLink } from '../operations.js';

test('tourUrl keeps ss and sr parameters and falls back to the model start', () => {
  const s = { tour_url: 'https://my.matterport.com/show/?m=AbQNVxxUzHQ&ss=42&sr=-.3,1.2&qs=1' };
  const u = new URL(tourUrl(s));
  assert.equal(u.origin + u.pathname, 'https://my.matterport.com/show/');
  assert.equal(u.searchParams.get('m'), 'AbQNVxxUzHQ');
  assert.equal(u.searchParams.get('ss'), '42');
  assert.equal(u.searchParams.get('sr'), '-.3,1.2');
  assert.equal(u.searchParams.get('play'), '1');
  assert.equal(u.searchParams.get('qs'), null, 'only known parameters are kept');
  assert.equal(tourUrl({ tour_url: null }), MATTERPORT_BASE);
  assert.equal(tourUrl({ tour_url: 'https://evil.example/show/?m=AbQNVxxUzHQ&ss=1' }), MATTERPORT_BASE, 'other hosts are ignored');
  assert.equal(tourUrl({ tour_url: 'not a url' }), MATTERPORT_BASE);
});

test('whatsappLink strips non-digits and encodes Arabic text', () => {
  assert.equal(whatsappLink('+962 7 9123-4567', 'طلب استلام'), 'https://wa.me/962791234567?text=%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B3%D8%AA%D9%84%D8%A7%D9%85');
  assert.equal(whatsappLink('', 'x'), 'https://wa.me/?text=x', 'no number: WhatsApp asks whom to send to');
});

test('pending scan is remembered and taken once', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  rememberScan('zujdemo-entrance', store, 1000);
  assert.equal(takePendingScan(store, 1000 + 5 * 60_000), 'zujdemo-entrance');
  assert.equal(takePendingScan(store, 1000), null, 'taken once');
  rememberScan('old', store, 0);
  assert.equal(takePendingScan(store, 16 * 60_000), null, 'older than 15 minutes is dropped');
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} };
  rememberScan('x', broken);
  assert.equal(takePendingScan(broken), null);
});

test('scanTokenFrom reads ?s= and rejects odd tokens', () => {
  assert.equal(scanTokenFrom('?s=zujdemo-entrance'), 'zujdemo-entrance');
  assert.equal(scanTokenFrom('?s=a1b2c3d4e5f6a1b2c3d4e5f6&lang=en'), 'a1b2c3d4e5f6a1b2c3d4e5f6');
  assert.equal(scanTokenFrom('?s=<script>'), null);
  assert.equal(scanTokenFrom(''), null);
});

test('a station link always points at the live site and works for QR codes and NFC tags alike', () => {
  assert.equal(stationLink('zujdemo-entrance'), `${SITE_URL}/?s=zujdemo-entrance`);
  const nfc = stationLink('zujdemo-entrance', 'nfc');
  assert.equal(new URL(nfc).searchParams.get('via'), 'nfc');
  assert.equal(scanTokenFrom(new URL(nfc).search), 'zujdemo-entrance', 'the tag opens the same station');
});
