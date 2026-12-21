import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { cleanAddress, reverseGeocode } from './reverse-geocoding.ts';

test('names a nearby place without changing the requested point', async () => {
  const point = { lat: 23.78032, lng: 90.4168 };
  const result = await reverseGeocode(point, 'en');
  assert.equal(result.source, 'geonames');
  assert.match(result.address ?? '', /Gulshan/i);
  assert.deepEqual(point, { lat: 23.78032, lng: 90.4168 });
});

test('handles unrecognized locations and limits suggested addresses', async () => {
  assert.deepEqual(await reverseGeocode({ lat: 20.56, lng: 88.01 }, 'en'), { address: null, source: null });
  assert.equal(cleanAddress('  Gulshan  \n Circle   1  '), 'Gulshan Circle 1');
  assert.ok((cleanAddress('Long address, '.repeat(15))?.length ?? 0) <= 120);
});

test('uses LocationIQ street details and falls back when the provider fails', async (t) => {
  const originalToken = process.env.LOCATIONIQ_ACCESS_TOKEN;
  process.env.LOCATIONIQ_ACCESS_TOKEN = 'test-token';
  t.after(() => {
    if (originalToken === undefined) delete process.env.LOCATIONIQ_ACCESS_TOKEN;
    else process.env.LOCATIONIQ_ACCESS_TOKEN = originalToken;
  });
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ address: { house_number: '12', road: 'Road 5', neighbourhood: 'Gulshan' } }),
  );
  const point = { lat: 23.78032, lng: 90.4168 };
  assert.deepEqual(await reverseGeocode(point, 'en'), {
    address: '12, Road 5, Gulshan',
    source: 'provider',
  });
  const url = request.mock.calls[0].arguments[0];
  assert.equal(url.hostname, 'eu1.locationiq.com');
  assert.equal(url.searchParams.get('key'), 'test-token');
  assert.equal(url.searchParams.get('format'), 'json');
  request.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  assert.equal((await reverseGeocode(point, 'en')).source, 'geonames');
});
