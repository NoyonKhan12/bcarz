# bCarz

This workspace contains the direct booking and hosted advance checkout for the chauffeur-driven rental service in the architecture guide.

## Mobile app

A Flutter customer app for Android and iPhone lives in `apps/mobile` (pnpm ignores it — it has no package.json). It has full feature parity with the web portal plus an app-exclusive live trip status: an auto-refreshing booking timeline, hold/cancellation/pickup countdown chips, and the assigned driver and vehicle card served by `GET /v1/bookings/:id/assignment`.

Start the stack with the mobile override so the API is reachable directly (native clients bypass the web proxy):

```bash
docker compose -f compose.yaml -f compose.mobile.yaml up -d --build   # API on 127.0.0.1:4400
```

Then run the app from `apps/mobile` (`flutter run`; iOS simulator uses `127.0.0.1:4400`, the Android emulator uses `10.0.2.2:4400`). The dev `Origin` header defaults to `http://localhost:3300` and must byte-match the backend's `PUBLIC_ORIGIN`; production endpoints are passed with `--dart-define=BCARZ_API_BASE=… --dart-define=BCARZ_ORIGIN=…`. See `apps/mobile/README.md` for the full guide, the demo loop (sign in with any `01[3-9]XXXXXXXX` number, demo code `123456`, "Confirm booking" pays the advance in demo mode), device setups, and the release checklist. `apps/mobile/tool/smoke_e2e.sh` exercises the complete API contract against the running stack.

## Run with Docker

Run `docker compose up -d --build` and open http://localhost:3300. The operations console is at http://localhost:3300/admin. PostgreSQL is published on loopback port 55432 for local development.

## Search visibility

The web app serves a sitemap at `/sitemap.xml`, crawler rules at `/robots.txt`, canonical page URLs, Open Graph metadata, and structured data for bCarz's Dhaka car-rental service. For a public deployment, set `PUBLIC_ORIGIN` to the exact canonical HTTPS website origin before building and deploying; Compose passes it to the web build as `NEXT_PUBLIC_SITE_URL`. The local default is `http://localhost:3300` and must not be used as the production origin. Submit the production sitemap URL to Google Search Console and Bing Webmaster Tools after the domain is verified.

## Operations console

The staff console lives inside the same web and API services under `/admin`. It offers an operational dashboard, booking search and staff cancellation, the customer inquiry queue, fleet enablement and eligibility, versioned rate-card publishing, the payment review queue and checkout attempts, customer profiles, outbox visibility, and an append-only audit log of every console mutation.

Staff sign in with an email and password; scrypt hashes and server-side sessions live in PostgreSQL, and the session cookie is HTTP-only with `SameSite=Strict`. The API is reachable only through the web proxy in Compose, and console mutations require the browser origin to match `PUBLIC_ORIGIN`. Administrators manage rate publication and additional console accounts; staff accounts handle bookings, quotes, inquiries, and fleet. Disabling an account revokes its sessions immediately.

The first administrator is seeded on API start only when `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` are set and no staff account exists yet. Keep those values in the deployment secret store, remove them after the first boot, and rotate the password from the Staff page. Additional accounts are created by an administrator inside the console. The payment review queue is read-only: finance resolves flagged collections in the merchant portal, matching the advance-payment flow above. Rate publishing is transactional — the new version replaces the live fare per route, and customer quotes keep the version they were priced on.

## District fare coverage

The demo seed publishes synthetic fares for every ordered district pair the customer portal's area picker exposes: 40,320 rate versions covering all 64 districts for Inter City and Return trips, priced from road distance (sedan ৳3,500 + ৳108/km using a haversine × 1.3 road factor; mpv 1.64, micro 1.65, hiace 2.0 and coaster 3.25 times the sedan anchor; return trips × 1.6). Like the rest of the demo catalog they load only when `DEMO_CHECKOUT` is enabled, they are illustrative fixtures rather than operator-approved pricing, and the original hand-tuned Dhaka–Gazipur and Dhaka–Narayanganj fares win where both exist. They must be replaced with approved rates before any live rollout. The console Rates page filters by service, publication state and zone, and paginates at 200 rows because of the volume.

## Run the apps outside Docker

1. Install a supported Node.js LTS release, pnpm, and Docker with Compose.
2. Run `pnpm install` from the workspace root.
3. Run `docker compose up -d db` followed by `docker compose run --rm migrate`.
4. Run `pnpm --filter @bcarz/backend build` and start the API with `DATABASE_URL=postgresql://bcarz:local-bcarz@127.0.0.1:55432/bcarz pnpm --filter @bcarz/backend start`.
5. Run `pnpm --filter @bcarz/web dev` and open http://localhost:3000.

The demo catalog contains Dhaka city and Savar packages, airport transfers between Dhaka city and the airport, and interdistrict and return trips from Dhaka to Gazipur and Narayanganj. Vehicle classes come from published route rates. The demo shows Sedan (Private Car), Noah, Micro, Hiace and Coaster where configured. The photos are illustrative and seat counts describe the seeded fleet configuration, excluding the driver. The expanded demo prices and vehicles are synthetic fixtures loaded by Compose when DEMO_CHECKOUT is enabled. Customers sign in on a dedicated page before fare review. The current tab retains trip details during sign-in, and My bookings shows only the signed-in customer’s bookings. The booking transaction checks capacity when they place a hold. Docker Compose disables demo checkout by default. For local testing only, start with `DEMO_CHECKOUT=true docker compose up -d --build` and open http://localhost:3300. Sign in at `/login` or continue from the booking form, then request a code and enter `123456`, review the fare and reserve the trip. Use sandbox merchant credentials to test the hosted payment flow. Cancelling a held booking releases both resources. Cancelling a confirmed demo booking before its deadline records a simulated refund and releases both resources. Demo codes are returned only with DEMO_CHECKOUT enabled. The demo does not send SMS or charge money. Keep DEMO_CHECKOUT disabled in any shared environment. For SMS authentication, configure an HTTPS edge, set PUBLIC_ORIGIN to the exact public origin, and supply TWILIO_VERIFY_SERVICE_SID, TWILIO_API_KEY, and TWILIO_API_SECRET as API environment secrets. Enable SMS Fraud Guard and verify delivery to Bangladesh numbers before rollout. Demo identities and sessions are isolated from SMS identities and sessions.

Run `pnpm test` for the current domain tests.

Pickup and drop-off require a street address or landmark. Customers can add a pin inside the selected service area. Pins and addresses are stored in the quote snapshot and carried into the booking. Date and time use Dhaka time. The local demo uses the OpenStreetMap standard tile service. Set NEXT_PUBLIC_MAP_TILES at web build time for a production tile provider that supports OpenStreetMap attribution. The current service-area rectangles are indicative demo data.

One way offers city, airport and interdistrict services with one scheduled leg. Round trip offers routes and vehicle classes with published round-trip rates. The fare covers both legs, and the return goes from the original drop-off to the original pickup. The return departure must be at least one published travel interval after pickup and within 24 hours. The reservation holds the same vehicle and driver through the return journey and turnaround.

Airport transfers support pickups and drop-offs with separate rates for each direction. The airport area dropdown lists districts in the airport directory and defaults to Dhaka. The airport address fills in when a district has one configured airport. Districts with multiple configured airports offer an airport selector. Local demo fares cover Dhaka city and Hazrat Shahjalal International Airport in both directions. Airport zone IDs are `airport` (Dhaka), `airport-cgp`, `airport-zyl`, `airport-cxb`, `airport-jsr`, `airport-spd`, `airport-rjh`, and `airport-bzl`. Direct bookings require published fares for the chosen direction and vehicle class.

Inter city and round trip stops use searchable area and region selectors, as does the non-airport stop of an airport transfer. The district directory covers all 64 districts. Region options draw from the bundled GeoNames extract, and the map opens near the selected region when a reference point is available. A published rate enables direct booking. The booking form displays an unavailable route message for other district pairs.

New customers must complete their profile after phone verification before creating or viewing bookings. The profile collects a full name and optional email. Saving it returns the customer to the homepage. Accounts created before the profile migration can continue signing in as before.

The Profile menu opens My bookings at /my-bookings and Profile details at /profile. These pages require a verified account.

Signed-in customers can add saved addresses in Profile and reuse them when booking. Optional map locations are stored with the saved address or booking. Use my location asks the browser for permission only when selected. Booking history shows the fare, verified advance payment, and payments that need review.

Selecting a map point saves the exact pin and fills an editable address suggestion. The default reverse lookup uses the offline Bangladesh GeoNames extract. It can identify a nearby locality or landmark, with no street-number guarantee. Set REVERSE_GEOCODER_URL to a trusted, privately hosted Nominatim-compatible reverse endpoint for more detailed addresses. The app uses the offline lookup as a fallback if the configured provider fails.

City Package shows Dhaka City at both ends and requires a region and street address per stop. The city region catalog uses bilingual labels and approximate map centers. Savar and Ashulia use Savar fare zones.

## Online advance payments

Set `SSLCOMMERZ_MODE=live`, `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD` in the API deployment environment. Keep credentials in the deployment secret store. Live mode requires an HTTPS `PUBLIC_ORIGIN` and demo checkout disabled. Point the merchant IPN configuration at `<public origin>/api/v1/webhooks/sslcommerz`. Set `SSLCOMMERZ_CALLBACK_ORIGIN` only if callbacks use a different public HTTPS origin routed to the same API. Customers return to `/payment-return` to check the verified result.

For local testing use `SSLCOMMERZ_MODE=sandbox`, sandbox merchant credentials, and the local demo sign-in at `http://localhost:3300`. Sandbox is limited to local demo mode. A public HTTPS callback origin routed to the local API enables IPN delivery to the test environment. With localhost callbacks, the reconciliation worker can still query the provider for payment status. Test the merchant's approved payment channels before going live.

The method selector uses the channels returned for each hosted session. It can offer bKash, Nagad, Rocket, upay, cards, and selected internet banking methods when enabled for the merchant. The full SSLCOMMERZ payment page remains available for other enabled choices and for sessions that provide no direct method links. Changing the method reuses the existing transaction reference.

Checkout uses one payable transaction reference per obligation. A retry or concurrent request for the same held booking reuses its hosted checkout. The amount comes from the stored quote in integer paisa. Hosted URLs are returned only to the signed-in booking owner, and the application does not collect card or mobile wallet credentials. The browser return and IPN schedule verification. The worker queries the provider and validates each paid transaction before changing booking state. PostgreSQL enforces collection deduplication and atomically posts the advance, confirms the booking, and records a `booking.confirmed` outbox event. Multiple API replicas can claim reconciliation work from the same database using row locks and expiring leases. The worker uses shorter retry intervals on new attempts and backs off over a seven-day reconciliation window. A later notification can reopen reconciliation. Keep the merchant credentials for outstanding attempts available until reconciliation is complete.

When the gateway is unavailable, customers can retry the same checkout from My Bookings while the hold is active or contact booking support. Captures that arrive too late, differ from the expected amount or currency, are flagged for risk, or are distinct duplicate charges are recorded for finance review. They never confirm an expired booking. Online balance collection is outside this advance-payment flow; a completed trip with a balance due records a `BALANCE` payment obligation visible to ops for manual follow-up. Finance can locate review items by short Booking ID and verify them in the merchant portal. Requesting a refund from the booking detail page in the console creates the approval, reserves the refundable amount against the collection, and a worker job calls the provider and tracks the result through to completion; finance can also still refund directly in the merchant portal when needed.

```sql
SELECT 'BC-' || b.booking_number AS booking_id, c.provider, a.transaction_ref,
       c.bank_transaction_id, c.amount_paisa, c.currency, c.disposition, c.recorded_at
FROM payment_collections c
JOIN payment_attempts a ON a.id = c.attempt_id
JOIN payment_obligations o ON o.id = c.obligation_id
JOIN bookings b ON b.id = o.booking_id
WHERE c.disposition <> 'APPLIED'
ORDER BY c.recorded_at DESC;
```

## Customer email, Google and Apple sign-in

Set `PUBLIC_ORIGIN` to the exact public HTTPS origin and disable `DEMO_CHECKOUT` to enable these methods. Configure Twilio Verify for the mobile number check on the first use of a new method. Existing mobile sign-in uses the same process as before.

- **Email**. Set `RESEND_API_KEY`, `AUTH_EMAIL_FROM` (a sender on a verified domain), and a server-only 32-byte hexadecimal `AUTH_EMAIL_OTP_SECRET`. Keep the same code secret on each API replica. Resend delivers the one-time code. Apply per-client rate limiting at the public edge for email, SMS, and OAuth initiation routes.
- **Google**. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for a Google web OAuth client. Register `<public origin>/api/v1/auth/oauth/google/callback` as an authorized redirect URI.
- **Apple**. Set `APPLE_CLIENT_ID` (Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` (the Sign in with Apple private PEM key, with escaped line breaks if needed). Register the domain and `<public origin>/api/v1/auth/oauth/apple/callback` as the return URL. Route the cross-site POST to the API.

Keep credentials in deployment secrets. A verified email code or a provider's verified subject proves control of that identity. First-time users link it by verifying their mobile number in the same browser. The verified identity can then sign in directly on subsequent visits. The contact email in a customer profile is independent of sign-in identity and cannot grant account access.
