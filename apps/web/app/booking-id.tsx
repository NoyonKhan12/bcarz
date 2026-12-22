'use client';

import { useState } from 'react';
import { useLanguage } from './i18n';

export function BookingId({ id }: { id: string }) {
  const { language } = useLanguage();
  const [status, setStatus] = useState<'copied' | 'failed'>();
  const bn = language === 'bn';

  async function copyId() {
    try {
      await navigator.clipboard.writeText(id);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return <div className="booking-id">
    <div>
      <strong>{bn ? 'বুকিং আইডি' : 'Booking ID'}</strong>
      <code>{id}</code>
    </div>
    <button type="button" className="language copy-booking-id" onClick={copyId}>
      {status === 'copied' ? (bn ? 'কপি হয়েছে' : 'Copied') : (bn ? 'আইডি কপি করুন' : 'Copy ID')}
    </button>
    <span className={status === 'failed' ? 'booking-id-copy-error' : 'screen-reader-only'} role="status">
      {status === 'copied' && (bn ? 'বুকিং আইডি কপি হয়েছে।' : 'Booking ID copied.')}
      {status === 'failed' && (bn ? 'আইডিটি নির্বাচন করে কপি করুন।' : 'Select the ID to copy it manually.')}
    </span>
  </div>;
}
