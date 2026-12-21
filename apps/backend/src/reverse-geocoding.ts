import { bangladeshPlaces } from './bangladesh-places.ts';

type Point = { lat: number; lng: number };
type Language = 'en' | 'bn';
type Place = Point & { name: string; bangla: string; district: string; districtBangla: string };
export type AddressMatch = { address: string | null; source: 'geonames' | 'provider' | null };

const cellSize = 0.04;
const maxDistanceKm = 4;
const cells = new Map<string, Place[]>();

for (const place of bangladeshPlaces) {
  const key = cellKey(place);
  const nearby = cells.get(key);
  if (nearby) nearby.push(place);
  else cells.set(key, [place]);
}

function cellKey(point: Point) {
  return Math.floor(point.lat / cellSize) + ':' + Math.floor(point.lng / cellSize);
}

function nearbyPlace(point: Point, language: Language): string | null {
  const latCell = Math.floor(point.lat / cellSize);
  const lngCell = Math.floor(point.lng / cellSize);
  const lngKm = 111.32 * Math.cos(point.lat * Math.PI / 180);
  let closest: Place | undefined;
  let squaredDistance = maxDistanceKm ** 2;

  for (let lat = latCell - 2; lat <= latCell + 2; lat++) {
    for (let lng = lngCell - 2; lng <= lngCell + 2; lng++) {
      for (const place of cells.get(lat + ':' + lng) ?? []) {
        const distance = ((place.lat - point.lat) * 111.32) ** 2 + ((place.lng - point.lng) * lngKm) ** 2;
        if (distance < squaredDistance) {
          closest = place;
          squaredDistance = distance;
        }
      }
    }
  }

  if (!closest) return null;
  const name = language === 'bn' && closest.bangla ? closest.bangla : closest.name;
  const district = language === 'bn' && closest.districtBangla ? closest.districtBangla : closest.district;
  return district && district.toLowerCase() !== name.toLowerCase() ? name + ', ' + district : name;
}

export function cleanAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length < 3) return null;
  if (cleaned.length <= 120) return cleaned;
  const leading = cleaned.slice(0, 120);
  const lastSeparator = leading.lastIndexOf(',');
  return lastSeparator >= 12 ? leading.slice(0, lastSeparator).trim() : leading.trim();
}

export async function reverseGeocode(point: Point, language: Language): Promise<AddressMatch> {
  const locationIqToken = process.env.LOCATIONIQ_ACCESS_TOKEN?.trim();
  const endpoint = locationIqToken
    ? 'https://eu1.locationiq.com/v1/reverse'
    : process.env.REVERSE_GEOCODER_URL;
  if (endpoint) {
    try {
      const url = new URL(endpoint);
      url.searchParams.set('lat', String(point.lat));
      url.searchParams.set('lon', String(point.lng));
      url.searchParams.set('format', locationIqToken ? 'json' : 'jsonv2');
      url.searchParams.set('addressdetails', locationIqToken ? '1' : '0');
      if (locationIqToken) {
        url.searchParams.set('key', locationIqToken);
        url.searchParams.set('normalizeaddress', '1');
      }
      url.searchParams.set('accept-language', language);
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(2500),
      });
      if (response.ok) {
        const payload = await response.json();
        const parts = payload?.address;
        const street = [parts?.house_number, parts?.road].filter(Boolean).join(', ');
        const address = (locationIqToken && parts?.road
          ? cleanAddress(street + (parts.neighbourhood ? ', ' + parts.neighbourhood : ''))
          : null) ?? cleanAddress(payload?.display_name);
        if (address) return { address, source: 'provider' };
      }
    } catch {
      // Local data remains available during provider timeouts or outages.
    }
  }
  const address = cleanAddress(nearbyPlace(point, language));
  return { address, source: address ? 'geonames' : null };
}
