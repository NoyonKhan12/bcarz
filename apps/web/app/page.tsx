'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Checkout } from './checkout';
import { SiteHeader } from './site-header';
import { airportDirectionForDestination, airportTransferLabels, tripDirectionLabels, vehicles, zoneNames } from './booking-labels';
import { TripMap } from './trip-map';
import { AreaPicker, RegionPicker } from './region-picker';
import { districtIdForZone, useDistrictDirectory } from './district-directory';
import type { TripLocation, Zone } from './trip-map';
import { SavedAddressPicker, useSavedAddresses } from './saved-addresses';
import { api, ApiError, bookingDraftKey } from './auth-client';
import type { CustomerSession } from './auth-client';

const copy = {
  en: {
    eyebrow: 'COMFORT · FAIR FARES · PEACE OF MIND',
    city: 'City Package', airport: 'Airport Transfer', interdistrict: 'Inter City', returnDate: 'Return date', returnHour: 'Return departure', invalidReturn: 'Choose a return departure after the outward journey and within 24 hours of pickup.', tripSummary: 'Your trip', notSelected: 'To be selected', outbound: 'Outbound', returnTo: 'Return to',
    pickupSchedule: 'Pickup schedule', returnSchedule: 'Return schedule',
    loadingRegions: 'Loading regions…', regionsError: 'Regions could not load.',
    noPublishedFare: 'Online booking is unavailable for this route. Choose a different pickup or drop-off area.',
    requestQuote: 'Request this route as a custom quote',
    airportDirection: 'Airport transfer direction', airportAddressLabel: 'Airport address',
    loadingAirports: 'Loading airport areas…', airportError: 'Airport areas could not load.', airportUnavailable: 'No airport areas are available.',
    direction: 'Trip direction',
    heading: 'Easy Car Booking. Better & Safe Journeys.', details: 'Trip details', stops: 'Pickup and drop-off', schedule: 'Schedule', review: 'Review and book', bookingNav: 'Booking steps', invalidAddress: 'Enter at least 3 characters for this address.', editPin: 'Edit map location', trip: 'Trip type', booking: 'Booking', signIn: 'Sign in', sessionError: 'Could not check your session. Try again.', checking: 'Checking sign-in…',
    from: 'Pickup', to: 'Drop-off', car: 'Choose a vehicle', seats: 'seats', vehiclePhotos: 'Photos are illustrative. Seat counts exclude the driver.', pickupArea: 'Pickup area', dropoffArea: 'Drop-off area', loadingRoutes: 'Loading routes and vehicle classes…', noRoutes: 'No routes are published for this trip type.', catalogError: 'The booking catalog could not load. Try again.', retry: 'Try again', date: 'Pickup date', hour: 'Pickup time', timezone: 'Dhaka time', map: 'Set map location', closeMap: 'Close map', clearPin: 'Remove map location', pinSet: 'Map location saved', address: 'Street address or landmark',
    dhaka: 'Dhaka City', street: 'Address line / street address',
    continue: 'Continue to booking', edit: 'Edit trip', invalidTime: 'Choose a pickup time in the future.',
  },
  bn: {
    eyebrow: 'আরাম · সাশ্রয়ী ভাড়া · নিশ্চিন্ত যাত্রা',
    city: 'সিটি প্যাকেজ', airport: 'বিমানবন্দর ট্রান্সফার', interdistrict: 'শহর থেকে শহর', returnDate: 'ফেরার তারিখ', returnHour: 'ফেরার সময়', invalidReturn: 'গন্তব্যে পৌঁছানোর পরে এবং যাত্রা শুরুর ২৪ ঘণ্টার মধ্যে ফেরার সময় বেছে নিন।', tripSummary: 'আপনার যাত্রা', notSelected: 'এখনও বাছাই করা হয়নি', outbound: 'যাওয়ার সময়', returnTo: 'ফেরার গন্তব্য',
    pickupSchedule: 'যাত্রা শুরুর সময়সূচি', returnSchedule: 'ফেরার সময়সূচি',
    loadingRegions: 'অঞ্চল লোড হচ্ছে…', regionsError: 'অঞ্চল লোড করা যায়নি।',
    noPublishedFare: 'এই রুটে অনলাইন বুকিং সম্ভব নয়। যাত্রার এলাকা বা গন্তব্য বদলে দেখুন।',
    requestQuote: 'এই রুটের জন্য কাস্টম কোটেশন চান',
    airportDirection: 'বিমানবন্দর যাত্রার দিক', airportAddressLabel: 'বিমানবন্দরের ঠিকানা',
    loadingAirports: 'বিমানবন্দর এলাকা লোড হচ্ছে…', airportError: 'বিমানবন্দর এলাকা লোড করা যায়নি।', airportUnavailable: 'কোনো বিমানবন্দর এলাকা পাওয়া যায়নি।',
    direction: 'যাত্রার দিক',
    heading: 'সহজ বুকিং, আরামদায়ক যাত্রা', details: 'যাত্রার বিবরণ', stops: 'যাত্রার স্থান ও গন্তব্য', schedule: 'সময়সূচি', review: 'পর্যালোচনা ও বুকিং', bookingNav: 'বুকিংয়ের ধাপ', invalidAddress: 'ঠিকানায় কমপক্ষে ৩টি অক্ষর লিখুন।', editPin: 'মানচিত্রের অবস্থান বদলান', trip: 'যাত্রার ধরন', booking: 'বুকিং', signIn: 'সাইন ইন', sessionError: 'সেশন যাচাই করা যায়নি। আবার চেষ্টা করুন।', checking: 'সাইন ইন যাচাই হচ্ছে…',
    from: 'যাত্রার স্থান', to: 'গন্তব্য', car: 'গাড়ি বেছে নিন', seats: 'আসন', vehiclePhotos: 'ছবিগুলো নমুনা। আসন সংখ্যায় চালকের আসন ধরা হয়নি।', pickupArea: 'যাত্রার এলাকা', dropoffArea: 'গন্তব্যের এলাকা', loadingRoutes: 'রুট ও গাড়ির ধরন লোড হচ্ছে…', noRoutes: 'এই যাত্রার ধরনে কোনো রুট প্রকাশিত হয়নি।', catalogError: 'বুকিং তালিকা লোড করা যায়নি। আবার চেষ্টা করুন।', retry: 'আবার চেষ্টা করুন', date: 'যাত্রার তারিখ', hour: 'যাত্রার সময়', timezone: 'ঢাকা সময়', map: 'মানচিত্রে অবস্থান নির্ধারণ করুন', closeMap: 'মানচিত্র বন্ধ করুন', clearPin: 'মানচিত্রের অবস্থান সরান', pinSet: 'মানচিত্রের অবস্থান সংরক্ষিত', address: 'ঠিকানা বা পরিচিত স্থান',
    dhaka: 'ঢাকা শহর', street: 'রাস্তা ও ঠিকানা',
    continue: 'বুকিংয়ে এগিয়ে যান', edit: 'যাত্রার তথ্য বদলান', invalidTime: 'ভবিষ্যতের একটি যাত্রার সময় বেছে নিন।',
  },
};

const oneWayServices = ['city', 'airport', 'interdistrict'] as const;
const services = [...oneWayServices, 'return'] as const;
const tripTypeDetails = {
  city: { icon: '▥', en: 'Within Dhaka', bn: 'ঢাকার ভেতরে' },
  airport: { icon: '✈︎', en: 'Airport pickups and drop-offs', bn: 'বিমানবন্দর থেকে বা বিমানবন্দরে' },
  interdistrict: { icon: '↗', en: 'Travel between districts', bn: 'এক জেলা থেকে অন্য জেলায়' },
} as const;

type Service = typeof services[number];
type AirportDirection = keyof typeof airportTransferLabels;
type CityRegion = { id: string; en: string; bn: string; zone: string; mapZone: string };
type Airport = { code: string; en: string; bn: string };
type CatalogRoute = {
  service: Service; pickup: string; destination: string; vehicleClasses: string[];
  minimumReturnMinutes: Record<string, number>; pickupAirport?: Airport; destinationAirport?: Airport;
};
function dhakaPickup(date: FormDataEntryValue | null, time: FormDataEntryValue | null) {
  if (typeof date !== 'string' || typeof time !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return undefined;
  const instant = new Date(date + 'T' + time + ':00+06:00');
  return instant.getTime() > Date.now() ? instant.toISOString() : undefined;
}

function validLocation(location: unknown): location is TripLocation {
  if (!location || typeof location !== 'object') return false;
  const { address, pin } = location as TripLocation;
  return typeof address === 'string' && address.trim().length >= 3 && address.trim().length <= 160 &&
    (pin === undefined || (!!pin && Number.isFinite(pin.lat) && Number.isFinite(pin.lng)));
}

function defaultLocation(airport?: Airport): TripLocation {
  return { address: airport?.en ?? '' };
}

export default function Home() {
  const [language, setLanguage] = useState<'en' | 'bn'>('en');
  const [service, setService] = useState<Service>('city');
  const [airportDirection, setAirportDirection] = useState<AirportDirection>('pickup');
  const lastOneWayService = useRef<Exclude<Service, 'return'>>('interdistrict');
  const [catalog, setCatalog] = useState<CatalogRoute[]>();
  const [catalogError, setCatalogError] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [pickupZone, setPickupZone] = useState('');
  const [dropoffZone, setDropoffZone] = useState('');
  const [cityRegions, setCityRegions] = useState<CityRegion[]>();
  const [cityRegionsError, setCityRegionsError] = useState(false);
  const [cityRegionsAttempt, setCityRegionsAttempt] = useState(0);
  const [pickupRegion, setPickupRegion] = useState('');
  const [dropoffRegion, setDropoffRegion] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [returnTime, setReturnTime] = useState('');
  const [returnError, setReturnError] = useState(false);
  const [today, setToday] = useState('');
  const [pickupLocation, setPickupLocation] = useState<TripLocation>({ address: '' });
  const [dropoffLocation, setDropoffLocation] = useState<TripLocation>({ address: '' });
  const [mapFor, setMapFor] = useState<'pickup' | 'dropoff'>();
  const [locationError, setLocationError] = useState<'pickup' | 'dropoff'>();
  const [at, setAt] = useState<string>();
  const [timeError, setTimeError] = useState(false);
  const [session, setSession] = useState<CustomerSession | null>();
  const savedAddresses = useSavedAddresses(Boolean(session));
  const [mapZones, setMapZones] = useState<Record<string, Zone>>();
  const [sessionError, setSessionError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const checkoutHeading = useRef<HTMLHeadingElement>(null);
  const bookingHeading = useRef<HTMLHeadingElement>(null);
  const mapTrigger = useRef<HTMLButtonElement>(null);
  const hasSavedAddresses = savedAddresses.length > 0;
  useEffect(() => {
    if (!hasSavedAddresses) return;
    const controller = new AbortController();
    api<Record<string, Zone>>('booking-zones', { signal: controller.signal }).then(setMapZones).catch(() => {});
    return () => controller.abort();
  }, [hasSavedAddresses]);
  const t = copy[language];
  const isAirport = service === 'airport';
  const serviceRoutes = catalog?.filter(option => option.service === service &&
    (!isAirport || (airportDirection === 'pickup' ? option.pickupAirport : option.destinationAirport))) ?? [];
  const isCity = service === 'city';
  const isRoundTrip = service === 'return';
  const usesDistricts = !isCity;
  const districtAtPickup = usesDistricts && (!isAirport || airportDirection === 'dropoff');
  const districtAtDropoff = usesDistricts && (!isAirport || airportDirection === 'pickup');
  const defaultDistrict = isAirport ? 'dhaka' : '';
  const pickupDistrictId = districtAtPickup ? districtIdForZone(pickupZone || defaultDistrict) : '';
  const dropoffDistrictId = districtAtDropoff ? districtIdForZone(dropoffZone || defaultDistrict) : '';
  const districtDirectory = useDistrictDirectory(usesDistricts, pickupDistrictId, dropoffDistrictId, isAirport);
  const pickupDistrict = districtDirectory.districts?.find(item => item.id === pickupDistrictId);
  const dropoffDistrict = districtDirectory.districts?.find(item => item.id === dropoffDistrictId);
  const pickupArea = districtDirectory.pickupRegions?.find(item => item.id === pickupRegion);
  const dropoffArea = districtDirectory.dropoffRegions?.find(item => item.id === dropoffRegion);
  const districtStopsReady = (!districtAtPickup || !!pickupDistrict && !!pickupArea) &&
    (!districtAtDropoff || !!dropoffDistrict && !!dropoffArea);
  const direction = isRoundTrip ? 'roundTrip' : 'oneWay';
  const cityPickup = cityRegions?.find(region => region.id === pickupRegion);
  const cityDropoff = cityRegions?.find(region => region.id === dropoffRegion);
  const savedAirportZone = airportDirection === 'pickup' ? pickupZone : dropoffZone;
  const airports = isAirport ? districtDirectory.airports : undefined;
  const selectedAirport = airports?.find(airport => airport.zone === savedAirportZone) ??
    airports?.find(airport => airport.district === 'dhaka') ?? airports?.[0];
  const airportZone = selectedAirport?.zone;
  const airportDistrictIds = new Set(airports?.map(airport => airport.district));
  const airportDistricts = districtDirectory.districts?.filter(district => airportDistrictIds.has(district.id));
  const airportsInDistrict = airports?.filter(airport => airport.district === selectedAirport?.district) ?? [];
  const pickupAirport = airportDirection === 'pickup' ? selectedAirport : undefined;
  const dropoffAirport = airportDirection === 'dropoff' ? selectedAirport : undefined;
  const pricedPickup = districtAtPickup ? pickupDistrict?.id : airportZone;
  const pricedDropoff = districtAtDropoff ? dropoffDistrict?.id : airportZone;
  const legacyPickup = pickupDistrict?.id === 'dhaka' && ['savar', 'ashulia', 'other-savar'].includes(pickupArea?.id ?? '') ? 'savar' : pricedPickup;
  const legacyDropoff = dropoffDistrict?.id === 'dhaka' && ['savar', 'ashulia', 'other-savar'].includes(dropoffArea?.id ?? '') ? 'savar' : pricedDropoff;
  const route = isCity ? serviceRoutes.find(option => option.pickup === (cityPickup?.zone ?? 'dhaka') &&
      option.destination === (cityDropoff?.zone ?? 'dhaka'))
    : serviceRoutes.find(option => option.pickup === pricedPickup && option.destination === pricedDropoff)
      ?? serviceRoutes.find(option => option.pickup === legacyPickup && option.destination === legacyDropoff);
  const pickupAirportAddress = pickupAirport?.en;
  const dropoffAirportAddress = dropoffAirport?.en;
  const pickupMapZone = isCity ? cityPickup?.mapZone
    : route?.pickup === 'savar' ? 'savar' : pickupDistrict?.mapZone ?? (pickupAirport && airportZone);
  const dropoffMapZone = isCity ? cityDropoff?.mapZone
    : route?.destination === 'savar' ? 'savar' : dropoffDistrict?.mapZone ?? (dropoffAirport && airportZone);
  const selectedMapZone = isAirport && mapFor === airportDirection
    ? undefined : mapFor === 'pickup' ? pickupMapZone : dropoffMapZone;
  const vehicleClass = route?.vehicleClasses.includes(selectedClass) ? selectedClass : route?.vehicleClasses[0];
  const showTripForm = isCity ? !!cityRegions && !!catalog : !!districtDirectory.districts && (!isAirport || !!airportZone);
  const returnAt = isRoundTrip ? dhakaPickup(returnDate, returnTime) : undefined;
  const outboundAt = dhakaPickup(date, time);
  const earliestReturn = isRoundTrip && outboundAt && vehicleClass && route
    ? Date.parse(outboundAt) + route.minimumReturnMinutes[vehicleClass] * 60_000 : undefined;
  const latestReturn = isRoundTrip && outboundAt ? Date.parse(outboundAt) + 24 * 60 * 60_000 : undefined;
  const validReturn = !!returnAt && earliestReturn !== undefined && latestReturn !== undefined &&
    Date.parse(returnAt) >= earliestReturn && Date.parse(returnAt) <= latestReturn;
  const carLabel = (value: string) => vehicles[value]?.[language] ?? value;
  const numberFormat = new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD');
  const seatLabel = (count: number) => numberFormat.format(count) + ' ' + t.seats;
  const zoneLabel = (value: string) => {
    const airport = serviceRoutes.find(option => option.pickup === value)?.pickupAirport ??
      serviceRoutes.find(option => option.destination === value)?.destinationAirport;
    const district = districtDirectory.districts?.find(item => item.id === value);
    return airport ? `${airport[language]} (${airport.code})` : district?.[language] ?? zoneNames[value]?.[language] ?? value;
  };

  useEffect(() => {
    if (pickupAirportAddress) {
      setPickupLocation(current => current.address ? current : { address: pickupAirportAddress });
    }
  }, [pickupAirportAddress]);

  useEffect(() => {
    if (dropoffAirportAddress) {
      setDropoffLocation(current => current.address ? current : { address: dropoffAirportAddress });
    }
  }, [dropoffAirportAddress]);

  useEffect(() => {
    const controller = new AbortController();
    api<CatalogRoute[]>('booking-catalog', { signal: controller.signal }).then(setCatalog).catch(() => {
      if (!controller.signal.aborted) setCatalogError(true);
    });
    return () => controller.abort();
  }, [catalogAttempt]);

  useEffect(() => {
    if (!isCity || cityRegions) return;
    const controller = new AbortController();
    api<CityRegion[]>('city-regions', { signal: controller.signal }).then(setCityRegions).catch(() => {
      if (!controller.signal.aborted) setCityRegionsError(true);
    });
    return () => controller.abort();
  }, [isCity, cityRegions, cityRegionsAttempt]);

  useEffect(() => {
    const dhaka = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    setToday(['year', 'month', 'day'].map(type => dhaka.find(part => part.type === type)?.value).join('-'));
    if (localStorage.getItem('bcarz-language') === 'bn') setLanguage('bn');
    const trip = new URLSearchParams(window.location.search).get('trip');
    const pathService = trip === 'round-trip' ? 'return' : trip === 'intercity' ? 'interdistrict' : trip;
    const linkedService = services.find(option => option === pathService);
    if (linkedService) setService(linkedService);
    const hash = window.location.hash;
    if (hash === '#booking' && !pathService) {
      try {
        const draft = JSON.parse(sessionStorage.getItem(bookingDraftKey) ?? 'null');
        if (draft && services.includes(draft.service) && dhakaPickup(draft.date, draft.time) &&
            validLocation(draft.pickupLocation) && validLocation(draft.dropoffLocation) &&
            (draft.service !== 'city' || (typeof draft.pickupRegion === 'string' && !!draft.pickupRegion &&
              typeof draft.dropoffRegion === 'string' && !!draft.dropoffRegion))) {
          setService(draft.service);
          if (draft.service === 'airport' && typeof draft.dropoffZone === 'string') {
            setAirportDirection(airportDirectionForDestination(draft.dropoffZone));
          }
          if (typeof draft.pickupRegion === 'string') setPickupRegion(draft.pickupRegion);
          if (typeof draft.dropoffRegion === 'string') setDropoffRegion(draft.dropoffRegion);
          if (typeof draft.pickupZone === 'string') setPickupZone(draft.pickupZone);
          if (typeof draft.dropoffZone === 'string') setDropoffZone(draft.dropoffZone);
          if (typeof draft.selectedClass === 'string') setSelectedClass(draft.selectedClass);
          setDate(draft.date);
          setTime(draft.time);
          if (typeof draft.returnDate === 'string') setReturnDate(draft.returnDate);
          if (typeof draft.returnTime === 'string') setReturnTime(draft.returnTime);
          setPickupLocation(draft.pickupLocation);
          setDropoffLocation(draft.dropoffLocation);
          const hasRequiredRegions = draft.service === 'interdistrict' || draft.service === 'return'
            ? draft.pickupRegion && draft.dropoffRegion
            : draft.service === 'airport' && typeof draft.dropoffZone === 'string'
              ? (airportDirectionForDestination(draft.dropoffZone) === 'dropoff' ? draft.pickupRegion : draft.dropoffRegion)
              : true;
          if (hasRequiredRegions) setAt(dhakaPickup(draft.date, draft.time));
        }
      } catch {
        sessionStorage.removeItem(bookingDraftKey);
      }
    }
    const controller = new AbortController();
    api<CustomerSession>('auth/session', { signal: controller.signal }).then(customer => {
      if (controller.signal.aborted) return;
      if (customer.profileRequired) window.location.replace('/complete-profile');
      else setSession(customer);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) setSession(null);
      else setSessionError(true);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (at) checkoutHeading.current?.focus();
  }, [at]);

  async function signOut() {
    setSigningOut(true);
    setSessionError(false);
    try {
      await api('auth/logout', { body: {} });
      sessionStorage.removeItem(bookingDraftKey);
      setSession(null);
      setAt(undefined);
    } catch {
      setSessionError(true);
    } finally {
      setSigningOut(false);
    }
  }

  function selectService(next: Service) {
    if (next === service) return;
    if (service !== 'return') lastOneWayService.current = service;
    const sharesDistrictStops = (service === 'interdistrict' || service === 'return') &&
      (next === 'interdistrict' || next === 'return');
    if (!sharesDistrictStops) {
      setPickupRegion('');
      setDropoffRegion('');
      setPickupZone('');
      setDropoffZone('');
      setSelectedClass('');
      setPickupLocation(defaultLocation());
      setDropoffLocation(defaultLocation());
    }
    if (next !== 'return') {
      setReturnDate('');
      setReturnTime('');
    }
    setReturnError(false);
    setMapFor(undefined);
    setLocationError(undefined);
    setService(next);
  }

  function selectAirportDirection(next: AirportDirection) {
    if (next === airportDirection) return;
    const airportStop = airportDirection === 'pickup' ? pickupLocation : dropoffLocation;
    const otherStop = airportDirection === 'pickup' ? dropoffLocation : pickupLocation;
    const otherZone = airportDirection === 'pickup' ? dropoffZone : pickupZone;
    const otherRegion = airportDirection === 'pickup' ? dropoffRegion : pickupRegion;
    setPickupZone(next === 'pickup' ? airportZone ?? '' : otherZone);
    setDropoffZone(next === 'dropoff' ? airportZone ?? '' : otherZone);
    setPickupRegion(next === 'dropoff' ? otherRegion : '');
    setDropoffRegion(next === 'pickup' ? otherRegion : '');
    setPickupLocation(next === 'pickup' ? airportStop : otherStop);
    setDropoffLocation(next === 'dropoff' ? airportStop : otherStop);
    setMapFor(undefined);
    setLocationError(undefined);
    setAirportDirection(next);
  }

  function selectAirport(zone: string) {
    const airport = airports?.find(option => option.zone === zone);
    if (!airport || airport.zone === airportZone) return;
    if (airportDirection === 'pickup') {
      setPickupZone(airport.zone);
      setPickupLocation(defaultLocation(airport));
    } else {
      setDropoffZone(airport.zone);
      setDropoffLocation(defaultLocation(airport));
    }
    setMapFor(undefined);
    setLocationError(undefined);
  }

  function beginBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!route || !vehicleClass || !districtStopsReady || session === undefined ||
        (isCity && (!cityPickup || !cityDropoff))) return;
    const pickupAt = dhakaPickup(date, time);
    setTimeError(!pickupAt);
    if (!pickupAt) {
      event.currentTarget.querySelector<HTMLInputElement>('input[name="time"]')?.focus();
      return;
    }
    if (isRoundTrip) {
      if (!validReturn) {
        setReturnError(true);
        event.currentTarget.querySelector<HTMLInputElement>('input[name="returnTime"]')?.focus();
        return;
      }
      setReturnError(false);
    }
    const invalidStop = !validLocation(pickupLocation) ? 'pickup' : !validLocation(dropoffLocation) ? 'dropoff' : undefined;
    setLocationError(invalidStop);
    if (invalidStop) {
      event.currentTarget.querySelector<HTMLElement>(`[name="${invalidStop}"]`)?.focus();
      return;
    }
    setMapFor(undefined);
    setPickupZone(route.pickup);
    setDropoffZone(route.destination);
    setSelectedClass(vehicleClass);
    sessionStorage.setItem(bookingDraftKey, JSON.stringify({ service, date, time, returnDate, returnTime, pickupLocation, dropoffLocation, pickupRegion, dropoffRegion, pickupZone: route.pickup, dropoffZone: route.destination, selectedClass: vehicleClass }));
    if (session === null) {
      window.location.assign('/login?for=booking');
      return;
    }
    window.history.replaceState(null, '', '/#booking');
    setAt(pickupAt);
  }

  function money(paisa: string) {
    const locale = language === 'bn' ? 'bn-BD' : 'en-BD';
    const amount = BigInt(paisa);
    const fraction = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 }).format(amount % 100n);
    return new Intl.NumberFormat(locale, {
      style: 'currency', currency: 'BDT', minimumFractionDigits: 2,
    }).formatToParts(amount / 100n).map(part => part.type === 'fraction' ? fraction : part.value).join('');
  }

  const formatTime = (value: string | number) => new Intl.DateTimeFormat(language, {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
  }).format(new Date(value));

  return <>
    <SiteHeader language={language} session={session} onSignOut={signOut} signingOut={signingOut} active="/#booking"
      setLanguage={next => {
        setLanguage(next);
        localStorage.setItem('bcarz-language', next);
      }} />
    <main>
      <section className="hero">
        <div className="shell hero-content">
          <p className="eyebrow">{t.eyebrow}</p>
          <h1 id="book-a-ride-title" ref={bookingHeading} tabIndex={-1}>{t.heading}</h1>
        </div>
      </section>
      <div className="shell flow">
        <section className="booking-card" id="booking" aria-labelledby="book-a-ride-title">
          <ol className="booking-steps" aria-label={t.bookingNav}>
            <li aria-current={!at ? 'step' : undefined}>{t.details}</li>
            <li aria-current={at ? 'step' : undefined}>{t.review}</li>
          </ol>
          <div className={at ? 'booking-workspace is-review' : 'booking-workspace'}>
          <div className="booking-main">
          {!at ? <>
            <fieldset className="booking-group trip-direction">
              <legend>{t.direction}</legend>
              <div className="trip-direction-options">
                {(['oneWay', 'roundTrip'] as const).map(option => <label key={option}>
                  <input type="radio" name="tripDirection" value={option} checked={direction === option}
                    onChange={() => selectService(option === 'roundTrip' ? 'return' : lastOneWayService.current)} />
                  <span><span aria-hidden="true">{option === 'oneWay' ? '→' : '⇄'}</span>{tripDirectionLabels[option][language]}</span>
                </label>)}
              </div>
            </fieldset>
            {!isRoundTrip &&
            <fieldset className="booking-group">
              <legend>{t.trip}</legend>
              <div className="trip-types">
                {oneWayServices.map(ride => <label className="trip-type" key={ride}>
                  <input type="radio" name="tripType" value={ride} checked={service === ride}
                    aria-labelledby={`trip-type-${ride}-name`} aria-describedby={`trip-type-${ride}-description`}
                    onChange={() => selectService(ride)} />
                  <span className="trip-type-icon" aria-hidden="true">{tripTypeDetails[ride].icon}</span>
                  <span className="trip-type-name" id={`trip-type-${ride}-name`}>{t[ride]}</span>
                  <span className="trip-type-detail" id={`trip-type-${ride}-description`}>{tripTypeDetails[ride][language]}</span>
                </label>)}
              </div>
            </fieldset>}
            {isAirport && <fieldset className="booking-group trip-direction">
              <legend>{t.airportDirection}</legend>
              <div className="trip-direction-options">
                {(['pickup', 'dropoff'] as const).map(option => <label key={option}>
                  <input type="radio" name="airportDirection" value={option} checked={airportDirection === option}
                    onChange={() => selectAirportDirection(option)} />
                  <span>{airportTransferLabels[option][language]}</span>
                </label>)}
              </div>
            </fieldset>}
            {!catalog && <p role="status">{catalogError ? t.catalogError : t.loadingRoutes}</p>}
            {catalogError && <button type="button" className="language" onClick={() => {
              setCatalogError(false);
              setCatalogAttempt(attempt => attempt + 1);
            }}>{t.retry}</button>}
            {isAirport && !airports && <p role="status">{districtDirectory.airportError ? t.airportError : t.loadingAirports}</p>}
            {isAirport && districtDirectory.airportError && !airports &&
              <button type="button" className="language" onClick={districtDirectory.retry}>{t.retry}</button>}
            {isAirport && airports?.length === 0 && <p role="status">{t.airportUnavailable}</p>}
            {catalog && isCity && !route && cityPickup && cityDropoff && <p role="status">{t.noRoutes}</p>}
            {isCity && !cityRegions && <p role="status">{cityRegionsError ? t.catalogError : t.loadingRoutes}</p>}
            {isCity && cityRegionsError && <button type="button" className="language" onClick={() => {
              setCityRegionsError(false);
              setCityRegionsAttempt(attempt => attempt + 1);
            }}>{t.retry}</button>}
            {usesDistricts && !districtDirectory.districts && <p role="status">{districtDirectory.directoryError ? t.regionsError : t.loadingRegions}</p>}
            {usesDistricts && districtDirectory.directoryError && <button type="button" className="language" onClick={districtDirectory.retry}>{t.retry}</button>}
            {showTripForm && <form id="booking-trip-form" className="trip-form" onSubmit={beginBooking}>
              <fieldset className="booking-group">
              <legend>{t.stops}</legend>
              <div className="locations">
                {(['pickup', 'dropoff'] as const).map(stop => {
                  const isPickup = stop === 'pickup';
                  const location = isPickup ? pickupLocation : dropoffLocation;
                  const update = isPickup ? setPickupLocation : setDropoffLocation;
                  const label = isPickup ? t.from : t.to;
                  const airportStop = isPickup ? pickupAirport : dropoffAirport;
                  const hasAirportChoice = isAirport && stop === airportDirection && airportsInDistrict.length > 1;
                  const needsDistrict = isPickup ? districtAtPickup : districtAtDropoff;
                  const district = isPickup ? pickupDistrict : dropoffDistrict;
                  const regions = isPickup ? districtDirectory.pickupRegions : districtDirectory.dropoffRegions;
                  const regionError = isPickup ? districtDirectory.pickupError : districtDirectory.dropoffError;
                  const region = isCity ? (isPickup ? cityPickup : cityDropoff) : (isPickup ? pickupArea : dropoffArea);
                  const areaLabel = isPickup ? t.pickupArea : t.dropoffArea;
                  function selectDistrict(id: string) {
                    if (district?.id === id) return;
                    (isPickup ? setPickupZone : setDropoffZone)(id);
                    (isPickup ? setPickupRegion : setDropoffRegion)('');
                    update(defaultLocation());
                    setMapFor(undefined);
                    setLocationError(undefined);
                    setReturnError(false);
                  }
                  function selectRegion(id: string) {
                    if (region?.id === id) return;
                    (isPickup ? setPickupRegion : setDropoffRegion)(id);
                    if (region) update(defaultLocation());
                    setMapFor(undefined);
                    setLocationError(undefined);
                    setReturnError(false);
                  }
                  const mapZone = isPickup ? pickupMapZone : dropoffMapZone;
                  const fieldError = locationError === stop;
                  return <div className="location-field city-location-field" key={stop}>
                    {isCity ? <>
                      <label>{areaLabel}
                        <input value={t.dhaka} readOnly />
                      </label>
                      <RegionPicker regions={cityRegions ?? []} value={region?.id ?? ''} language={language} stop={label}
                        onChange={selectRegion} />
                    </> : needsDistrict ? <>
                      <AreaPicker areas={districtDirectory.districts ?? []} value={district?.id ?? ''}
                        label={areaLabel} language={language} onChange={selectDistrict} />
                      {district && (regions ? <RegionPicker key={district.id} regions={regions} value={region?.id ?? ''}
                        language={language} stop={label} onChange={selectRegion} />
                        : <p role="status">{regionError ? <>{t.regionsError} <button type="button" className="text-button"
                          onClick={districtDirectory.retry}>{t.retry}</button></> : t.loadingRegions}</p>)}
                    </> : <AreaPicker areas={airportDistricts ?? []} value={selectedAirport?.district ?? ''}
                      label={areaLabel} language={language} onChange={districtId => {
                        const firstAirport = airports?.find(airport => airport.district === districtId);
                        if (firstAirport) selectAirport(firstAirport.zone);
                      }} />}
                    {(!(isCity || needsDistrict) || region) && <>
                    {!hasAirportChoice && mapZone && mapZones?.[mapZone] && <SavedAddressPicker addresses={savedAddresses} zone={mapZones[mapZone]}
                      language={language} stop={label} onSelect={value => { update(value); setLocationError(undefined); }} />}
                    <label className="address-label">{label} · {airportStop ? t.airportAddressLabel : isCity ? t.street : t.address}
                      {hasAirportChoice ? <select name={stop} value={airportZone} onChange={event => selectAirport(event.target.value)}
                        aria-invalid={fieldError || undefined} aria-describedby={fieldError ? stop + '-error' : undefined}>
                        {airportsInDistrict.map(airport => <option key={airport.zone} value={airport.zone}>
                          {`${airport[language]} (${airport.code})`}
                        </option>)}
                      </select> : <input value={location.address} name={stop} required minLength={3} maxLength={160}
                        aria-invalid={fieldError || undefined}
                        aria-describedby={fieldError ? stop + '-error' : undefined}
                        onChange={event => {
                          update({ ...location, address: event.target.value });
                          if (fieldError) setLocationError(undefined);
                        }} />}
                    </label>
                    {fieldError && <p id={stop + '-error'} className="field-error" role="alert">{t.invalidAddress}</p>}
                    {mapZone && (!isAirport || stop !== airportDirection) && <div className="map-actions">
                      <button type="button" className="text-button" aria-expanded={mapFor === stop}
                        aria-label={(mapFor === stop ? t.closeMap : location.pin ? t.editPin : t.map) + ' · ' + label}
                        onClick={event => {
                          mapTrigger.current = event.currentTarget;
                          setMapFor(mapFor === stop ? undefined : stop);
                        }}>
                        {mapFor === stop ? t.closeMap : location.pin ? t.editPin : t.map}
                      </button>
                      {location.pin && <>
                        <span className="pin-state" role="status">{t.pinSet}</span>
                        <button type="button" className="text-button remove-pin"
                          onClick={() => update({ address: location.address })}>{t.clearPin}</button>
                      </>}
                    </div>}
                    </>}
                  </div>;
                })}
              </div>
              {mapFor && selectedMapZone && <TripMap key={mapFor + ':' + selectedMapZone}
                zoneId={selectedMapZone}
                regionCenter={mapFor === 'pickup' ? pickupArea?.center : dropoffArea?.center}
                location={mapFor === 'pickup' ? pickupLocation : dropoffLocation}
                onLocation={mapFor === 'pickup' ? setPickupLocation : setDropoffLocation}
                onClose={() => {
                  setMapFor(undefined);
                  mapTrigger.current?.focus({ preventScroll: true });
                }}
                label={mapFor === 'pickup' ? t.from : t.to} bn={language === 'bn'} />}
              </fieldset>
              {usesDistricts && catalog && districtStopsReady && !route &&
                <div className="message" role="status">
                  {t.noPublishedFare}
                  {' '}
                  <a className="text-button" href="/request-quote">{t.requestQuote}</a>
                </div>}
              <fieldset className="booking-group schedule-group">
              <legend>{isRoundTrip ? t.pickupSchedule : t.schedule} <small>{t.timezone}</small></legend>
              <div className="trip-schedule">
                <label>{t.date}<input type="date" name="date" min={today || undefined} value={date} required
                  aria-invalid={timeError || undefined} aria-describedby={timeError ? 'time-error' : undefined}
                  onChange={event => { setDate(event.target.value); setTimeError(false); setReturnError(false); }} /></label>
                <label>{t.hour}<input type="time" name="time" value={time} required
                  aria-invalid={timeError || undefined} aria-describedby={timeError ? 'time-error' : undefined}
                  onChange={event => { setTime(event.target.value); setTimeError(false); setReturnError(false); }} /></label>
              </div>
              {timeError && <p id="time-error" className="field-error" role="alert">{t.invalidTime}</p>}
              </fieldset>
              {isRoundTrip && <fieldset className="booking-group schedule-group">
                <legend>{t.returnSchedule} <small>{t.timezone}</small></legend>
                <div className="trip-schedule">
                  <label>{t.returnDate}<input type="date" name="returnDate" min={date || today || undefined}
                    value={returnDate} required aria-invalid={returnError || undefined}
                    aria-describedby={returnError ? 'return-error' : earliestReturn && latestReturn ? 'return-window' : undefined}
                    onChange={event => { setReturnDate(event.target.value); setReturnError(false); }} /></label>
                  <label>{t.returnHour}<input type="time" name="returnTime" value={returnTime} required
                    aria-invalid={returnError || undefined}
                    aria-describedby={returnError ? 'return-error' : earliestReturn && latestReturn ? 'return-window' : undefined}
                    onChange={event => { setReturnTime(event.target.value); setReturnError(false); }} /></label>
                </div>
                {!!earliestReturn && !!latestReturn && !returnError && <p id="return-window" className="return-window">
                  {language === 'bn' ? 'ফেরার সময় বেছে নিন' : 'Choose a return departure between'} {formatTime(earliestReturn)}
                  {language === 'bn' ? ' থেকে ' : ' and '}{formatTime(latestReturn)}{language === 'bn' ? ' পর্যন্ত।' : '.'}
                </p>}
                {returnError && <p id="return-error" className="field-error" role="alert">{t.invalidReturn}</p>}
              </fieldset>}
              {route && <fieldset className="booking-group">
                <legend>{t.car}</legend>
                <div className="vehicle-options">
                  {route.vehicleClasses.map(option => {
                    const vehicle = vehicles[option];
                    return <label key={option} className="vehicle-option">
                      <input name="vehicleClass" type="radio" value={option} checked={vehicleClass === option}
                        aria-labelledby={`vehicle-${option}-name`} aria-describedby={vehicle ? `vehicle-${option}-seats` : undefined}
                        onChange={() => { setSelectedClass(option); setReturnError(false); }} />
                      {vehicle && <span className="vehicle-photo" aria-hidden="true" style={{ backgroundPosition: vehicle.photo }} />}
                      <span className="vehicle-option-description">
                        <strong id={`vehicle-${option}-name`}>{carLabel(option)}</strong>
                        {vehicle && <span className="vehicle-option-seats" id={`vehicle-${option}-seats`}>{seatLabel(vehicle.seats)}</span>}
                      </span>
                      <span className="vehicle-option-state" aria-hidden="true" />
                    </label>;
                  })}
                </div>
                <p className="vehicle-photo-note">{t.vehiclePhotos}</p>
              </fieldset>}
            </form>}
          </> : <>
            <div className="review-heading">
              <h3 ref={checkoutHeading} tabIndex={-1}>{t.review}</h3>
              <button className="language" type="button" onClick={() => {
                sessionStorage.removeItem(bookingDraftKey);
                setAt(undefined);
                bookingHeading.current?.focus();
              }}>{t.edit}</button>
            </div>
            {!catalog || isCity && !cityRegions || isAirport && !airports || usesDistricts && (!districtDirectory.districts ||
              districtAtPickup && pickupDistrict && !districtDirectory.pickupRegions ||
              districtAtDropoff && dropoffDistrict && !districtDirectory.dropoffRegions)
              ? <p role="status">{catalogError || cityRegionsError || districtDirectory.directoryError ||
                districtDirectory.pickupError || districtDirectory.dropoffError || districtDirectory.airportError ? t.catalogError : t.loadingRoutes}</p>
              : !route || !vehicleClass || (pickupZone && route.pickup !== pickupZone) ||
                  (dropoffZone && route.destination !== dropoffZone) || (selectedClass && vehicleClass !== selectedClass) ||
                  (isCity && (!cityPickup || !cityDropoff)) || !districtStopsReady
                ? <p role="alert" className="message error">{t.noRoutes}</p>
                : isRoundTrip && !validReturn ? <p role="alert" className="message error">{t.invalidReturn}</p>
                : session ? <Checkout onlinePayments={session.onlinePayments} search={{ service, pickup: route.pickup, destination: route.destination, at, returnAt, pickupLocation, dropoffLocation, pickupRegion: (cityPickup ?? pickupArea)?.id, dropoffRegion: (cityDropoff ?? dropoffArea)?.id }}
                  vehicleClass={vehicleClass} language={language} money={money} />
                  : session === null ? <a className="primary sign-in-link" href="/login?for=booking">{t.signIn}</a>
                    : !sessionError && <p role="status">{t.checking}</p>}
          </>}
          </div>
          <aside className="journey-card" aria-labelledby="trip-summary-title">
            <div className="journey-header">
              <h2 id="trip-summary-title">{t.tripSummary}</h2>
              <span>{isRoundTrip ? tripDirectionLabels.roundTrip[language] : `${tripDirectionLabels.oneWay[language]} · ${isAirport ? airportTransferLabels[airportDirection][language] : t[service]}`}</span>
            </div>
            <dl className="journey-stops">
              <div><dt>{t.from}</dt><dd>{pickupLocation.address.trim() || pickupArea?.[language] || pickupDistrict?.[language] ||
                cityPickup?.[language] || (route ? zoneLabel(route.pickup) : t.notSelected)}</dd>
                {(pickupDistrict || cityPickup) && <small>{[pickupArea?.[language] ?? cityPickup?.[language], pickupDistrict?.[language]].filter(Boolean).join(' · ')}</small>}
              </div>
              <div><dt>{t.to}</dt><dd>{dropoffLocation.address.trim() || dropoffArea?.[language] || dropoffDistrict?.[language] ||
                cityDropoff?.[language] || (route ? zoneLabel(route.destination) : t.notSelected)}</dd>
                {(dropoffDistrict || cityDropoff) && <small>{[dropoffArea?.[language] ?? cityDropoff?.[language], dropoffDistrict?.[language]].filter(Boolean).join(' · ')}</small>}
              </div>
              {isRoundTrip && <div><dt>{t.returnTo}</dt>
                <dd>{pickupLocation.address.trim() || pickupArea?.[language] || pickupDistrict?.[language] || t.notSelected}</dd></div>}
            </dl>
            <dl className="journey-facts">
              <div><dt>{t.outbound} · {t.timezone}</dt><dd>{outboundAt ? formatTime(outboundAt) : t.notSelected}</dd></div>
              {isRoundTrip && <div><dt>{t.returnHour} · {t.timezone}</dt><dd>{returnAt ? formatTime(returnAt) : t.notSelected}</dd></div>}
              <div><dt>{t.car}</dt><dd>{vehicleClass ? carLabel(vehicleClass) : t.notSelected}
                {vehicleClass && vehicles[vehicleClass] && <span className="journey-seats"> · {seatLabel(vehicles[vehicleClass].seats)}</span>}
              </dd></div>
            </dl>
            {!at && showTripForm && <button className="primary journey-continue" type="submit" form="booking-trip-form"
              disabled={session === undefined || !districtStopsReady || !vehicleClass}>
              {t.continue}<span aria-hidden="true">→</span>
            </button>}
          </aside>
          </div>
        </section>
        {sessionError && <p className="message error" role="alert">{t.sessionError} <a className="back-link" href="/login">{t.signIn}</a></p>}
      </div>
      <section className="shell seo-overview" aria-labelledby="service-overview-title">
        <h2 id="service-overview-title">{language === 'bn' ? 'ঢাকায় চালকসহ গাড়ি ভাড়া' : 'Dhaka car rental for city rides, airport transfers, and intercity trips'}</h2>
        <p>{language === 'bn'
          ? 'bCarz-এ আপনার যাত্রার ধরন, ওঠার স্থান, গন্তব্য ও সময় বেছে নিন। বুকিং নিশ্চিত করার আগে ভাড়া দেখে নিতে পারবেন।'
          : 'Plan a Dhaka city ride, book a car to or from the airport, or arrange an intercity journey with bCarz. Select your pickup, destination, travel time, and vehicle, then review the fare before confirming.'}</p>
        <div className="seo-service-grid">
          <article><h3>{language === 'bn' ? 'ঢাকা শহরের যাত্রা' : 'Car rental in Dhaka city'}</h3>
            <p>{language === 'bn' ? 'ঢাকার বিভিন্ন এলাকার জন্য চালকসহ গাড়ি বেছে নিন।' : 'Choose a chauffeur-driven car for travel between neighborhoods across Dhaka.'}</p></article>
          <article><h3>{language === 'bn' ? 'বিমানবন্দর ট্রান্সফার' : 'Dhaka airport transfers'}</h3>
            <p>{language === 'bn' ? 'ঢাকা বিমানবন্দর থেকে বা বিমানবন্দরে যাওয়ার যাত্রা আগে থেকেই বুক করুন।' : 'Book a pickup from Dhaka airport or a drop-off at the airport in advance.'}</p></article>
          <article><h3>{language === 'bn' ? 'আন্তঃজেলা ও যাওয়া-আসার যাত্রা' : 'Intercity and round trips'}</h3>
            <p>{language === 'bn' ? 'ঢাকার বাইরে যাতায়াত বা যাওয়া-ফেরার যাত্রার জন্য রুট ও গাড়ি বেছে নিন।' : 'Plan travel beyond Dhaka or book both outward and return legs together.'}</p></article>
        </div>
        <p className="seo-vehicle-copy">{language === 'bn'
          ? 'যাত্রী সংখ্যার সঙ্গে মিলিয়ে সেডান (প্রাইভেট কার), নোয়াহ, মাইক্রো, হাইএস বা কোস্টার বেছে নিন—গাড়ির প্রাপ্যতা রুট অনুযায়ী দেখানো হয়।'
          : 'Select a Sedan (Private Car), Noah, Micro, Hiace, or Coaster to suit your group. Vehicle options and passenger seats are shown for each available route.'}</p>
      </section>
    </main>
  </>;
}
