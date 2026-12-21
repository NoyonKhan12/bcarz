'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../../../../auth-client';

type Refund = { id: string; amountPaisa: string; state: string; reason: string };

/** Lets finance request a refund against a verified collection; creating it is itself the approval step. */
export function RefundForm({ collectionId, refunds }: { collectionId: string; refunds: Refund[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const active = refunds.find(refund => refund.state !== 'FAILED');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await api(`finance/payments/${collectionId}/refunds`, {
        body: { reason, ...(amount ? { amountPaisa: Math.round(Number(amount) * 100) } : {}) },
      });
      setOpen(false);
      setAmount('');
      setReason('');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not request the refund');
    } finally {
      setPending(false);
    }
  }

  if (active) {
    return <span className={active.state === 'COMPLETED' ? 'pill applied' : 'pill in-progress'}>
      {active.state} {(Number(active.amountPaisa) / 100).toFixed(2)}
    </span>;
  }

  if (!open) return <button type="button" className="action danger" onClick={() => setOpen(true)}>Request refund</button>;

  return <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '.3rem' }}>
    <input type="number" step="0.01" min="0" placeholder="Amount (blank = full)" value={amount}
      onChange={event => setAmount(event.target.value)} style={{ minHeight: 0, padding: '.3rem .4rem', fontSize: '.8rem' }} />
    <input required placeholder="Reason" minLength={3} maxLength={500} value={reason}
      onChange={event => setReason(event.target.value)} style={{ minHeight: 0, padding: '.3rem .4rem', fontSize: '.8rem' }} />
    <span>
      <button type="submit" className="action danger" disabled={pending}>{pending ? 'Requesting…' : 'Confirm refund'}</button>
      <button type="button" className="action" onClick={() => setOpen(false)}>Cancel</button>
    </span>
    {error && <span className="action-error" role="alert">{error}</span>}
  </form>;
}
