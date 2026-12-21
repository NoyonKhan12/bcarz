import { districtIds, districtLocationKey, districtMapZones, localitiesForDistrict } from './district-locations.ts';
import type { DistrictRegion } from './district-locations.ts';

type RegionRow = readonly [id: string, en: string, bn: string, lat: number, lng: number];

const dhakaRegions: readonly RegionRow[] = [
  ['abdullahpur', 'Abdullahpur', 'আব্দুল্লাহপুর', 23.87732, 90.39848],
  ['adabor', 'Adabor', 'আদাবর', 23.774, 90.354],
  ['aftabnagar', 'Aftabnagar', 'আফতাবনগর', 23.761, 90.448],
  ['agargaon', 'Agargaon', 'আগারগাঁও', 23.777, 90.380],
  ['airport', 'Airport area', 'বিমানবন্দর এলাকা', 23.8486, 90.4054],
  ['azimpur', 'Azimpur', 'আজিমপুর', 23.726, 90.386],
  ['badda', 'Badda', 'বাড্ডা', 23.784, 90.426],
  ['banani', 'Banani', 'বনানী', 23.79142, 90.40491],
  ['banani-dohs', 'Banani DOHS', 'বনানী ডিওএইচএস', 23.79269, 90.39921],
  ['banani-graveyard', 'Banani Graveyard', 'বনানী কবরস্থান', 23.79989, 90.40518],
  ['banasree', 'Banasree', 'বনশ্রী', 23.760, 90.434],
  ['banglabazar', 'Banglabazar', 'বাংলাবাজার', 23.70709, 90.41177],
  ['bangshal', 'Bangshal', 'বংশাল', 23.71558, 90.40628],
  ['baridhara', 'Baridhara', 'বারিধারা', 23.80254, 90.42117],
  ['baridhara-dohs', 'Baridhara DOHS', 'বারিধারা ডিওএইচএস', 23.81293, 90.41272],
  ['basabo', 'Basabo', 'বাসাবো', 23.74071, 90.42963],
  ['bashundhara', 'Bashundhara R/A', 'বসুন্ধরা আবাসিক এলাকা', 23.820, 90.448],
  ['beraid', 'Beraid', 'বেরাইদ', 23.80126, 90.47785],
  ['bhashantek', 'Bhashantek', 'ভাসানটেক', 23.817, 90.389],
  ['bisil', 'Bisil', 'বিসিল', 23.80284, 90.34594],
  ['cantonment', 'Cantonment', 'ক্যান্টনমেন্ট', 23.816, 90.411],
  ['chawkbazar', 'Chawkbazar', 'চকবাজার', 23.715, 90.396],
  ['dakshingaon', 'Dakshingaon', 'দক্ষিণগাঁও', 23.74010, 90.44692],
  ['dakshinkhan', 'Dakshinkhan', 'দক্ষিণখান', 23.863, 90.430],
  ['dania', 'Dania', 'দনিয়া', 23.70142, 90.44567],
  ['darussalam', 'Darussalam', 'দারুস সালাম', 23.787, 90.345],
  ['dayaganj', 'Dayaganj', 'দয়াগঞ্জ', 23.71111, 90.42798],
  ['demra', 'Demra', 'ডেমরা', 23.710, 90.482],
  ['dhanmondi', 'Dhanmondi', 'ধানমন্ডি', 23.742, 90.369],
  ['dhaur', 'Dhaur', 'ধউর', 23.89018, 90.37253],
  ['diabari', 'Diabari (Uttara)', 'দিয়াবাড়ি (উত্তরা)', 23.87166, 90.36722],
  ['duaripara', 'Duaripara', 'দুয়ারীপাড়া', 23.82697, 90.36113],
  ['dumni', 'Dumni', 'ডুমনি', 23.83336, 90.46709],
  ['ecb-chattar', 'ECB Chattar', 'ইসিবি চত্বর', 23.82257, 90.39344],
  ['enayetganj', 'Enayetganj', 'এনায়েতগঞ্জ', 23.72563, 90.37223],
  ['farmgate', 'Farmgate', 'ফার্মগেট', 23.758, 90.390],
  ['faydabad', 'Faydabad', 'ফায়দাবাদ', 23.87472, 90.41167],
  ['gandaria', 'Gandaria', 'গেন্ডারিয়া', 23.702, 90.432],
  ['gazmahal', 'Gazmahal', 'গজমহল', 23.73377, 90.36566],
  ['goran', 'Goran', 'গোরান', 23.75027, 90.43413],
  ['green-model-town', 'Green Model Town', 'গ্রিন মডেল টাউন', 23.72830, 90.45180],
  ['gulshan', 'Gulshan', 'গুলশান', 23.78971, 90.41043],
  ['gulshan-1', 'Gulshan 1', 'গুলশান ১', 23.78032, 90.41680],
  ['gulshan-2', 'Gulshan 2', 'গুলশান ২', 23.79481, 90.41427],
  ['hazaribagh', 'Hazaribagh', 'হাজারীবাগ', 23.731, 90.369],
  ['ibrahimpur', 'Ibrahimpur', 'ইব্রাহিমপুর', 23.79698, 90.37987],
  ['jafrabad', 'Jafrabad', 'জাফরাবাদ', 23.75104, 90.36468],
  ['jatrabari', 'Jatrabari', 'যাত্রাবাড়ী', 23.709, 90.434],
  ['joar-sahara', 'Joar Sahara', 'জোয়ার সাহারা', 23.81853, 90.42126],
  ['jurain', 'Jurain', 'জুরাইন', 23.69474, 90.43889],
  ['kadamtali', 'Kadamtali', 'কদমতলী', 23.678, 90.463],
  ['kafrul', 'Kafrul', 'কাফরুল', 23.78822, 90.37359],
  ['kajla', 'Kajla', 'কাজলা', 23.70552, 90.45284],
  ['kakoli', 'Kakoli', 'কাকলী', 23.79432, 90.40145],
  ['kakrail', 'Kakrail', 'কাকরাইল', 23.73333, 90.40000],
  ['kalabagan', 'Kalabagan', 'কলাবাগান', 23.747, 90.380],
  ['kalshi', 'Kalshi', 'কালশী', 23.82108, 90.37350],
  ['kalyanpur', 'Kalyanpur', 'কল্যাণপুর', 23.78134, 90.35697],
  ['kamalapur', 'Kamalapur', 'কমলাপুর', 23.73723, 90.42533],
  ['kamarpara', 'Kamarpara', 'কামারপাড়া', 23.88793, 90.38913],
  ['kamrangirchar', 'Kamrangirchar', 'কামরাঙ্গীরচর', 23.713, 90.366],
  ['karwan-bazar', 'Karwan Bazar', 'কারওয়ান বাজার', 23.751, 90.393],
  ['katasur', 'Katasur', 'কাটাসুর', 23.75992, 90.35632],
  ['kazipara', 'Kazipara', 'কাজীপাড়া', 23.79925, 90.37260],
  ['khilgaon', 'Khilgaon', 'খিলগাঁও', 23.74555, 90.42082],
  ['khilkhet', 'Khilkhet', 'খিলক্ষেত', 23.833, 90.423],
  ['kochukhet', 'Kochukhet', 'কচুক্ষেত', 23.79602, 90.38911],
  ['kotwali', 'Kotwali', 'কোতোয়ালী', 23.706, 90.412],
  ['kuril', 'Kuril', 'কুড়িল', 23.81814, 90.42213],
  ['lalbagh', 'Lalbagh', 'লালবাগ', 23.71739, 90.38787],
  ['malibagh', 'Malibagh', 'মালিবাগ', 23.747, 90.414],
  ['manda', 'Manda', 'মান্ডা', 23.72968, 90.43938],
  ['manik-nagar', 'Manik Nagar', 'মানিকনগর', 23.72622, 90.43668],
  ['matikata', 'Matikata', 'মাটিকাটা', 23.81838, 90.39526],
  ['matuail', 'Matuail', 'মাতুয়াইল', 23.71211, 90.45983],
  ['meradia', 'Meradia', 'মেরাদিয়া', 23.75040, 90.43964],
  ['mirpur', 'Mirpur', 'মিরপুর', 23.80931, 90.36093],
  ['mirpur-1', 'Mirpur 1', 'মিরপুর ১', 23.79817, 90.35312],
  ['mirpur-10', 'Mirpur 10', 'মিরপুর ১০', 23.81041, 90.37146],
  ['mirpur-11', 'Mirpur 11', 'মিরপুর ১১', 23.81735, 90.36784],
  ['mirpur-12', 'Mirpur 12', 'মিরপুর ১২', 23.82538, 90.36972],
  ['mirpur-13', 'Mirpur 13', 'মিরপুর ১৩', 23.80779, 90.38006],
  ['mirpur-14', 'Mirpur 14', 'মিরপুর ১৪', 23.79884, 90.38471],
  ['mirpur-15', 'Mirpur 15', 'মিরপুর ১৫', 23.80554, 90.38321],
  ['mirpur-2', 'Mirpur 2', 'মিরপুর ২', 23.80504, 90.35853],
  ['mirpur-6', 'Mirpur 6', 'মিরপুর ৬', 23.81374, 90.35951],
  ['mirpur-7', 'Mirpur 7', 'মিরপুর ৭', 23.81834, 90.36306],
  ['mirpur-dohs', 'Mirpur DOHS', 'মিরপুর ডিওএইচএস', 23.83792, 90.37554],
  ['moghbazar', 'Moghbazar', 'মগবাজার', 23.75996, 90.41602],
  ['mohakhali', 'Mohakhali', 'মহাখালী', 23.778, 90.402],
  ['mohakhali-dohs', 'Mohakhali DOHS', 'মহাখালী ডিওএইচএস', 23.78093, 90.39493],
  ['mohammadpur', 'Mohammadpur', 'মোহাম্মদপুর', 23.76590, 90.35851],
  ['motijheel', 'Motijheel', 'মতিঝিল', 23.72772, 90.41919],
  ['mugda', 'Mugda', 'মুগদা', 23.73169, 90.43473],
  ['nandipara', 'Nandipara', 'নন্দীপাড়া', 23.75122, 90.45146],
  ['narinda', 'Narinda', 'নারিন্দা', 23.71275, 90.41671],
  ['nasirabad', 'Nasirabad', 'নাসিরাবাদ', 23.76097, 90.46829],
  ['new-market', 'New Market', 'নিউ মার্কেট', 23.734, 90.385],
  ['niketan', 'Niketan', 'নিকেতন', 23.772, 90.412],
  ['nikunja', 'Nikunja', 'নিকুঞ্জ', 23.832, 90.419],
  ['notun-bazar', 'Notun Bazar', 'নতুন বাজার', 23.79829, 90.42397],
  ['paikpara', 'Paikpara', 'পাইকপাড়া', 23.78970, 90.36439],
  ['pallabi', 'Pallabi', 'পল্লবী', 23.825, 90.370],
  ['paltan', 'Paltan', 'পল্টন', 23.73625, 90.41426],
  ['paribagh', 'Paribagh', 'পরীবাগ', 23.74379, 90.39362],
  ['postagola', 'Postagola', 'পোস্তগোলা', 23.69232, 90.43057],
  ['rajabazar', 'Rajabazar', 'রাজাবাজার', 23.75255, 90.38579],
  ['rajarbagh', 'Rajarbagh', 'রাজারবাগ', 23.74100, 90.41538],
  ['ramna', 'Ramna', 'রমনা', 23.73333, 90.400],
  ['rampura', 'Rampura', 'রামপুরা', 23.76261, 90.42051],
  ['rupnagar', 'Rupnagar', 'রূপনগর', 23.825, 90.355],
  ['sabujbagh', 'Sabujbagh', 'সবুজবাগ', 23.739, 90.433],
  ['sadarghat', 'Sadarghat', 'সদরঘাট', 23.704, 90.413],
  ['satarkul', 'Satarkul', 'সাতারকুল', 23.78772, 90.44591],
  ['segunbagicha', 'Segunbagicha', 'সেগুনবাগিচা', 23.73138, 90.40649],
  ['senpara-parbata', 'Senpara Parbata', 'সেনপাড়া পর্বতা', 23.80503, 90.36883],
  ['shagufta', 'Shagufta', 'শাগুফতা', 23.83424, 90.37740],
  ['shah-ali', 'Shah Ali', 'শাহ আলী', 23.804, 90.349],
  ['shahbagh', 'Shahbagh', 'শাহবাগ', 23.738, 90.400],
  ['shahjadpur', 'Shahjadpur', 'শাহজাদপুর', 23.79191, 90.42498],
  ['shahjahanpur', 'Shahjahanpur', 'শাহজাহানপুর', 23.736, 90.423],
  ['sher-e-bangla-nagar', 'Sher-e-Bangla Nagar', 'শেরেবাংলা নগর', 23.772, 90.379],
  ['shewrapara', 'Shewrapara', 'শেওড়াপাড়া', 23.79243, 90.37517],
  ['shyamoli', 'Shyamoli', 'শ্যামলী', 23.77438, 90.36538],
  ['shyampur', 'Shyampur', 'শ্যামপুর', 23.68501, 90.44649],
  ['sukrabad', 'Sukrabad', 'শুক্রাবাদ', 23.75038, 90.37975],
  ['sultanganj', 'Sultanganj', 'সুলতানগঞ্জ', 23.74571, 90.36046],
  ['sutrapur', 'Sutrapur', 'সূত্রাপুর', 23.71, 90.419],
  ['swamibag', 'Swamibag', 'স্বামীবাগ', 23.71656, 90.42379],
  ['tejgaon', 'Tejgaon', 'তেজগাঁও', 23.76296, 90.38971],
  ['tejgaon-industrial', 'Tejgaon Industrial Area', 'তেজগাঁও শিল্পাঞ্চল', 23.768, 90.402],
  ['turag', 'Turag', 'তুরাগ', 23.88, 90.376],
  ['ulun', 'Ulun', 'উলুন', 23.76570, 90.42321],
  ['uttara', 'Uttara', 'উত্তরা', 23.86670, 90.40000],
  ['uttara-east', 'Uttara East', 'উত্তরা পূর্ব', 23.867, 90.408],
  ['uttara-sector-1', 'Uttara Sector 1', 'উত্তরা সেক্টর ১', 23.85807, 90.40113],
  ['uttara-sector-10', 'Uttara Sector 10', 'উত্তরা সেক্টর ১০', 23.88234, 90.38938],
  ['uttara-sector-11', 'Uttara Sector 11', 'উত্তরা সেক্টর ১১', 23.87739, 90.39047],
  ['uttara-sector-12', 'Uttara Sector 12', 'উত্তরা সেক্টর ১২', 23.87166, 90.38159],
  ['uttara-sector-13', 'Uttara Sector 13', 'উত্তরা সেক্টর ১৩', 23.87423, 90.39050],
  ['uttara-sector-14', 'Uttara Sector 14', 'উত্তরা সেক্টর ১৪', 23.86720, 90.38947],
  ['uttara-sector-15', 'Uttara Sector 15', 'উত্তরা সেক্টর ১৫', 23.86624, 90.36825],
  ['uttara-sector-16', 'Uttara Sector 16', 'উত্তরা সেক্টর ১৬', 23.86670, 90.35588],
  ['uttara-sector-17', 'Uttara Sector 17', 'উত্তরা সেক্টর ১৭', 23.84764, 90.37185],
  ['uttara-sector-18', 'Uttara Sector 18', 'উত্তরা সেক্টর ১৮', 23.85409, 90.35876],
  ['uttara-sector-2', 'Uttara Sector 2', 'উত্তরা সেক্টর ২', 23.85968, 90.40349],
  ['uttara-sector-3', 'Uttara Sector 3', 'উত্তরা সেক্টর ৩', 23.86418, 90.39615],
  ['uttara-sector-4', 'Uttara Sector 4', 'উত্তরা সেক্টর ৪', 23.86420, 90.40280],
  ['uttara-sector-5', 'Uttara Sector 5', 'উত্তরা সেক্টর ৫', 23.86928, 90.39233],
  ['uttara-sector-6', 'Uttara Sector 6', 'উত্তরা সেক্টর ৬', 23.87290, 90.40300],
  ['uttara-sector-7', 'Uttara Sector 7', 'উত্তরা সেক্টর ৭', 23.87007, 90.39721],
  ['uttara-sector-8', 'Uttara Sector 8', 'উত্তরা সেক্টর ৮', 23.87773, 90.40383],
  ['uttara-sector-9', 'Uttara Sector 9', 'উত্তরা সেক্টর ৯', 23.87480, 90.39673],
  ['uttara-west', 'Uttara West', 'উত্তরা পশ্চিম', 23.872, 90.381],
  ['uttarkhan', 'Uttarkhan', 'উত্তরখান', 23.885, 90.437],
  ['vatara', 'Vatara', 'ভাটারা', 23.800, 90.450],
  ['wari', 'Wari', 'ওয়ারী', 23.71667, 90.41667],
  ['zigatola', 'Zigatola', 'জিগাতলা', 23.73860, 90.37534],
];

const savarRegions: readonly RegionRow[] = [
  ['ashulia', 'Ashulia', 'আশুলিয়া', 23.899, 90.305],
  ['savar', 'Savar', 'সাভার', 23.84858, 90.25002],
];

function formatRegion([id, en, bn, lat, lng]: RegionRow, zone: 'dhaka' | 'savar') {
  return { id, en, bn, zone, mapZone: 'city-' + id, center: [lat, lng] as const };
}

export const cityRegions = [
  ...dhakaRegions.map(row => formatRegion(row, 'dhaka')),
  ...savarRegions.map(row => formatRegion(row, 'savar')),
].sort((left, right) => left.en.localeCompare(right.en, 'en', { numeric: true })).concat([
  formatRegion(['other-dhaka', 'Other area in Dhaka', 'ঢাকার অন্যান্য এলাকা', 23.7809, 90.4081], 'dhaka'),
  formatRegion(['other-savar', 'Other area in Savar', 'সাভারের অন্যান্য এলাকা', 23.8576, 90.2648], 'savar'),
]);

export function cityRegion(id: unknown) {
  return cityRegions.find(region => region.id === id);
}

const districtHighlights: Record<string, readonly (readonly [en: string, bn: string])[]> = {
  dhaka: [['Dhamrai', 'ধামরাই'], ['Dohar', 'দোহার'], ['Keraniganj', 'কেরানীগঞ্জ'], ['Nawabganj', 'নবাবগঞ্জ']],
  gazipur: [
    ['Gazipur Sadar', 'গাজীপুর সদর'], ['Kaliakair', 'কালিয়াকৈর'], ['Kaliganj', 'কালীগঞ্জ'], ['Kapasia', 'কাপাসিয়া'],
    ['Sreepur', 'শ্রীপুর'], ['Tongi', 'টঙ্গী'], ['Joydebpur', 'জয়দেবপুর'], ['Konabari', 'কোনাবাড়ী'],
    ['Kashimpur', 'কাশিমপুর'], ['Board Bazar', 'বোর্ড বাজার'], ['Pubail', 'পুবাইল'], ['Mawna', 'মাওনা'],
  ],
  narayanganj: [
    ['Narayanganj Sadar', 'নারায়ণগঞ্জ সদর'], ['Araihazar', 'আড়াইহাজার'], ['Bandar', 'বন্দর'], ['Rupganj', 'রূপগঞ্জ'],
    ['Sonargaon', 'সোনারগাঁ'], ['Siddhirganj', 'সিদ্ধিরগঞ্জ'], ['Fatullah', 'ফতুল্লা'], ['Chashara', 'চাষাঢ়া'],
    ['Kanchpur', 'কাঁচপুর'], ['Bhulta', 'ভুলতা'], ['Tarabo', 'তারাবো'], ['Madanpur', 'মদনপুর'],
  ],
};
const districtRegionCache = new Map<string, DistrictRegion[]>();

export function districtRegions(id: string) {
  const cached = districtRegionCache.get(id);
  if (cached) return cached;
  const localities = localitiesForDistrict(id);
  if (!localities || !Object.hasOwn(districtHighlights, id)) return localities;
  const known = new Map(localities.map(region => [districtLocationKey(region.en), region]));
  const highlights = districtHighlights[id].map(([en, bn]) => {
    const key = districtLocationKey(en);
    return { id: 'area-' + key.replaceAll(' ', '-'), en, bn, center: known.get(key)?.center };
  });
  const curated = id === 'dhaka' ? [...cityRegions.filter(region => region.id !== 'other-dhaka'), ...highlights] : highlights;
  const names = new Set(curated.map(region => districtLocationKey(region.en)));
  const options = [...curated, ...localities.filter(region => !names.has(districtLocationKey(region.en)))];
  districtRegionCache.set(id, options);
  return options;
}

type MapZone = { center: readonly [number, number]; bounds: readonly [number, number, number, number]; zoom?: number };
type Airport = { district: string; code: string; en: string; bn: string; map: MapZone };

// CAAB AIP AD 2 reference points center the map. Customers choose the actual meeting point.
function airportMap(lat: number, lng: number): MapZone {
  return { center: [lat, lng], bounds: [lat - .025, lng - .025, lat + .025, lng + .025], zoom: 14 };
}

const airports: Record<string, Airport> = {
  airport: {
    district: 'dhaka',
    code: 'DAC', en: 'Hazrat Shahjalal International Airport, Dhaka', bn: 'হযরত শাহজালাল আন্তর্জাতিক বিমানবন্দর, ঢাকা',
    map: { center: [23.8486, 90.4054], bounds: [23.832, 90.388, 23.867, 90.421] },
  },
  'airport-cgp': {
    district: 'chattogram',
    code: 'CGP', en: 'Shah Amanat International Airport, Chattogram', bn: 'শাহ আমানত আন্তর্জাতিক বিমানবন্দর, চট্টগ্রাম',
    map: airportMap(22.2570, 91.8222),
  },
  'airport-zyl': {
    district: 'sylhet',
    code: 'ZYL', en: 'Osmani International Airport, Sylhet', bn: 'ওসমানী আন্তর্জাতিক বিমানবন্দর, সিলেট',
    map: airportMap(24.9613, 91.8716),
  },
  'airport-cxb': {
    district: 'coxs-bazar',
    code: 'CXB', en: 'Cox’s Bazar International Airport, Cox’s Bazar', bn: 'কক্সবাজার আন্তর্জাতিক বিমানবন্দর, কক্সবাজার',
    map: airportMap(21.4575, 91.9633),
  },
  'airport-jsr': {
    district: 'jashore',
    code: 'JSR', en: 'Jashore Airport, Jashore', bn: 'যশোর বিমানবন্দর, যশোর',
    map: airportMap(23.1838, 89.1609),
  },
  'airport-spd': {
    district: 'nilphamari',
    code: 'SPD', en: 'Saidpur Airport, Saidpur', bn: 'সৈয়দপুর বিমানবন্দর, সৈয়দপুর',
    map: airportMap(25.7625, 88.9076),
  },
  'airport-rjh': {
    district: 'rajshahi',
    code: 'RJH', en: 'Shah Mokhdum Airport, Rajshahi', bn: 'শাহ মখদুম বিমানবন্দর, রাজশাহী',
    map: airportMap(24.4374, 88.6165),
  },
  'airport-bzl': {
    district: 'barishal',
    code: 'BZL', en: 'Barishal Airport, Barishal', bn: 'বরিশাল বিমানবন্দর, বরিশাল',
    map: airportMap(22.7989, 90.3012),
  },
};

export const airportDirectory = Object.entries(airports).map(([zone, { district, code, en, bn }]) => ({
  zone, district, code, en, bn,
}));

export function airportDetails(zone: unknown) {
  if (typeof zone !== 'string' || !Object.hasOwn(airports, zone)) return;
  const { code, en, bn } = airports[zone];
  return { code, en, bn };
}

export const bookingZones = {
  ...Object.fromEntries(Object.entries(airports).map(([zone, airport]) => [zone, airport.map])),
  dhaka: { center: [23.7809, 90.4081], bounds: [23.692, 90.323, 23.916, 90.482] },
  gazipur: { center: [23.9999, 90.4250], bounds: [23.925, 90.310, 24.090, 90.530] },
  narayanganj: { center: [23.6238, 90.4990], bounds: [23.558, 90.427, 23.703, 90.570] },
  savar: { center: [23.8576, 90.2648], bounds: [23.790, 90.194, 23.948, 90.330] },
} as const;

export function isAirportTransfer(pickup: string, destination: string) {
  const knownZone = (zone: string) => Object.hasOwn(bookingZones, zone) || districtIds.includes(zone);
  return knownZone(pickup) && knownZone(destination) &&
    Object.hasOwn(airports, pickup) !== Object.hasOwn(airports, destination);
}

const regionMaps: Record<string, MapZone> = Object.fromEntries(cityRegions.map(region => [
  region.mapZone,
  {
    center: region.center,
    bounds: region.zone === 'savar' ? bookingZones.savar.bounds : [23.65, 90.31, 23.92, 90.52],
    zoom: 15,
  },
]));

export const mapZones: Record<string, MapZone> = {
  ...regionMaps,
  ...districtMapZones,
  ...bookingZones,
  bangladesh: { center: [23.8103, 90.4125], bounds: [20.55, 87.95, 26.65, 92.70], zoom: 8 },
} as const;

export function tripLocation(value: unknown, zone: string) {
  if (!value || typeof value !== 'object' || !Object.hasOwn(mapZones, zone)) return;
  const { address, pin } = value as { address?: unknown; pin?: unknown };
  if (typeof address !== 'string' || address.trim().length < 3 || address.trim().length > 160 ||
      /[\u0000-\u001f\u007f]/.test(address)) return;
  if (pin === undefined) return { address: address.trim() };
  if (!pin || typeof pin !== 'object') return;
  const { lat, lng } = pin as { lat?: unknown; lng?: unknown };
  const [south, west, north, east] = mapZones[zone].bounds;
  if (typeof lat !== 'number' || typeof lng !== 'number' ||
      !(lat >= south && lat <= north && lng >= west && lng <= east)) return;
  return { address: address.trim(), pin: { lat, lng } };
}

