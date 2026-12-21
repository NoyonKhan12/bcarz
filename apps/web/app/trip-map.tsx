'use client';

import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Map as LeafletMap, CircleMarker } from 'leaflet';
import { api } from './auth-client';

export type Pin = { lat: number; lng: number };
export type TripLocation = { address: string; pin?: Pin; regionName?: { en: string; bn: string } };
export type Zone = { center: [number, number]; bounds: [number, number, number, number]; zoom?: number };

export function TripMap({ zoneId, location, onLocation, onClose, label, bn, regionCenter }: {
  zoneId: string; location: TripLocation; onLocation: Dispatch<SetStateAction<TripLocation>>; label: string; bn: boolean;
  onClose: () => void;
  regionCenter?: [number, number];
}) {
  const { pin } = location;
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<CircleMarker | null>(null);
  const inside = useRef<(point: Pin) => boolean>(() => false);
  const latestPin = useRef(pin);
  const lookup = useRef<{ controller: AbortController; timer?: number } | null>(null);
  const selectionVersion = useRef(0);
  const [addressStatus, setAddressStatus] = useState<'loading' | 'nearby' | 'resolved' | 'unavailable'>();

  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'load' | 'tiles' | 'boundary' | 'location'>();
  const [locating, setLocating] = useState(false);
  latestPin.current = pin;

  function select(point: Pin) {
    const precise = { lat: Number(point.lat.toFixed(6)), lng: Number(point.lng.toFixed(6)) };
    if (!inside.current(precise)) {
      setStatus('boundary');
      return;
    }
    setStatus(previous => previous === 'boundary' || previous === 'location' ? undefined : previous);
    selectionVersion.current++;
    if (lookup.current) {
      lookup.current.controller.abort();
      window.clearTimeout(lookup.current.timer);
    }
    const controller = new AbortController();
    const addressBefore = location.address;
    onLocation(previous => ({ ...previous, pin: precise }));
    setAddressStatus('loading');
    lookup.current = {
      controller,
      timer: window.setTimeout(async () => {
        try {
          const result = await api<{ address: string | null; source: 'geonames' | 'provider' | null }>('map/address', {
            body: { ...precise, zone: zoneId, locale: bn ? 'bn' : 'en' },
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5500)]),
          });
          if (controller.signal.aborted) return;
          const suggested = result.address;
          if (suggested) onLocation(previous => previous.pin?.lat === precise.lat && previous.pin.lng === precise.lng &&
            previous.address === addressBefore ? { ...previous, address: suggested } : previous);
          setAddressStatus(!suggested ? 'unavailable' : result.source === 'geonames' ? 'nearby' : 'resolved');
        } catch {
          if (!controller.signal.aborted) setAddressStatus('unavailable');
        }
      }, 160),
    };
  }

  const latestSelect = useRef(select);
  latestSelect.current = select;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([import('leaflet'), api<Record<string, Zone>>('booking-zones', { signal: controller.signal })])
      .then(([L, zones]) => {
        const zone = zones[zoneId];
        if (controller.signal.aborted || !element.current) return;
        if (!zone) throw new Error('Unknown zone');
        const [south, west, north, east] = zone.bounds;
        const bounds = L.latLngBounds([south, west], [north, east]);
        inside.current = point => bounds.contains(point);
        const current = latestPin.current;
        const instance = L.map(element.current, { scrollWheelZoom: false, minZoom: 7, maxZoom: 19 });
        map.current = instance;
        instance.setView(current ?? regionCenter ?? zone.center, current ? 16 : regionCenter ? 14 : zone.zoom ?? 14);
        L.tileLayer(process.env.NEXT_PUBLIC_MAP_TILES ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
        }).on('tileerror', () => setStatus(previous => previous ?? 'tiles')).addTo(instance);
        L.rectangle(bounds, { color: '#245bee', weight: 2, fillOpacity: .03, interactive: false }).addTo(instance);
        marker.current = L.circleMarker(current ?? zone.center, {
          color: '#fff', weight: 3, fillColor: '#245bee', fillOpacity: current ? 1 : 0,
          opacity: current ? 1 : 0, radius: 9, interactive: false,
        }).addTo(instance);
        instance.on('click', event => latestSelect.current(event.latlng));
        setReady(true);
      }).catch(() => {
        if (!controller.signal.aborted) setStatus('load');
      });
    return () => {
      controller.abort();
      if (lookup.current) {
        lookup.current.controller.abort();
        window.clearTimeout(lookup.current.timer);
      }
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
  }, [zoneId, regionCenter]);

  useEffect(() => {
    if (!marker.current) return;
    if (pin) {
      marker.current.setLatLng(pin);
      if (map.current && !map.current.getBounds().contains(pin)) map.current.setView(pin, 15, { animate: false });
    }
    marker.current.setStyle({ opacity: pin ? 1 : 0, fillOpacity: pin ? 1 : 0 });
  }, [pin]);

  function locate() {
    const currentMap = map.current;
    if (!currentMap || !navigator.geolocation) {
      setStatus('location');
      return;
    }
    const initialSelection = selectionVersion.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      if (map.current !== currentMap) return;
      setLocating(false);
      if (initialSelection !== selectionVersion.current) return;
      const point = { lat: position.coords.latitude, lng: position.coords.longitude };
      if (inside.current(point)) currentMap.setView(point, 16, { animate: false });
      latestSelect.current(point);
    }, () => {
      if (map.current !== currentMap) return;
      setLocating(false);
      setStatus('location');
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  }

  const t = (en: string, bangla: string) => bn ? bangla : en;
  return <section className="map-editor" aria-label={label}>
    <p>{t('Tap inside the service area to set the map location, or move the map and use its center.', 'সেবা এলাকার ভেতরে ট্যাপ করে অবস্থান নির্ধারণ করুন, অথবা মানচিত্র সরিয়ে তার কেন্দ্র ব্যবহার করুন।')}</p>
    <div className="trip-map-frame">
      <div className="trip-map" ref={element} aria-label={label} />
      <button type="button" className="trip-map-close" aria-label={t('Close map', 'মানচিত্র বন্ধ করুন')} onClick={onClose}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
    <div className="map-actions">
      <button type="button" className="language" disabled={!ready} onClick={() => {
        if (map.current) select(map.current.getCenter());
      }}>{t('Use map center', 'মানচিত্রের কেন্দ্র ব্যবহার করুন')}</button>
      <button type="button" className="language" disabled={!ready || locating} onClick={locate}>
        {locating ? t('Finding your location…', 'আপনার অবস্থান খোঁজা হচ্ছে…') : t('Use my location', 'আমার অবস্থান ব্যবহার করুন')}
      </button>
      <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">
        {t('Report a map issue', 'মানচিত্রের সমস্যা জানান')}
      </a>
    </div>
    {pin && <div className="map-selection" aria-live="polite">
      <span>{t('Selected coordinates', 'নির্বাচিত স্থানাঙ্ক')} <bdi>{pin.lat.toFixed(6)}, {pin.lng.toFixed(6)}</bdi></span>
      {addressStatus === 'loading' && <span>{t('Finding the address…', 'ঠিকানা খোঁজা হচ্ছে…')}</span>}
      {addressStatus === 'nearby' && <span>{t('Nearby address by', 'নিকটবর্তী ঠিকানার সূত্র')}
        {' '}<a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>.
        {' '}{t('Check the address field above.', 'উপরের ঠিকানাটি যাচাই করুন।')}</span>}
      {addressStatus === 'resolved' && <span>{t('Check the suggested address above.', 'উপরের ঠিকানাটি যাচাই করুন।')}</span>}
      {addressStatus === 'unavailable' && <span>{t('Map location saved. Enter or confirm the address above.', 'মানচিত্রের অবস্থান সংরক্ষিত। উপরের ঠিকানাটি লিখুন বা যাচাই করুন।')}</span>}
    </div>}
    {status && <p role="status" className="message error">
      {status === 'boundary'
        ? t('Choose a point inside the highlighted service area.', 'চিহ্নিত সেবা এলাকার মধ্যে একটি স্থান বেছে নিন।')
        : status === 'location' ? t('Device location is unavailable. You can choose a point on the map.', 'ডিভাইসের অবস্থান পাওয়া যায়নি। মানচিত্রে একটি স্থান বেছে নিতে পারেন।')
        : t('The map could not fully load. You can continue with the typed address.', 'মানচিত্র পুরোপুরি লোড হয়নি। ঠিকানা লিখে এগিয়ে যেতে পারেন।')}
    </p>}
  </section>;
}
