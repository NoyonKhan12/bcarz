import { ActionButton } from '../../console-client';
import { consoleGet } from '../../console-server';
import { dhaka, shortId } from '../../format';
import { EligibilityInput, FleetForm } from './fleet-form';

export const metadata = { title: 'Fleet | bCarz console' };

type Resource = {
  id: string; kind: string; branch: string; vehicleClass: string | null; enabled: boolean;
  eligibleUntil: string | null; busyNow: string; upcoming: string;
};

export default async function FleetPage() {
  const rows = await consoleGet<Resource[]>('fleet');
  return <>
    <h1>Fleet</h1>
    <p className="console-note">Disabling a resource removes it from customer availability immediately; active
      reservations keep their window and are not released.</p>
    <FleetForm />
    <div className="data-card"><table className="data-table">
      <thead><tr>
        <th>Resource</th><th>Branch</th><th>Eligible until</th><th className="num">Busy now</th>
        <th className="num">Upcoming</th><th>State</th><th>Actions</th>
      </tr></thead>
      <tbody>
        {rows.map(row => <tr key={row.id}>
          <td><strong>{row.kind === 'vehicle' ? row.vehicleClass : 'Driver'}</strong><br />
            <span className="muted mono">{shortId(row.id)}…</span></td>
          <td>{row.branch}</td>
          <td><EligibilityInput id={row.id} current={row.eligibleUntil} /><br />
            <span className="muted">{row.eligibleUntil === null ? 'indefinite' : dhaka(row.eligibleUntil)}</span></td>
          <td className="num">{row.busyNow}</td>
          <td className="num">{row.upcoming}</td>
          <td><span className={row.enabled ? 'pill on' : 'pill off'}>{row.enabled ? 'enabled' : 'disabled'}</span></td>
          <td><span className="actions">
            <ActionButton path={`ops/fleet/${row.id}/state`} body={{ enabled: !row.enabled }}
              label={row.enabled ? 'Disable' : 'Enable'} tone={row.enabled ? 'danger' : 'primary'} />
          </span></td>
        </tr>)}
      </tbody>
    </table></div>
  </>;
}
