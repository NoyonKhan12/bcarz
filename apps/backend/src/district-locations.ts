import { bangladeshPlaces } from './bangladesh-places.ts';

// The source column preserves the district names in the bundled GeoNames extract.
const districtNames: readonly (readonly [source: string, bn: string, en?: string])[] = [
  ['Bagerhat', 'বাগেরহাট'], ['Bandarban', 'বান্দরবান'], ['Barguna', 'বরগুনা'], ['Barisal', 'বরিশাল', 'Barishal'],
  ['Bhola', 'ভোলা'], ['Bogra', 'বগুড়া', 'Bogura'], ['Brahmanbaria', 'ব্রাহ্মণবাড়িয়া'], ['Chandpur', 'চাঁদপুর'],
  ['Chapai Nababganj', 'চাঁপাইনবাবগঞ্জ', 'Chapainawabganj'], ['Chittagong', 'চট্টগ্রাম', 'Chattogram'],
  ['Chuadanga', 'চুয়াডাঙ্গা'], ["Cox's Bazar", 'কক্সবাজার'], ['Cumilla', 'কুমিল্লা'], ['Dhaka', 'ঢাকা'],
  ['Dinajpur', 'দিনাজপুর'], ['Faridpur', 'ফরিদপুর'], ['Feni', 'ফেনী'], ['Gaibandha', 'গাইবান্ধা'],
  ['Gazipur', 'গাজীপুর'], ['Gopalganj', 'গোপালগঞ্জ'], ['Habiganj', 'হবিগঞ্জ'], ['Jamalpur', 'জামালপুর'],
  ['Jessore', 'যশোর', 'Jashore'], ['Jhalokati', 'ঝালকাঠি', 'Jhalakathi'], ['Jhenaidah', 'ঝিনাইদহ'],
  ['Joypurhat', 'জয়পুরহাট'], ['Khagrachhari', 'খাগড়াছড়ি'], ['Khulna', 'খুলনা'], ['Kishoregonj', 'কিশোরগঞ্জ', 'Kishoreganj'],
  ['Kurigram', 'কুড়িগ্রাম'], ['Kushtia', 'কুষ্টিয়া'], ['Lakshmipur', 'লক্ষ্মীপুর'], ['Lalmonirhat District', 'লালমনিরহাট', 'Lalmonirhat'],
  ['Madaripur', 'মাদারীপুর'], ['Magura', 'মাগুরা'], ['Manikganj', 'মানিকগঞ্জ'], ['Maulvibazar', 'মৌলভীবাজার', 'Moulvibazar'],
  ['Meherpur', 'মেহেরপুর'], ['Munshiganj', 'মুন্সীগঞ্জ'], ['Mymensingh', 'ময়মনসিংহ'], ['Naogaon', 'নওগাঁ'],
  ['Narail', 'নড়াইল'], ['Narayanganj', 'নারায়ণগঞ্জ'], ['Narsingdi', 'নরসিংদী'], ['Natore', 'নাটোর'],
  ['Netrakona', 'নেত্রকোণা', 'Netrokona'], ['Nilphamari Zila', 'নীলফামারী', 'Nilphamari'], ['Noakhali', 'নোয়াখালী'],
  ['Pabna', 'পাবনা'], ['Panchagarh', 'পঞ্চগড়'], ['Patuakhali', 'পটুয়াখালী'], ['Pirojpur', 'পিরোজপুর'],
  ['Rajbari', 'রাজবাড়ী'], ['Rajshahi', 'রাজশাহী'], ['Rangamati', 'রাঙ্গামাটি'], ['Rangpur', 'রংপুর'],
  ['Satkhira', 'সাতক্ষীরা'], ['Shariatpur', 'শরীয়তপুর'], ['Sherpur', 'শেরপুর'], ['Sirajganj', 'সিরাজগঞ্জ'],
  ['Sunamganj', 'সুনামগঞ্জ'], ['Sylhet', 'সিলেট'], ['Tangail', 'টাঙ্গাইল'], ['Thakurgaon', 'ঠাকুরগাঁও'],
];

export type DistrictRegion = { id: string; en: string; bn: string; center?: readonly [number, number] };

function withoutLatinAccents(value: string) {
  return value.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC');
}

export function districtLocationKey(value: string) {
  return withoutLatinAccents(value)
    .toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

const placesByDistrict = new Map<string, typeof bangladeshPlaces>();
for (const place of bangladeshPlaces) {
  if (!place.district) continue;
  const places = placesByDistrict.get(place.district);
  if (places) places.push(place);
  else placesByDistrict.set(place.district, [place]);
}

const directory = new Map(districtNames.map(([source, bn, en = source]) => {
  const id = districtLocationKey(en).replaceAll(' ', '-');
  const places = placesByDistrict.get(source) ?? [];
  const latitudes = places.map(place => place.lat);
  const longitudes = places.map(place => place.lng);
  const center = [
    latitudes.reduce((sum, lat) => sum + lat, 0) / places.length,
    longitudes.reduce((sum, lng) => sum + lng, 0) / places.length,
  ] as const;
  // The envelope guides map selection. It is not an official district boundary.
  const bounds = [Math.min(...latitudes) - .03, Math.min(...longitudes) - .03,
    Math.max(...latitudes) + .03, Math.max(...longitudes) + .03] as const;
  return [id, { id, en, bn, mapZone: 'district-' + id, center, bounds, places }] as const;
}));

export const districts = [...directory.values()].map(({ id, en, bn, mapZone }) => ({ id, en, bn, mapZone }));
export const districtIds = districts.map(district => district.id);
export const districtMapZones = Object.fromEntries([...directory.values()].map(({ mapZone, center, bounds }) =>
  [mapZone, { center, bounds, zoom: 11 }]));

const indexedRegions = new Map<string, DistrictRegion[]>();

export function localitiesForDistrict(id: string): DistrictRegion[] | undefined {
  const district = directory.get(id);
  if (!district) return;
  const cached = indexedRegions.get(id);
  if (cached) return cached;
  const regions = new Map<string, DistrictRegion>();
  for (const place of district.places) {
    const name = districtLocationKey(place.name);
    if (!name) continue;
    const existing = regions.get(name);
    if (existing) {
      if (existing.bn === existing.en && place.bangla) existing.bn = place.bangla;
      // Identical names can refer to distant settlements. Use the district view for those choices.
      if (existing.center && (Math.abs(existing.center[0] - place.lat) > .025 ||
          Math.abs(existing.center[1] - place.lng) > .025)) delete existing.center;
      continue;
    }
    const en = withoutLatinAccents(place.name);
    regions.set(name, { id: 'place-' + name.replaceAll(' ', '-'), en, bn: place.bangla || en,
      center: [place.lat, place.lng] });
  }
  const options = [...regions.values()].sort((a, b) => a.en.localeCompare(b.en, 'en', { numeric: true }));
  options.push({ id: 'other-' + id, en: 'Other area in ' + district.en, bn: district.bn + ' জেলার অন্যান্য এলাকা' });
  indexedRegions.set(id, options);
  return options;
}
