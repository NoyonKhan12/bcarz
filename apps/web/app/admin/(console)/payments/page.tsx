import { consoleGet } from '../../console-server';
import { dhaka, statusClass, statusLabel, taka } from '../../format';

export const metadata = { title: 'Payments | bCarz console' };

type Review = {
  id: string; disposition: string; provider: string; amountPaisa: string; currency: string;
  recordedAt: string; purpose: string; transactionRef: string; booking_id: string; booking_code: string; booking_status: string;
};
type Applied = {
  disposition: string; provider: string; amountPaisa: string; currency: string; recordedAt: string;
  purpose: string; booking_id: string; booking_code: string;
};
type Attempt = {
  id: string; provider: string; transactionRef: string; checkout_url: string | null; createdAt: string;
  nextCheckAt: string; lastNotificationAt: string | null; reconcileUntil: string; openAfter: string;
  booking_id: string; booking_code: string; booking_status: string;
};

export default async function PaymentsPage() {
  const { review, applied, attempts } = await consoleGet<{ review: Review[]; applied: Applied[]; attempts: Attempt[] }>('payments');
  return <>
    <h1>Payments</h1>
    <p className="console-note">Collections are verified server-to-server before they touch a booking. Anything routed
      here needs a finance decision in the merchant portal; the console never moves money.</p>

    <h2>Review queue</h2>
    {review.length === 0 ? <p className="console-note">No collections await review.</p> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Disposition</th><th>Booking</th><th>Status</th><th className="num">Amount</th>
          <th>Purpose</th><th>Provider reference</th><th>Recorded (Dhaka)</th>
        </tr></thead>
        <tbody>
          {review.map(row => <tr key={row.id}>
            <td><span className={statusClass(row.disposition)}>{statusLabel(row.disposition)}</span></td>
            <td><a href={`/admin/bookings/${row.booking_id}`}>{row.booking_code}</a></td>
            <td><span className={statusClass(row.booking_status)}>{statusLabel(row.booking_status)}</span></td>
            <td className="num">{taka(row.amountPaisa)} {row.currency}</td>
            <td>{row.purpose}</td>
            <td className="mono">{row.provider} · {row.transactionRef}</td>
            <td>{dhaka(row.recordedAt)}</td>
          </tr>)}
        </tbody>
      </table></div>}

    <h2>Recent applied collections</h2>
    {applied.length === 0 ? <p className="console-note">No verified collections yet.</p> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Booking</th><th className="num">Amount</th><th>Purpose</th><th>Provider</th><th>Recorded (Dhaka)</th>
        </tr></thead>
        <tbody>
          {applied.map((row, index) => <tr key={row.booking_code + row.recordedAt + index}>
            <td><a href={`/admin/bookings/${row.booking_id}`}>{row.booking_code}</a></td>
            <td className="num">{taka(row.amountPaisa)} {row.currency}</td>
            <td>{row.purpose}</td>
            <td>{row.provider}</td>
            <td>{dhaka(row.recordedAt)}</td>
          </tr>)}
        </tbody>
      </table></div>}

    <h2>Checkout attempts</h2>
    {attempts.length === 0 ? <p className="console-note">No hosted checkout attempts recorded.</p> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Booking</th><th>Reference</th><th>Status</th><th>Session</th>
          <th>Next check (Dhaka)</th><th>Last notification (Dhaka)</th><th>Reconcile until (Dhaka)</th>
        </tr></thead>
        <tbody>
          {attempts.map(row => <tr key={row.id}>
            <td><a href={`/admin/bookings/${row.booking_id}`}>{row.booking_code}</a><br />
              <span className={statusClass(row.booking_status)}>{statusLabel(row.booking_status)}</span></td>
            <td className="mono">{row.provider} · {row.transactionRef}</td>
            <td>{new Date(row.nextCheckAt).valueOf() <= Date.now() ? <span className="pill review-amount">check due</span>
              : <span className="muted">scheduled</span>}</td>
            <td>{row.checkout_url ? <span className="pill quoted">opened</span> : <span className="muted">{dhaka(row.openAfter)}</span>}</td>
            <td>{dhaka(row.nextCheckAt)}</td>
            <td>{dhaka(row.lastNotificationAt)}</td>
            <td>{dhaka(row.reconcileUntil)}</td>
          </tr>)}
        </tbody>
      </table></div>}
  </>;
}
