'use client';

import { useEffect, useState } from 'react';
import { api } from './auth-client';
import type { DistrictRegion } from './region-picker';

type District = { id: string; en: string; bn: string; mapZone: string };
type AirportOption = { zone: string; district: string; code: string; en: string; bn: string };

export function districtIdForZone(zone: string) {
  return zone === 'savar' ? 'dhaka' : zone;
}

export function useDistrictDirectory(enabled: boolean, pickupId: string, dropoffId: string, includeAirports: boolean) {
  const [districts, setDistricts] = useState<District[]>();
  const [airports, setAirports] = useState<AirportOption[]>();
  const [regions, setRegions] = useState<Record<string, DistrictRegion[]>>({});
  const [directoryError, setDirectoryError] = useState(false);
  const [airportError, setAirportError] = useState(false);
  const [regionErrors, setRegionErrors] = useState<Record<string, boolean>>({});
  const [attempt, setAttempt] = useState(0);
  const pickupLoaded = !!regions[pickupId];
  const dropoffLoaded = !!regions[dropoffId];

  useEffect(() => {
    if (!enabled || districts) return;
    const controller = new AbortController();
    api<District[]>('districts', { signal: controller.signal }).then(setDistricts).catch(() => {
      if (!controller.signal.aborted) setDirectoryError(true);
    });
    return () => controller.abort();
  }, [enabled, districts, attempt]);

  useEffect(() => {
    if (!includeAirports || airports) return;
    const controller = new AbortController();
    api<AirportOption[]>('airports', { signal: controller.signal }).then(setAirports).catch(() => {
      if (!controller.signal.aborted) setAirportError(true);
    });
    return () => controller.abort();
  }, [includeAirports, airports, attempt]);

  useEffect(() => {
    if (!enabled || !districts) return;
    const controller = new AbortController();
    const missing = [...new Set([pickupLoaded ? '' : pickupId, dropoffLoaded ? '' : dropoffId])]
      .filter(id => districts.some(district => district.id === id));
    if (!missing.length) return;
    void Promise.allSettled(missing.map(id =>
      api<DistrictRegion[]>(`districts/${id}/regions`, { signal: controller.signal }),
    )).then(results => {
      if (controller.signal.aborted) return;
      const loaded: Record<string, DistrictRegion[]> = {};
      const errors: Record<string, boolean> = {};
      results.forEach((result, index) => {
        const id = missing[index];
        if (result.status === 'fulfilled') loaded[id] = result.value;
        errors[id] = result.status === 'rejected';
      });
      setRegions(current => ({ ...current, ...loaded }));
      setRegionErrors(current => ({ ...current, ...errors }));
    });
    return () => controller.abort();
  }, [enabled, districts, pickupId, dropoffId, pickupLoaded, dropoffLoaded, attempt]);

  function retry() {
    setDirectoryError(false);
    setAirportError(false);
    setRegionErrors({});
    setAttempt(current => current + 1);
  }

  return {
    districts, directoryError, airports, airportError, retry,
    pickupRegions: regions[pickupId], dropoffRegions: regions[dropoffId],
    pickupError: !!regionErrors[pickupId], dropoffError: !!regionErrors[dropoffId],
  };
}
