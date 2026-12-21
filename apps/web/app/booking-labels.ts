export const tripDirectionLabels = {
  oneWay: { en: 'One way', bn: 'একমুখী' },
  roundTrip: { en: 'Round trip', bn: 'যাওয়া-আসা' },
};

export const airportTransferLabels = {
  pickup: { en: 'Airport pickup', bn: 'বিমানবন্দর থেকে' },
  dropoff: { en: 'Airport drop-off', bn: 'বিমানবন্দরে যাওয়া' },
} as const;

export function airportDirectionForDestination(zone: string) {
  return zone === 'airport' || zone.startsWith('airport-') ? 'dropoff' : 'pickup';
}

export const vehicles: Record<string, { en: string; bn: string; seats: number; photo: string }> = {
  sedan: { en: 'Sedan (Private)', bn: 'সেডান (প্রাইভেট)', seats: 4, photo: '0% 0%' },
  mpv: { en: 'Noah', bn: 'নোয়াহ', seats: 6, photo: '50% 0%' },
  hiace: { en: 'Hiace', bn: 'হাইএস', seats: 11, photo: '100% 0%' },
  micro: { en: 'Micro', bn: 'মাইক্রোবাস', seats: 7, photo: '0% 100%' },
  coaster: { en: 'Coaster', bn: 'কোস্টার', seats: 22, photo: '50% 100%' },
  suv: { en: 'SUV', bn: 'এসইউভি', seats: 4, photo: '100% 100%' },
};

export const zoneNames: Record<string, { en: string; bn: string }> = {
  dhaka: { en: 'Dhaka city', bn: 'ঢাকা শহর' },
  airport: { en: 'Dhaka airport', bn: 'ঢাকা বিমানবন্দর' },
  savar: { en: 'Savar', bn: 'সাভার' },
  gazipur: { en: 'Gazipur', bn: 'গাজীপুর' },
  narayanganj: { en: 'Narayanganj', bn: 'নারায়ণগঞ্জ' },
};

