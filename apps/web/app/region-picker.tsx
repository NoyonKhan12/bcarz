'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLanguage } from './i18n';

function normalizeLocationSearch(value: string) {
  return value.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').toLowerCase()
    .replace(/[০-৯]/g, digit => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)))
    .replace(/['’]/g, '')
    .replace(/[-–—\s]+/g, ' ').trim();
}

export type DistrictRegion = { id: string; en: string; bn: string; center?: [number, number] };

type LocationPickerProps = {
  value: string;
  onChange: (id: string) => void;
};

export function RegionPicker({ regions, stop, ...props }: LocationPickerProps & { regions: DistrictRegion[]; stop: string }) {
  const { language } = useLanguage();
  const label = language === 'bn' ? 'অঞ্চল' : 'Region';
  return <LocationPicker {...props} options={regions} label={label} accessibleLabel={stop + ' · ' + label} kind="region" />;
}

export function AreaPicker({ areas, label, ...props }: LocationPickerProps & { areas: DistrictRegion[]; label: string }) {
  return <LocationPicker {...props} options={areas} label={label} accessibleLabel={label} kind="area" />;
}

function LocationPicker({ options, value, onChange, label, accessibleLabel, kind }: LocationPickerProps & {
  options: DistrictRegion[];
  label: string;
  accessibleLabel: string;
  kind: 'area' | 'region';
}) {
  const { language } = useLanguage();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const selected = options.find(item => item.id === value);
  const bn = language === 'bn';
  const isArea = kind === 'area';
  const placeholder = isArea ? (bn ? 'এলাকা খুঁজুন' : 'Search areas') : (bn ? 'অঞ্চল খুঁজুন' : 'Search regions');
  const chooseOption = isArea ? (bn ? 'তালিকা থেকে একটি এলাকা বেছে নিন।' : 'Choose an area from the list.')
    : (bn ? 'তালিকা থেকে একটি অঞ্চল বেছে নিন।' : 'Choose a region from the list.');
  const noMatches = isArea ? (bn ? 'কোনো এলাকা মেলেনি। অন্য নাম দিয়ে খুঁজুন।' : 'No matching areas. Try another name.')
    : (bn ? 'মিল পাওয়া যায়নি। উপরের বিকল্প থেকে এলাকা বেছে নিয়ে ঠিকানা লিখুন।'
      : 'No matching regions. Choose an area above, then enter the address.');
  const search = normalizeLocationSearch(query);
  const terms = search.split(' ');
  const searchable = useMemo(() => options.filter(item => !item.id.startsWith('other-'))
    .map(item => ({ item, labels: [item.en, item.bn, item.id].map(normalizeLocationSearch) })), [options]);
  const namedMatches = searchable.filter(({ labels }) => !search || labels.some(label =>
    isArea ? terms.every(term => label.includes(term)) : label.includes(search)))
    .map(({ item }) => item);
  const visibleLimit = 100;
  const matches = [...namedMatches.slice(0, visibleLimit), ...options.filter(item => item.id.startsWith('other-'))];

  useEffect(() => {
    if (active >= 0) list.current?.children.item(active)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function close() {
    input.current?.setCustomValidity('');
    setOpen(false);
    setQuery('');
    setActive(-1);
  }

  function select(optionId: string) {
    onChange(optionId);
    close();
  }

  return <div className="region-picker address-label">
    <label htmlFor={id}>{label}</label>
    <div className="region-picker-input">
      <input ref={input} id={id} type="text" role="combobox" autoComplete="off" required
        aria-label={accessibleLabel}
        aria-controls={id + '-options'} aria-expanded={open} aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? id + '-' + matches[active].id : undefined}
        placeholder={placeholder}
        value={open ? query : selected?.[language] ?? ''}
        onFocus={() => { setQuery(''); setOpen(true); }}
        onClick={() => { if (!open) setOpen(true); }}
        onBlur={close}
        onChange={event => {
          setQuery(event.target.value);
          setActive(-1);
          setOpen(true);
          event.target.setCustomValidity(chooseOption);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            close();
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            if (!matches.length) return;
            setActive(current => event.key === 'ArrowDown'
              ? Math.min(current + 1, matches.length - 1)
              : current < 0 ? matches.length - 1 : Math.max(current - 1, 0));
          } else if (event.key === 'Enter' && open) {
            event.preventDefault();
            const match = matches[active] ?? (namedMatches.length === 1 ? namedMatches[0] : undefined);
            if (match) select(match.id);
          }
        }} />
      <span className="region-picker-chevron" aria-hidden="true" />
    </div>
    <div className="region-picker-popover" hidden={!open}>
      <ul id={id + '-options'} ref={list} role="listbox" aria-label={accessibleLabel}>
        {matches.map((item, index) => <li id={id + '-' + item.id} role="option" aria-selected={item.id === value}
          data-active={index === active} key={item.id} onPointerDown={event => event.preventDefault()}
          onClick={() => select(item.id)}>{item[language]}</li>)}
      </ul>
      {namedMatches.length > visibleLimit && <p role="status">{bn
        ? 'আরও অঞ্চল দেখতে নাম লিখে খুঁজুন।' : 'Search by name to find more regions.'}</p>}
      {search && !namedMatches.length && <p role="status">{noMatches}</p>}
    </div>
  </div>;
}
