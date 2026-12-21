import { ActionButton } from '../../console-client';
import { consoleGet } from '../../console-server';
import { dhaka } from '../../format';
import { StaffForm } from './staff-form';

export const metadata = { title: 'Staff | bCarz console' };

type StaffRow = {
  id: string; email: string; fullName: string; role: 'ADMIN' | 'STAFF'; enabled: boolean;
  createdAt: string; activeSessions: string;
};

export default async function StaffPage() {
  const rows = await consoleGet<StaffRow[]>('staff');
  return <>
    <h1>Staff</h1>
    <p className="console-note">Administrator accounts manage rates and console accounts; staff accounts handle
      bookings, inquiries and fleet. Disabling an account ends its active sessions immediately.</p>
    <StaffForm />
    <div className="data-card"><table className="data-table">
      <thead><tr>
        <th>Account</th><th>Role</th><th>Created (Dhaka)</th><th className="num">Active sessions</th><th>State</th><th>Actions</th>
      </tr></thead>
      <tbody>
        {rows.map(row => <tr key={row.id}>
          <td><strong>{row.fullName}</strong><br /><span className="muted mono">{row.email}</span></td>
          <td><span className={row.role === 'ADMIN' ? 'pill in-progress' : 'pill'}>{row.role === 'ADMIN' ? 'Administrator' : 'Staff'}</span></td>
          <td>{dhaka(row.createdAt)}</td>
          <td className="num">{row.activeSessions}</td>
          <td><span className={row.enabled ? 'pill on' : 'pill off'}>{row.enabled ? 'enabled' : 'disabled'}</span></td>
          <td><span className="actions">
            <ActionButton path={`ops/staff/${row.id}/state`} body={{ enabled: !row.enabled }}
              label={row.enabled ? 'Disable' : 'Enable'} tone={row.enabled ? 'danger' : 'primary'}
              confirm={row.enabled ? `Disable ${row.email}? Active sessions are revoked immediately.` : undefined} />
          </span></td>
        </tr>)}
      </tbody>
    </table></div>
  </>;
}
