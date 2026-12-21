import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { airportDetails, airportDirectory, cityRegion, cityRegions, districtRegions, isAirportTransfer, mapZones, tripLocation } from './trip-locations.ts';
import { districts } from './district-locations.ts';

test('serves locality choices and a map zone for every Bangladesh district', () => {
  assert.equal(districts.length, 64);
  for (const district of districts) {
    const regions = districtRegions(district.id);
    assert.ok(regions && regions.length >= 50, district.en);
    assert.equal(new Set(regions.map(region => region.id)).size, regions.length);
    assert.ok(regions.some(region => region.id === 'other-' + district.id));
    const [lat, lng] = mapZones[district.mapZone].center;
    assert.ok(tripLocation({ address: district.en, pin: { lat, lng } }, district.mapZone));
  }
  assert.ok(districtRegions('dhaka')?.some(region => region.id === 'uttara-sector-12'));
  assert.ok(districtRegions('gazipur')?.some(region => region.en === 'Tongi'));
  assert.ok(districtRegions('narayanganj')?.some(region => region.en === 'Sonargaon'));
  const kasiani = districtRegions('gopalganj')?.find(region => region.id === 'place-kasiani');
  assert.equal(kasiani?.en, 'Kasiani');
  assert.equal(kasiani?.bn, 'Kasiani');
  assert.equal(districtRegions('chattogram')?.find(region => region.id === 'place-sitakunda')?.bn, 'সীতাকুণ্ড');
  assert.ok(isAirportTransfer('airport-zyl', 'sylhet'));
  assert.equal(districtRegions('not-a-district'), undefined);
});

test('supports both airport transfer directions and distinguishes airports by zone', () => {
  const districtIds = new Set(districts.map(district => district.id));
  assert.equal(airportDirectory.find(airport => airport.zone === 'airport')?.district, 'dhaka');
  assert.equal(airportDirectory.find(airport => airport.code === 'CXB')?.district, 'coxs-bazar');
  assert.equal(airportDirectory.find(airport => airport.code === 'SPD')?.district, 'nilphamari');
  assert.equal(airportDirectory.length, new Set(airportDirectory.map(airport => airport.zone)).size);
  for (const { zone, district } of airportDirectory) {
    assert.ok(districtIds.has(district));
    const airport = airportDetails(zone);
    assert.ok(airport?.en && airport.bn && airport.code);
    assert.ok(isAirportTransfer(zone, 'dhaka'));
    assert.ok(isAirportTransfer('dhaka', zone));
    const [lat, lng] = mapZones[zone].center;
    assert.ok(tripLocation({ address: airport.en, pin: { lat, lng } }, zone));
  }
  assert.equal(isAirportTransfer('airport', 'airport-cgp'), false);
  assert.equal(isAirportTransfer('dhaka', 'savar'), false);
  assert.equal(isAirportTransfer('airport-unknown', 'dhaka'), false);
  assert.equal(airportDetails('__proto__'), undefined);
});

test('accepts a typed location with or without a map pin', () => {
  assert.deepEqual(tripLocation({ address: '  Terminal 1  ' }, 'airport'), { address: 'Terminal 1' });
  const point = { address: 'Terminal 1', pin: { lat: 23.8486, lng: 90.4054 } };
  assert.deepEqual(tripLocation(point, 'airport'), point);
});

test('rejects invalid addresses and pins outside the chosen zone', () => {
  assert.equal(tripLocation({ address: '   ' }, 'dhaka'), undefined);
  assert.equal(tripLocation({ address: 'Somewhere', pin: { lat: 23.8486, lng: 90.4054 } }, 'savar'), undefined);
  assert.equal(tripLocation({ address: 'Somewhere', pin: { lat: NaN, lng: 90.4054 } }, 'airport'), undefined);
  assert.equal(tripLocation({ address: 'Somewhere' }, '__proto__'), undefined);
});

test('Dhaka City package regions map to a fare zone and usable map point', () => {
  assert.ok(cityRegions.length > 60);
  for (const id of ['mirpur', 'uttara', 'dhanmondi', 'gulshan', 'savar']) {
    const region = cityRegion(id);
    assert.ok(region);
    const [lat, lng] = mapZones[region.mapZone].center;
    assert.ok(tripLocation({ address: 'Street address', pin: { lat, lng } }, region.mapZone));
  }
  assert.equal(cityRegion('savar')?.zone, 'savar');
  assert.equal(tripLocation({ address: 'Wrong side of town', pin: { lat: 23.78971, lng: 90.41043 } }, 'city-savar'), undefined);
});
