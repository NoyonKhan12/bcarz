# `openapi.json`

Generated from the live NestJS route metadata — see
`apps/backend/src/generate-openapi.ts` — not hand-written. Regenerate with:

```sh
pnpm --filter @bcarz/backend build
pnpm --filter @bcarz/backend generate:openapi
```

(`generate:openapi` runs against the compiled `dist/`, so build first. It needs
`DATABASE_URL` set to *some* connection string — the generator never actually
connects, `pg.Pool` only does that lazily — so any value works, including one
pointing nowhere.)

CI regenerates this file on every run and fails if the checked-in copy differs
(`.github/workflows/ci.yml`, "Check OpenAPI contract is up to date" step) — a
controller's route shape can't silently drift from what's checked in.

## Current fidelity — what's accurate and what isn't yet

**Accurate and enforced**: every path, HTTP method, and path/query parameter
name — including correct `required: true/false` for query parameters, which
needed explicit `@ApiQuery(...)` decorators throughout the controllers because
this codebase validates request shapes manually (`unknown`-typed params with
runtime guards) rather than with `class-validator` DTOs, so Nest's decorator-only
introspection can't infer parameter optionality or body/response shape from the
TypeScript types alone the way it can from a decorated DTO class.

**Not yet populated**: request body and response body schemas are empty for
every endpoint (`requestBody` is absent; `responses["200"].schema` is absent).
This isn't an oversight so much as a scope line drawn deliberately: hand-writing
an accurate inline schema for all ~44 POST/PATCH endpoints by reading each
handler's validation logic is real, error-prone transcription work at this
scale, and a schema that's subtly wrong is worse than no schema — it's a false
contract. The lower-risk, zero-duplication fix is `@nestjs/swagger`'s official
CLI plugin, which derives `@ApiBody`/`@ApiResponse` straight from a route's own
TypeScript parameter/return types (no decorators, no hand transcription, no
drift between the type and the doc) — but it requires a TS compiler plugin
host (`nest build`, or `ts-patch`/`ttypescript` in front of a plain `tsc`
pipeline), which this backend deliberately doesn't use today (it builds via a
plain `tsc -p tsconfig.json` to keep the pipeline simple and compatible with
the strip-only-TS test execution path — see the `bCarz test/TS constraint`
convention). Adopting it is a reasonable next step, not done as part of this
pass.

**Practical effect on the generated web client** (`apps/web/app/api-types.ts`,
generated via `openapi-typescript`): path and query parameters are genuinely
typed and will catch a renamed/removed param or a wrong HTTP method at compile
time. Request and response bodies type as `unknown` until the gap above is
closed — they don't yet replace manual response-shape assumptions at call
sites, only the request target itself.
