# bCarz — Product Architecture and Build Guide

**Version 1.1 · 9 December 2026 · Bangladesh**

## 1. Product scope and launch assumptions

Launch bCarz as a Dhaka-first, chauffeur-driven rental service with a centrally managed fleet and scheduled bookings. Support city packages, airport transfers and selected interdistrict routes. Instant confirmation applies to routes with published rates and verified inventory. Send unsupported routes to a request-a-quote queue with a response deadline. This is an operator-first rollout assumption. A partner marketplace, self-drive and nationwide fulfillment each introduce separate operational requirements.

| Audience | Launch experience | Follow-on capability |
|---|---|---|
| Customer | Search by pickup, destination, date and passenger count. Compare class, seats, luggage and inclusions. Book with phone OTP, pay an advance or full amount where configured, view status, cancel and download receipt. | Corporate profiles, recurring rentals, saved addresses, self-drive eligibility, native app |
| Driver | Mobile job list, accept or decline, call dispatch, open navigation, mark arrival and start/end trips, report incidents. | Fleet telematics, offline photo sync, background location with consent |
| Dispatcher | Daily schedule, vehicle/driver assignments, maintenance blocks, manual quotes, late pickup alerts, substitutions and breakdown handling. | Multi-branch rebalancing, partner capacity and assignment suggestions |
| Finance and support | Collection records, balances due, refunds, settlement reconciliation, booking timeline and customer support. | Corporate invoicing, credit controls and partner settlement statements |
| Fleet administrator | Vehicle classes, vehicles, branch coverage, documents, maintenance and configurable rates. | Supplier onboarding, approval controls and utilization analytics across branches |

Prioritize a booking UI that works on mobile data. Show the BDT total, advance due, balance due and the cancellation deadline before payment. Ship Bangla and English from day one, with the language persisted across booking and notifications. Support structured division/district/upazila or Dhaka area, map pin, landmark and customer instructions. For airport pickups, capture terminal and flight reference and show the included waiting period. Keep support contact and the booking reference visible throughout checkout.

## 2. Recommended architecture

| Layer | Choice | Reason |
|---|---|---|
| Customer, driver and staff interfaces | Next.js, React and TypeScript. Mobile-first web for customers and drivers, with a protected operations interface. | One frontend stack. Server-render catalog pages, while availability and booking status come from live API calls. |
| Application | NestJS and TypeScript on a supported Node.js LTS release, versioned REST/OpenAPI, `pg` with SQL migrations | A shared API for the customer, driver and staff interfaces, with room for Flutter and corporate clients. Pin compatible runtime and package releases before coding. |
| Storage | Managed PostgreSQL with `btree_gist`, private S3-compatible object storage | PostgreSQL enforces reservation conflicts and stores financial records. Object storage holds receipts, documents and trip photos. |
| Background jobs | A worker from the same backend codebase using a PostgreSQL outbox | Persist business changes and outgoing work together. Scale HTTP and worker processes independently if workload requires it. |
| Optional optimization | Redis for short-lived caching and distributed rate limits, PostGIS for spatial queries | Add after profiling or when geographic coverage rules justify it. Booking allocation stays in PostgreSQL. |
| Integrations | Hosted SSLCOMMERZ checkout, SMS provider, maps provider, email provider | Provider adapters keep merchant checkout, address search and delivery failures out of booking rules. |
| Deployment | Docker, managed container hosting, managed database, object storage, CDN and TLS edge | Small production footprint, repeatable rollouts and a clear path to horizontal scaling. |

```mermaid
flowchart TD
  A["Customer and driver web"] --> C["NestJS API"]
  B["Operations console"] --> C
  C --> D["PostgreSQL"]
  E["Background worker"] --> D
  C --> F["Private object storage"]
  C --> G["Hosted checkout"]
  G --> C
  E --> H["SMS and email"]
  C --> I["Maps"]
```

Build a modular monolith. Each module owns its tables and exposes application commands or queries to other modules. Booking orchestrates availability and price snapshots in a local transaction. Payments owns provider calls, money records and reconciliation. Dispatch owns driver assignments and trip records. Keep external network calls outside database transactions. Use NestJS modules for domain boundaries and inject gateway, SMS, maps and storage adapters behind application interfaces. Validate request DTOs at the API boundary and enforce customer ownership and staff or driver scope in the application layer. Use a single checked-out PostgreSQL connection per transaction so reservation updates, payment posting and outbox inserts commit together.

| Module | Owns |
|---|---|
| Identity | Customer OTP, staff and driver identities, sessions, permissions and branch scope |
| Catalog and fleet | Branches, classes, vehicles, driver profiles, documents and maintenance records |
| Coverage and pricing | Zones, routes, packages, rate rules, add-ons, quote snapshots and cancellation policy versions |
| Booking and inventory | Holds, booking lifecycle, vehicle reservations, modifications and inventory conflict enforcement |
| Dispatch | Driver reservations, job acceptance, assignment swaps, trip events and incidents |
| Billing and payments | Payment obligations, attempts, transaction records, refunds, receipts, cash and settlements |
| Messaging and support | Outbox delivery, templates, support cases and notification history |
| Reporting and audit | Operational projections, daily exports and append-only actor/action history |

## 3. Availability, pricing and trip operation

### Booking lifecycle

1. Search by service type, pickup window and class. Display availability as indicative until a hold succeeds.
2. Issue an expiring quote with the price version, route/package, pickup and expected return times, inclusions and amount due.
3. After phone verification, create a short hold, initially 10 minutes, and reserve a concrete vehicle. Serially expire stale holds when selecting a vehicle, with a background sweep for cleanup. Reserve a driver for instant checkout when qualified driver capacity can be guaranteed. Otherwise route the request through dispatcher acceptance before offering checkout. Show the vehicle class to the customer and allow an equivalent or approved upgrade substitution.
4. Once the required advance or full amount is verified, confirm the booking and notify the customer. Cash-enabled bookings require an explicit policy and dispatch acceptance before confirmation. A payment success screen can show “Verifying payment” while checks run.
5. Dispatch assigns or reassigns resources, confirms with the driver and records arrival. A trip starts with a customer pickup code or an audited dispatcher override. Record actual timestamps, odometer and approved extras. Complete the trip, collect any balance and issue the final receipt.
6. A modification produces a fresh quote. Reserve the replacement window and release the old one atomically when the change is accepted. If additional payment is needed, retain the original allocation and place an expiring hold on any newly required resource or time interval. For the same resource, hold only the additional time outside the existing reservation. On verified payment, consolidate the old allocation and change hold into the new window in one transaction. If the hold expires, preserve the original booking and queue any late change payment for return.
7. If a driver declines or a car breaks down, find a substitute using the same reservation checks. Retain the original assignment until the swap succeeds. Notify the customer of material changes and provide cancellation or support resolution if service cannot be delivered.

Track separate states for booking (`HELD`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `EXPIRED`, `NO_SHOW`), driver assignment (`OFFERED`, `ACCEPTED`, `DECLINED`, `RELEASED`) and payment obligations. An expired booking can still have a late verified collection pending refund.

### Preventing double bookings

Use a common reservation table for vehicles and drivers. Add a PostgreSQL exclusion constraint equivalent to `EXCLUDE USING gist (resource_type WITH =, resource_id WITH =, occupied_window WITH &&) WHERE (active)`, with non-null keys and a positive-length `tstzrange`. Use half-open windows `[start,end)` with cleanup, turnaround and repositioning time included. Maintenance and driver unavailability use the same mechanism. Index expired holds separately. Use deterministic resource lock ordering and handle race conflicts with a fresh candidate transaction or a 409 response. Checkout, expiry and cancellation serialize on the booking row and recheck state inside the transaction. Cache never decides who wins a reservation. PostgreSQL range documentation is linked in section 9.

Store instants in UTC and display or evaluate local booking rules using `Asia/Dhaka`. Normalize domestic phone input to `+880` international format and accept Bangla numerals in user input where appropriate. Keep location names and addresses in Unicode.

### BDT price and policy model

Store integer paisa in `BIGINT`, use explicit decimal rounding for rate calculations and send provider amounts in its expected decimal format. Quote rows freeze base fare, overtime/mileage rates, included kilometers and hours, driver allowance or overnight stay, delivery or airport pickup, tolls, parking, discounts and applicable taxes. Disclose fuel policy and which extras are included, estimated or separately chargeable. Finance confirms tax and invoicing rules before rates are published.

Illustrative quote only. A ৳4,500 package plus ৳500 in pickup and estimated toll fees gives a ৳5,000 quoted total. At a 30% advance, collect ৳1,500 and show ৳3,500 as the estimated balance. A later approved actual toll change becomes a separate adjustment with evidence and appears on the final receipt. Store cancellation rules by version, with cutoff time, retained amount and refund eligibility recorded at booking.

## 4. Bangladesh payments and finance operations

Start with SSLCOMMERZ hosted checkout in BDT. Enable bKash, Nagad and debit/credit cards according to the exact channels approved and tested on the production merchant account. Assess direct bKash only if there is a business case for a dedicated integration. Add permitted cash-at-pickup or cash-after-trip for selected bookings and bank-transfer invoicing for vetted corporate accounts in a later phase. Keep transfer proof in a review queue until bank receipt is confirmed.

| Step | Required implementation |
|---|---|
| Initiation | Store a payment obligation for advance, full fare or final balance. Persist each attempt with a unique provider transaction reference before creating a hosted checkout session. Return the existing result on a retry. Resolve unknown session outcomes by provider lookup or reconciliation before exposing a new payable attempt. |
| Return and notification | Treat browser redirects as UI signals. Persist callback/IPN details with redaction and deduplication. Validate server-to-server with the provider and match merchant context, transaction reference, BDT and exact amount. Route provider risk flags and mismatches to finance review. |
| Posting | In one transaction, lock the booking and obligation, post a unique collection entry, apply it to the balance and confirm only when policy and active capacity permit. Persist the notification task in the same transaction. Duplicate or out-of-order events cannot reverse a verified collection. |
| Late or duplicate collection | Record actual money received even when the booking expired or a separate attempt already paid it. Put the unapplied amount in a finance exception queue for return, with an audit trail. |
| Refund | Record the requested amount, reason and approval. Reserve that refundable amount under lock to prevent overlapping refunds. Call the provider through a retry-safe worker, store its refund reference, query unresolved results before retrying and update status only on verified outcomes. Use a controlled manual resolution when a channel does not support the required refund action. |
| Reconciliation | Compare provider statement transactions, refunds, fees and net settlement with internal entries and bank credit. Queue mismatches by day and reference. Cash requires collector, receipt and daily handover verification. Expose refund status to the customer. |

The payment subledger records collections, allocations, refunds, adjustments, fees and settlements separately. Use append-only reversal entries for financial corrections. Route deposits for self-drive to a distinct refundable obligation when that product launches. Validate any authorization or deposit-return capabilities directly with the selected merchant provider.

## 5. Data and API design

| Main records | Relationships and integrity |
|---|---|
| `users`, `role_grants`, `customers`, `drivers` | Scoped staff roles and normalized phone identity. Limit driver/customer data exposure by assignment and booking ownership. |
| `branches`, `vehicle_classes`, `vehicles`, `fleet_documents` | Branch owns inventory and service coverage. Vehicles belong to a class. Store expiring document metadata and a private object key. |
| `service_zones`, `rate_cards`, `quotes`, `quote_lines` | Persist versioned price inputs and immutable output lines. Store package version and quote expiry. |
| `bookings`, `booked_stops`, `resource_reservations` | Booking has customer, quote and ordered stops. Multiple reservation rows support vehicle/driver changes; maintenance rows can point to fleet blocks. |
| `assignments`, `trip_events`, `incidents` | Keep a history of dispatcher changes. Use client event IDs for trip-action retries and server timestamps for acceptance order. |
| `payment_obligations`, `payment_attempts`, `collections`, `refunds`, `settlements` | Each obligation can have multiple attempts. Uniquely constrain external collections and refund references within a provider/merchant account. |
| `provider_events`, `outbox_events`, `idempotency_records`, `audit_events` | Persist external events, durable work, client command deduplication and actor/action history. |

| Endpoint | Purpose |
|---|---|
| `GET /v1/availability` | Read-only search by service, pickup, drop-off and date window. |
| `POST /v1/quotes` | Return quote ID, immutable BDT breakdown, expiry and terms. |
| `POST /v1/bookings` | Create a hold from a valid quote. Return booking reference and expiry. |
| `GET /v1/bookings/{id}` | Owner or scoped staff reads booking, trip and payment summary. |
| `POST /v1/bookings/{id}/payment-attempts` | Return hosted checkout URL and attempt ID for a specific obligation. |
| `POST /v1/webhooks/sslcommerz` | Receive IPN for durable processing and provider verification. |
| `POST /v1/bookings/{id}/changes` | Request a reprice and create a proposed change. |
| `POST /v1/bookings/{id}/changes/{changeId}/acceptance` | Accept the new terms and activate the change when its payment and allocation conditions are met. |
| `POST /v1/bookings/{id}/cancellations` | Apply snapshotted cancellation policy and initiate approved refund work. |
| `POST /v1/ops/bookings/{id}/assignments` | Assign or swap fleet and driver resources with scoped authorization. |
| `POST /v1/driver/jobs/{id}/events` | Submit acceptance, arrival, start, end or incident events. |
| `POST /v1/finance/payments/{id}/refunds` | Create a refund request for finance approval. |

Publish request/response schemas and examples in OpenAPI before parallel frontend and backend implementation. Use `@nestjs/swagger` to publish the implemented contract and check it in CI. Generate a TypeScript client for Next.js and use the same versioned contract for a future Flutter client. For write commands, key idempotency by authenticated actor and operation, store a request hash and replay the original response. Reject the same key for different data. Return structured error codes such as `QUOTE_EXPIRED`, `AVAILABILITY_CHANGED` and `PAYMENT_PENDING`. Use fixed codes for localization. Paginate operational lists and enforce resource-level authorization on every read and write.

## 6. Reliability, security and production operation

- Use an SMS provider that can provision and test a Bangladesh sender identity. Implement short OTP expiry, bounded attempts and resend throttles. Use MFA for staff, branch-scoped role checks, finance-specific permissions and audited manual overrides.
- Use hosted checkout so card data and mobile financial service credentials stay on provider screens. Encrypt stored data, manage credentials per environment, redact callback and notification logs and use private object keys with short-lived authorized links. Collect only the identity and trip data required by the service. Establish retention and deletion policies before collecting identity documents.
- Record driver/vehicle document expiry and block assignment for operators or vehicles outside the approved rules. Ask a Bangladesh adviser and insurer to confirm commercial-use requirements, licensing, permit applicability, coverage, tax/VAT, invoicing, cancellation disclosures and data obligations for the chosen rental model. The BRTA portal is a verification starting point.
- Use structured logs, request/booking correlation IDs, OpenTelemetry tracing and dashboards for hold conflicts, webhook verification delay, stuck outbox work, driver unassignment, refund age and settlement mismatches. Page operations for service failures and finance for unresolved money movement.
- Workers claim due jobs by short lease, use bounded backoff and surface terminal errors for reprocessing. Delivery is at least once. Persist consumer deduplication where observable, use provider idempotency identifiers where supported and query provider state before retrying uncertain money movement.
- Deploy separate staging and production with distinct merchant keys and SMS configurations. Provision infrastructure as code, run migrations with additive changes first, smoke-test release candidates and retain the previous application image for rollback. Enable point-in-time database recovery and rehearse restoration.
- Suggested pilot targets for planning: p95 search API under 500 ms and hold creation under 800 ms at 30 search requests/sec and 5 booking writes/sec, excluding external calls. Target 99.9% monthly availability for search and booking and verify a 15-minute RPO and 2-hour RTO in a restore drill. Revisit using production demand and vendor latency.

## 7. Build sequence

| Phase | Indicative duration | Exit condition |
|---|---|---|
| Discovery and merchant onboarding | Week 1, with onboarding running in parallel | Approve service zones, fleet model, rate sheet, cancellation policy, cash policy and responsibilities. Request sandbox and production access early. |
| Foundation and fleet | Weeks 2–3 | Environments, auth, roles, fleet calendar, document eligibility, coverage and audit are usable. |
| Search, quotes and booking | Weeks 4–5 | Customer can book a hold; rate snapshot, expiry and concurrent conflict handling pass integration tests. |
| Payments and finance | Weeks 6–7 | Advance, balance, refunds and reconciliation verified in sandbox, including duplicate and delayed notifications. |
| Dispatch and trip lifecycle | Weeks 8–9 | Dispatch can assign, substitute and close a trip end to end. Driver interface works on representative mobile devices. |
| Launch hardening and pilot | Weeks 10–11 | Complete a controlled fleet pilot, test real merchant channel availability, resolve operational exceptions and rehearse rollback and restore. |

Estimate assumes two backend/full-stack engineers, one frontend engineer and shared QA, operations and product time, using parallel work where contracts are stable. Provider onboarding, insurer confirmation and late rate-policy changes may move the launch date. Begin with a small fleet and published routes. Add self-drive, corporate accounts and partner inventory once operations and settlement data establish the need and policies.

Use a pnpm workspace with `apps/web` for Next.js, `apps/backend` for NestJS, `contracts` for OpenAPI and the generated client, and `infra` and `docs` for deployment and operations. Build the NestJS API and standalone worker from the same backend package with separate entry points and container commands. Use a trusted reverse proxy to route the browser’s same-origin `/api/v1` requests to NestJS `/v1`. Keep browser session cookies secure and HTTP-only and protect cookie-authenticated writes against CSRF. The payment IPN endpoint can use the same public edge.

Use versioned SQL migrations for `btree_gist`, reservation constraints and indexes. Run migrations as a release job before starting the new application revision. Use Docker Compose with PostgreSQL and fake provider adapters for local development. In CI, type-check and build both applications, run lint checks and Jest tests, check OpenAPI drift, and exercise HTTP flows with Supertest against a real PostgreSQL instance. Test the Next.js checkout and dispatch journeys with Playwright. Use test data in staging.

## 8. Pilot acceptance and release ownership

| Scenario | Pass condition |
|---|---|
| Two customers reserve the last car or driver | At most one active allocation for the overlapping window. |
| Vehicle in maintenance, driver off duty or documents expired | Search or checkout excludes the resource and staff sees the eligibility reason. |
| Checkout times out, refreshes or receives repeated IPN | One collection is applied per verified transaction and only one confirmation is sent for the booking event. |
| Payment succeeds after expiry or amount differs | No automatic reservation without valid capacity. Finance sees an exception with the original provider reference. |
| Customer reschedules, cancels or receives a partial refund | Inventory, balance and refund status agree across customer, dispatch and finance views. |
| Driver declines or assigned vehicle breaks down | Dispatch can replace resources with conflict checks, preserve audit history and notify the customer. |
| Outbox worker restarts or SMS fails | Booking state stays correct. Jobs recover and staff can see pending delivery. |
| Staff attempts access outside branch or role | API rejects the action and retains appropriate audit evidence. |
| Slow connection and Bangla checkout | Customer can understand price, retry safely and retrieve a confirmed booking after reconnecting. |
| Live merchant acceptance and restore drill | Each advertised method completes a controlled transaction, with refund/settlement evidence as applicable. Restored records reconcile against the test ledger. |

Operations owns coverage, rates and trip exceptions. Finance owns settlement and refund policy. Engineering owns deployments, data integrity and incident recovery. Product approves customer terms and the pilot exit with each owner. Track search-to-quote conversion, checkout completion, on-time pickups, cancellation reasons, refund turnaround, settlement exceptions and vehicle utilization during the pilot.

## 9. Reference documentation

- [SSLCOMMERZ v4 developer guide](https://developer.sslcommerz.com/doc/v4/index.html) — checkout session, IPN validation, transaction queries and refund interfaces.
- [SSLCOMMERZ product site](https://sslcommerz.com/) — gateway and merchant onboarding.
- [bKash business services](https://www.bkash.com/en/business) — merchant and business payment information.
- [BRTA Service Portal](https://bsp.brta.gov.bd/) — driver licensing and vehicle-related service starting point.
- [PostgreSQL 18 range types](https://www.postgresql.org/docs/18/rangetypes.html#RANGETYPES-CONSTRAINT) — range exclusion constraint design.
- [NestJS standalone applications](https://docs.nestjs.com/standalone-applications) and [NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction) — worker entry point and API contract.
