'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../auth-client';

export type Job = {
  id: string; bookingCode: string; status: string; pickupAt: string;
  pickupLocation: { address: string } | null; dropoffLocation: { address: string } | null;
  service: string; vehicleClass: string; assignmentId: string; assignmentState: string;
};

export function JobsPanel({ jobs }: { jobs: Job[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function act(jobId: string, action: string, extra?: object) {
    const key = jobId + action;
    setPending(key);
    setError('');
    try {
      await api(`driver/jobs/${jobId}/events`, { body: { action, ...extra } });
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not update the job');
    } finally {
      setPending(null);
    }
  }

  async function logout() {
    try { await api('driver/auth/logout', { body: {} }); } catch { /* the session expires regardless */ }
    window.location.replace('/driver/login');
  }

  return <div className="driver-jobs">
    <span className="actions"><button type="button" className="action" onClick={logout}>Sign out</button></span>
    {error && <p className="action-error" role="alert">{error}</p>}
    {jobs.length === 0 && <p className="console-note">No jobs right now.</p>}
    {jobs.map(job => <div className="data-card" key={job.id} style={{ padding: '1rem', marginTop: '.75rem' }}>
      <strong>{job.bookingCode}</strong> <span className="pill in-progress">{job.assignmentState}</span>
      <p>{job.pickupLocation?.address ?? 'Pickup'} &rarr; {job.dropoffLocation?.address ?? 'Drop-off'}</p>
      <p className="muted">{new Date(job.pickupAt).toLocaleString()} &middot; {job.service} &middot; {job.vehicleClass}</p>
      <span className="actions">
        {job.assignmentState === 'OFFERED' && <>
          <button type="button" className="action primary" disabled={!!pending}
            onClick={() => act(job.id, 'ACCEPT')}>{pending === job.id + 'ACCEPT' ? 'Accepting…' : 'Accept'}</button>
          <button type="button" className="action danger" disabled={!!pending}
            onClick={() => act(job.id, 'DECLINE')}>{pending === job.id + 'DECLINE' ? 'Declining…' : 'Decline'}</button>
        </>}
        {job.assignmentState === 'ACCEPTED' && <>
          <button type="button" className="action" disabled={!!pending}
            onClick={() => act(job.id, 'ARRIVED', { clientEventId: crypto.randomUUID() })}>Arrived</button>
          <button type="button" className="action" disabled={!!pending}
            onClick={() => act(job.id, 'STARTED', { clientEventId: crypto.randomUUID() })}>Start trip</button>
          <button type="button" className="action" disabled={!!pending}
            onClick={() => act(job.id, 'ENDED', { clientEventId: crypto.randomUUID() })}>End trip</button>
          <button type="button" className="action danger" disabled={!!pending}
            onClick={() => act(job.id, 'INCIDENT', { clientEventId: crypto.randomUUID(), severity: 'MEDIUM' })}>Report incident</button>
        </>}
      </span>
    </div>)}
  </div>;
}
