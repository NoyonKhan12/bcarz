import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const dataset = gunzipSync(readFileSync(new URL('../data/bangladesh-places.tsv.gz', import.meta.url))).toString('utf8');

export const bangladeshPlaces = dataset.trimEnd().split('\n').map(line => {
  const [lat, lng, name, bangla, district, districtBangla = ''] = line.split('\t');
  return { lat: Number(lat), lng: Number(lng), name, bangla, district, districtBangla };
});
