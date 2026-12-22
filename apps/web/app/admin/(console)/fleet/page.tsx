import { ActionButton } from '../../console-client';
import { consoleGet } from '../../console-server';
import { dhaka, shortId } from '../../format';
import { EligibilityInput, FleetForm, MaintenanceScheduler, ProfileEditor } from './fleet-form';

export const metadata = { title: 'Fleet | bCarz console' };

type Resource = {
  id: string; kind: string; branch: string; vehicleClass: string | null; enabled: boolean;
  eligibleUntil: string | null; busyNow: string; upcoming: string; inMaintenance: string;
  driverName: string | null; driverPhone: string | null; driverPhotoKey: string | null;
  vehicleModel: string | null; vehiclePlate: string | null;
};

export default async function FleetPage() {
  const rows = await consoleGet<Resource[]>('fleet');
  return <>
    <h1>Fleet</h1>
    <p className="console-note">Disabling a resource removes it from customer availability immediately; active
      reservations keep their window and are not released. Maintenance windows use the same booking reservation
      mechanism, so a vehicle or driver stays unavailable only for the scheduled time.</p>
    <FleetForm />
    <div className="data-card"><table className="data-table">
      <thead><tr>
        <th>Resource</th><th>Profile</th><th>Branch</th><th>Eligible until</th><th className="num">Busy now</th>
        <th className="num">Upcoming</th><th className="num">In maintenance</th><th>State</th><th>Actions</th>
      </tr></thead>
      <tbody>
        {rows.map(row => <tr key={row.id}>
          <td><strong>{row.kind === 'vehicle' ? row.vehicleClass : 'Driver'}</strong><br />
            <span className="muted mono">{shortId(row.id)}…</span></td>
          <td><ProfileEditor id={row.id} kind={row.kind} driverName={row.driverName} driverPhone={row.driverPhone}
            driverPhotoKey={row.driverPhotoKey} vehicleModel={row.vehicleModel} vehiclePlate={row.vehiclePlate} /></td>
          <td>{row.branch}</td>
          <td><EligibilityInput id={row.id} current={row.eligibleUntil} /><br />
            <span className="muted">{row.eligibleUntil === null ? 'indefinite' : dhaka(row.eligibleUntil)}</span></td>
          <td className="num">{row.busyNow}</td>
          <td className="num">{row.upcoming}</td>
          <td className="num">{row.inMaintenance}</td>
          <td><span className={row.enabled ? 'pill on' : 'pill off'}>{row.enabled ? 'enabled' : 'disabled'}</span></td>
          <td><span className="actions">
            <ActionButton path={`ops/fleet/${row.id}/state`} body={{ enabled: !row.enabled }}
              label={row.enabled ? 'Disable' : 'Enable'} tone={row.enabled ? 'danger' : 'primary'} />
            <MaintenanceScheduler id={row.id} />
          </span></td>
        </tr>)}
      </tbody>
    </table></div>
  </>;
}
