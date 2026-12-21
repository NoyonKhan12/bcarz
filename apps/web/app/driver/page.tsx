import { driverGet, driverSession } from './driver-server';
import { JobsPanel, type Job } from './jobs-panel';

export const metadata = { title: 'Driver | bCarz' };

export default async function DriverJobsPage() {
  const session = await driverSession();
  const jobs = await driverGet<Job[]>('jobs');
  return <div className="console" style={{ display: 'block', padding: '1.5rem', maxWidth: '640px', margin: '0 auto' }}>
    <h1>Hello, {session.name}</h1>
    <JobsPanel jobs={jobs} />
  </div>;
}
