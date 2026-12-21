#!/bin/bash
# End-to-end smoke test of the bCarz customer API contract against the local demo stack.
# Mirrors exactly what the Flutter app will do. Requires: DEMO_CHECKOUT=true stack running
# via compose.yaml + compose.mobile.yaml (API on 127.0.0.1:4400).
set -euo pipefail

BASE=http://127.0.0.1:4400/v1/
ORIGIN=http://localhost:3300
JAR="$TMPDIR"/bcarz_smoke_cookies.txt
rm -f "$JAR"
PHONE=$(printf '01712%06d' $(( $(date +%s) % 1000000 )))  # unique 11-digit BD number per run

api() { # method path [json-body]
  local method=$1 path=$2 body=${3:-}
  if [ -n "$body" ]; then
    curl -sS -b "$JAR" -c "$JAR" -H "Origin: $ORIGIN" -H 'Content-Type: application/json' \
      -X "$method" -d "$body" "$BASE$path"
  else
    curl -sS -b "$JAR" -c "$JAR" -H "Origin: $ORIGIN" -X "$method" "$BASE$path"
  fi
}

step() { printf '\n=== %s\n' "$1"; }

step "1. phone challenge (demo code)"
api POST auth/phone/challenges "{\"phone\":\"$PHONE\"}"; echo

step "2. verify OTP 123456 -> session cookie"
api POST auth/phone/verification "{\"phone\":\"$PHONE\",\"code\":\"123456\"}"; echo

step "3. session probe"
api GET auth/session; echo

step "4. complete profile (gate)"
api POST auth/profile "{\"fullName\":\"Smoke Tester\"}"; echo

step "5. quote: city dhaka->dhaka sedan, tomorrow 10:30 Dhaka time"
AT=$(python3 -c "
import datetime, json
d = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=1)
# 10:30 Dhaka = 04:30 UTC; build a future instant like the app does
pickup = (d.replace(hour=4, minute=30, second=0, microsecond=0)).isoformat().replace('+00:00','Z')
# ensure format with milliseconds
print(pickup)
")
# backend needs .SSSZ — python isoformat gives .SSSSSS or plain; normalize:
AT=$(python3 -c "
import datetime
d = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=2)).replace(hour=4, minute=30, second=0, microsecond=0)
print(d.strftime('%Y-%m-%dT%H:%M:%S') + '.000Z')
")
QUOTE=$(api POST quotes "{\"service\":\"city\",\"pickup\":\"dhaka\",\"destination\":\"dhaka\",\"vehicleClass\":\"sedan\",\"at\":\"$AT\",\"pickupRegion\":\"banani\",\"dropoffRegion\":\"gulshan-1\",\"pickupLocation\":{\"address\":\"House 12, Road 5, Banani\"},\"dropoffLocation\":{\"address\":\"Gulshan Avenue\"}}")
echo "$QUOTE"
QUOTE_ID=$(echo "$QUOTE" | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')

step "6. hold from quote"
HOLD=$(api POST bookings "{\"quoteId\":\"$QUOTE_ID\"}")
echo "$HOLD"
BOOKING_ID=$(echo "$HOLD" | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')

step "7. demo payment"
api POST "bookings/$BOOKING_ID/demo-payment"; echo

step "8. assignment (driver + vehicle)"
api GET "bookings/$BOOKING_ID/assignment"; echo

step "9. booking read (status CONFIRMED, paid_paisa set)"
api GET "bookings/$BOOKING_ID" | python3 -c 'import sys,json; b=json.load(sys.stdin); print({k:b[k] for k in ("status","booking_code","paid_paisa","total_paisa","advance_paisa")})'

step "10. cancel confirmed booking (within deadline -> refund)"
api POST "bookings/$BOOKING_ID/cancellations" '{}'; echo

step "11. assignment after cancel (expect 404)"
api GET "bookings/$BOOKING_ID/assignment"; echo

step "12. final booking read (CANCELLED + refund)"
api GET "bookings/$BOOKING_ID" | python3 -c 'import sys,json; b=json.load(sys.stdin); print({k:b[k] for k in ("status","refunded_paisa")})'

printf '\nALL STEPS COMPLETED\n'
