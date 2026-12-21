# bCarz mobile app

Flutter customer app for bCarz — chauffeur-driven car rental in Dhaka, Bangladesh. Full feature parity with the web portal plus an app-exclusive **Live trip status** (auto-refreshing booking timeline, countdown chips and the assigned driver & vehicle card).

## Requirements

- Flutter 3.50+ (stable) — `brew install --cask flutter`
- For running on devices: Xcode (iOS simulator) and/or Android Studio (Android emulator)
- The local demo stack from the workspace root (see below)

## Run the demo stack

The app talks to the API directly (cookie session + `Origin` header), so start Compose with the mobile override that publishes the API:

```bash
docker compose -f compose.yaml -f compose.mobile.yaml down -v   # clean slate applies all migrations + demo seeds
docker compose -f compose.yaml -f compose.mobile.yaml up -d --build
curl -s http://127.0.0.1:4400/v1/booking-catalog | head          # health check
```

## Run the app

```bash
flutter pub get
flutter run            # iOS simulator: talks to http://127.0.0.1:4400/v1
                       # Android emulator: talks to http://10.0.2.2:4400/v1
```

The dev default `Origin` header is `http://localhost:3300` — it must byte-match the backend's `PUBLIC_ORIGIN` (the compose default). A mismatch produces `403 INVALID_ORIGIN`.

### Physical devices

- **Android**: easiest over USB with `adb reverse tcp:4400 tcp:4400` (the app then reaches the host loopback at `127.0.0.1:4400`).
- **iOS**: publish the API on all interfaces instead — in `compose.mobile.yaml` change the `api.ports` entry to `"4400:4000"` — then open the hidden dev settings (Account → Settings → tap the version 7 times) and point the base URL at the Mac's LAN IP. The debug build allows plain HTTP via the debug-only ATS exception and `usesCleartextTraffic`.

### Production

Bake the endpoints at build time:

```bash
flutter build apk  --dart-define=BCARZ_API_BASE=https://api.example.com/v1 --dart-define=BCARZ_ORIGIN=https://example.com
flutter build ipa  --dart-define=BCARZ_API_BASE=https://api.example.com/v1 --dart-define=BCARZ_ORIGIN=https://example.com
```

The `Origin` must equal the backend's `PUBLIC_ORIGIN` exactly; demo mode additionally requires a localhost origin, so production never uses the dev defaults. Map tiles default to the OpenStreetMap standard service (attribution is rendered in the map); production traffic should use a production tile provider via `BCARZ_MAP_TILES`.

## Demo loop to try

1. Sign in with any `01[3-9]XXXXXXXX` number — the app shows the demo code `123456` (Bangla-digit keypad input also works).
2. Complete the profile (name, optional email) on first sign-in.
3. Book a City Package (Dhaka → Dhaka), pick regions, addresses, a future date/time and a vehicle class → Continue → review the fare (30% advance, cancellation deadline) → Book trip → the hold appears with a countdown chip and the booking code `BC-…`.
4. "Confirm booking" (demo mode) instantly confirms; the live status timeline advances and the driver & vehicle card shows the assigned driver with call/copy actions.
5. My Bookings → filters, pagination, cancel (before the deadline → simulated refund), Bangla/English toggle (Bengali digits everywhere).

## Tests and checks

```bash
flutter analyze   # 0 issues
flutter test      # money/phone/date formats, draft restore rules, error-map completeness, models
pnpm test         # backend suite from the workspace root
```

`tool/smoke_e2e.sh` at the workspace root exercises the full API contract (sign-in → quote → hold → demo payment → assignment → cancel) against the running stack.

## Project layout

```
lib/
├── main.dart, app.dart        # bootstrap, language, theme, splash removal
├── config/app_config.dart     # base URL + Origin resolution (dart-define / dev settings)
├── api/                       # dio client with cookie jar + Origin header + typed APIs
├── models/                    # exact API payload shapes (camelCase + snake_case rows)
├── state/                     # Riverpod providers: session, catalog, draft, live booking polling
├── i18n/                      # t(en, bn) helper, domain labels, error-code message map
├── theme/                     # brand tokens (midnight #141A24, cobalt #245BEE, warm white #FCFCFA)
├── format/                    # paisa money, Dhaka dates, phone normalization
├── routing/                   # go_router with sign-in/profile guards
├── features/                  # screens: home booking flow, sign-in, bookings, live detail,
│                              #   payment status, account, profile + saved addresses, support, info
└── widgets/                   # skeleton, status pill, booking ID chip, error/empty states
```

## Release checklist

- [ ] Set `BCARZ_API_BASE` / `BCARZ_ORIGIN` dart-defines to the production HTTPS origin.
- [ ] Confirm the backend `PUBLIC_ORIGIN` matches exactly; demo mode must be disabled in production.
- [ ] Register app deep links for the hosted-checkout return and Google/Apple OAuth callbacks (deferred; the app currently detects checkout completion via lifecycle resume + booking polling).
- [ ] Point `BCARZ_MAP_TILES` at a production tile provider that supports OpenStreetMap attribution.
- [ ] Run `flutter build` for both platforms from a clean `pub get`.
