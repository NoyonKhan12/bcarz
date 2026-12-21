'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { PaymentAction } from './payment-action';
import { BookingId } from './booking-id';
import { api, ApiError } from './auth-client';
import type { TripLocation } from './trip-map';

type Fare = { total: string; advance: string; balance: string };
type Quote = { id: string; cancellationAt: string; farePaisa: Fare };
type Booking = { id: string; booking_code: string; status: string; expires_at: string };
type Search = { service: string; pickup: string; destination: string; at: string; returnAt?: string; pickupRegion?: string; dropoffRegion?: string; pickupLocation: TripLocation; dropoffLocation: TripLocation };

function post<T>(path: string, body: object) {
  return api<T>(path, { body });
}

function errorCode(failure: unknown) {
  if (failure instanceof ApiError) return failure.status === 401 ? 'SIGN_IN_REQUIRED' : failure.message;
  return 'REQUEST_FAILED';
}

export function Checkout({ search, vehicleClass, language, money, onlinePayments }: {
  search: Search; vehicleClass: string; onlinePayments: boolean; language: 'en' | 'bn'; money: (paisa: string) => string;
}) {
  const bn = language === 'bn';
  const [quote, setQuote] = useState<Quote>();
  const [booking, setBooking] = useState<Booking>();
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [quoteError, setQuoteError] = useState('');
  const [bookingError, setBookingError] = useState('');
  const paymentHeading = useRef<HTMLHeadingElement>(null);
  const quoteBody = JSON.stringify({ ...search, vehicleClass });
  // Stable per (quoteBody, attempt) so an aborted-and-immediately-refired effect (e.g. React
  // Strict Mode) safely replays the same quote instead of creating a duplicate; a deliberate
  // retryQuote() bumps attempt and gets a fresh key since it's a genuinely new request.
  const idempotencyKey = useMemo(() => crypto.randomUUID(), [quoteBody, attempt]);
  const error = quoteError || bookingError;
  // Stable per quote so a retried bookTrip() for the same quote (e.g. after a network error that
  // left the server-side booking uncertain) replays the original booking instead of erroring.
  const bookingKey = useMemo(() => crypto.randomUUID(), [quote?.id]);

  useEffect(() => {
    const controller = new AbortController();
    api<Quote>('quotes', {
      body: { ...JSON.parse(quoteBody), idempotencyKey },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    }).then(result => {
      if (!controller.signal.aborted) setQuote(result);
    }).catch(failure => {
      if (!controller.signal.aborted) setQuoteError(errorCode(failure));
    });
    return () => controller.abort();
  }, [quoteBody, attempt, idempotencyKey]);

  useEffect(() => {
    if (booking) paymentHeading.current?.focus();
  }, [booking]);

  const label = (en: string, bangla: string) => bn ? bangla : en;
  const formatDate = (time: string) => new Intl.DateTimeFormat(bn ? 'bn-BD' : 'en-BD', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
  }).format(new Date(time));

  async function bookTrip(quoteId: string) {
    setBookingError('');
    setPending(true);
    try { setBooking(await post<Booking>('bookings', { quoteId, idempotencyKey: bookingKey })); }
    catch (failure) { setBookingError(errorCode(failure)); }
    finally { setPending(false); }
  }

  function retryQuote() {
    setQuote(undefined);
    setQuoteError('');
    setBookingError('');
    setAttempt(current => current + 1);
  }

  return <div className="checkout" aria-busy={pending || (!quote && !quoteError)}>
    {!quote && !quoteError && <p className="fare-loading" role="status">{label('Loading your fare…', 'ভাড়া হিসাব করা হচ্ছে…')}</p>}
    {quote && !booking && <section className="fare-review" aria-labelledby="fare-review-title">
      <h4 id="fare-review-title">{label('Fare breakdown', 'ভাড়ার বিবরণ')}</h4>
      <dl className="fare-breakdown">
        <div><dt>{search.returnAt ? label('Total fare for both legs', 'যাওয়া ও আসার মোট ভাড়া') : label('Total fare', 'মোট ভাড়া')}</dt>
          <dd>{money(quote.farePaisa.total)}</dd></div>
        <div><dt>{label('Balance after advance', 'অগ্রিমের পর বাকি')}</dt><dd>{money(quote.farePaisa.balance)}</dd></div>
      </dl>
      <dl className="fare-deadline">
        <div>
          <dt>{label('Cancellation deadline', 'বাতিল করার শেষ সময়')}</dt>
          <dd><time dateTime={quote.cancellationAt}>{formatDate(quote.cancellationAt)}</time> · {label('Dhaka time', 'ঢাকা সময়')}</dd>
        </div>
      </dl>
      <div className="fare-review-action">
        <dl>
          <div><dt>{label('Advance to Pay', 'অগ্রিম দিতে হবে')}</dt><dd>{money(quote.farePaisa.advance)}</dd></div>
        </dl>
        {bookingError !== 'QUOTE_EXPIRED' &&
          <button type="button" className="primary" disabled={pending} onClick={() => bookTrip(quote.id)}>
            {pending ? label('Reserving your trip…', 'যাত্রা সংরক্ষণ করা হচ্ছে…') : label('Book trip', 'ট্রিপ বুক করুন')}
          </button>}
      </div>
    </section>}
    {booking && quote && <section className="checkout-booking" aria-labelledby="checkout-payment-title">
      <header className="payment-heading">
        <h3 id="checkout-payment-title" tabIndex={-1} ref={paymentHeading}>{label('Payment', 'পেমেন্ট')}</h3>
        {booking.status === 'HELD' && <span className="booking-status booking-status-held">{label('Awaiting payment', 'পেমেন্টের অপেক্ষায়')}</span>}
      </header>
      <BookingId id={booking.booking_code} language={language} />
      {booking.status === 'HELD' && <dl className="checkout-payment-details">
          <div className="checkout-advance"><dt>{label('Advance to Pay', 'অগ্রিম দিতে হবে')}</dt><dd>{money(quote.farePaisa.advance)}</dd></div>
          <div><dt>{label('Total fare', 'মোট ভাড়া')}</dt><dd>{money(quote.farePaisa.total)}</dd></div>
          <div><dt>{label('Balance after advance', 'অগ্রিমের পর বাকি')}</dt><dd>{money(quote.farePaisa.balance)}</dd></div>
          <div><dt>{label('Reservation expires', 'সংরক্ষণের মেয়াদ শেষ')}</dt><dd><time dateTime={booking.expires_at}>{formatDate(booking.expires_at)}</time></dd></div>
      </dl>}
      {booking.status === 'HELD' && <PaymentAction bookingId={booking.id} enabled={onlinePayments} amount={money(quote.farePaisa.advance)} language={language} />}
      {booking.status === 'CONFIRMED' && <p role="status">{label('Booking confirmed.', 'বুকিং নিশ্চিত হয়েছে।')}</p>}
      {booking.status === 'CANCELLED' && <p role="status">{label('Booking cancelled.', 'বুকিং বাতিল হয়েছে।')}</p>}
      {booking.status === 'EXPIRED' && <p role="status">{label('Reservation expired.', 'সংরক্ষণের মেয়াদ শেষ।')}</p>}
      <a className="language payment-bookings-link" href="/my-bookings">{label('View my bookings', 'আমার বুকিং দেখুন')}</a>
    </section>}
    {error && <p className="message error" role="alert">{
      error === 'AVAILABILITY_CHANGED' ? label('This car could not be reserved for that time. Edit the trip and choose another pickup time.', 'এই সময়ে গাড়িটি সংরক্ষণ করা যায়নি। যাত্রার সময় পরিবর্তন করুন।')
      : error === 'INVALID_RETURN_TIME' ? label('Choose a return time within the window shown in your trip details.', 'যাত্রার বিবরণে দেখানো সময়সীমার মধ্যে ফেরার সময় বেছে নিন।')
      : error === 'RETURN_TIME_OR_RATE_UNAVAILABLE' ? label('This round-trip fare is unavailable for the selected route, vehicle, or return time. Edit your trip to continue.', 'বাছাই করা রুট, গাড়ি বা ফেরার সময়ের জন্য যাওয়া-আসার ভাড়া পাওয়া যাচ্ছে না। চালিয়ে যেতে যাত্রার তথ্য বদলান।')
      : error === 'RATE_UNAVAILABLE' ? label('This fare is no longer available. Edit your trip to choose another option.', 'এই ভাড়া আর পাওয়া যাচ্ছে না। অন্য বিকল্প বেছে নিতে যাত্রার তথ্য বদলান।')
      : error === 'INVALID_CITY_REGION' ? label('Edit the trip and choose valid pickup and drop-off regions.', 'যাত্রার স্থান ও গন্তব্যের সঠিক অঞ্চল বেছে নিন।')
      : error === 'INVALID_DISTRICT_REGION' ? label('Choose a region from the selected district for each stop that needs one.', 'প্রতিটি প্রযোজ্য ঠিকানার জন্য বেছে নেওয়া জেলার একটি অঞ্চল নির্বাচন করুন।')
      : error === 'INVALID_AIRPORT_ROUTE' ? label('Choose an airport and a served area for your transfer.', 'ট্রান্সফারের জন্য একটি বিমানবন্দর ও সেবার আওতায় থাকা এলাকা বেছে নিন।')
      : error === 'INVALID_TRIP_LOCATION' ? label('Check the pickup and drop-off addresses and their map locations.', 'যাত্রার স্থান, গন্তব্যের ঠিকানা ও মানচিত্রের অবস্থান যাচাই করুন।')
      : error === 'QUOTE_EXPIRED' ? label('Your fare expired. Refresh it to continue.', 'ভাড়ার মেয়াদ শেষ। চালিয়ে যেতে ভাড়া আবার দেখুন।')
      : error === 'SIGN_IN_REQUIRED' ? <a className="back-link" href="/login?for=booking">{label('Your session expired. Sign in again.', 'সেশনের মেয়াদ শেষ। আবার সাইন ইন করুন।')}</a>
      : label('Could not complete this step. Check your details and try again.', 'এই ধাপটি সম্পন্ন হয়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।')
    }</p>}
    {(quoteError && quoteError !== 'SIGN_IN_REQUIRED' || bookingError === 'QUOTE_EXPIRED') &&
      <button className="language" onClick={retryQuote}>{label('Refresh fare', 'ভাড়া আবার দেখুন')}</button>}
  </div>;
}
