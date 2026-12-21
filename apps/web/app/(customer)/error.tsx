'use client';

export default function AccountError({ reset }: { reset: () => void }) {
  return <main className="shell account-page">
    <h1>Account temporarily unavailable</h1>
    <button type="button" className="primary" onClick={reset}>Try again</button>
    <a className="back-link" href="/">Back to bCarz</a>
  </main>;
}
