#!/usr/bin/env bash
# Phase 14 checks: booking and the appointment workflow.
# Needs the server running. Run it from anywhere: it moves to the project folder,
# because it cleans up its test appointments straight in the database at the end.
cd "$(dirname "$0")/.." || exit 1
BASE="${BASE:-http://localhost:3000}"
CLIENT=$(mktemp); CLIENT2=$(mktemp); STYLIST=$(mktemp); ADMIN=$(mktemp)
PASS=0; FAIL=0

check() {   # check "description" "expected" "actual"
    if [ "$2" = "$3" ]; then echo "✅ $1"; PASS=$((PASS+1))
    else echo "❌ $1 (expected: $2, got: $3)"; FAIL=$((FAIL+1)); fi
}
has() {     # has "description" "text to find" "page"
    if grep -qF -- "$2" <<< "$3"; then echo "✅ $1"; PASS=$((PASS+1))
    else echo "❌ $1 (missing: $2)"; FAIL=$((FAIL+1)); fi
}
hasnt() {   # hasnt "description" "text that must NOT be there" "page"
    if grep -qF -- "$2" <<< "$3"; then echo "❌ $1 (found: $2)"; FAIL=$((FAIL+1))
    else echo "✅ $1"; PASS=$((PASS+1)); fi
}
code() { local jar=$1; shift; curl -s -o /dev/null -w '%{http_code}' -b "$jar" "$@"; }                  # code JAR URL ...
page() { local jar=$1; shift; curl -s -L -b "$jar" -c "$jar" "$@" | tr -s '[:space:]' ' '; }           # page JAR URL ...
book() { local jar=$1; shift; curl -s -o /dev/null -w '%{redirect_url}' -b "$jar" -c "$jar" "$BASE/book" "$@"; }  # → URL of the new appointment
login() { curl -s -o /dev/null -c "$1" -b "$1" "$BASE/login" --data-urlencode "email=$2" --data-urlencode 'password=P@$$w0rd!'; }

# Every test booking has notes starting with "test-script:" so it can be removed afterwards
cleanup() {
    node --env-file=.env --input-type=module -e "
        import db from './src/models/db.js';
        const result = await db.query(\"DELETE FROM appointments WHERE notes LIKE 'test-script:%'\");
        console.log('Removed', result.rowCount, 'test appointments');
        await db.end();"
}

# Dates: the next open day (Mon–Sat) at least 2 days ahead, and the next Sunday
DAY=$(node -e 'let d = new Date(Date.now() + 2 * 864e5); if (d.getDay() === 0) d = new Date(d.getTime() + 864e5); console.log(d.toLocaleDateString("en-CA"))')
SUNDAY=$(node -e 'let d = new Date(Date.now() + 864e5); while (d.getDay() !== 0) d = new Date(d.getTime() + 864e5); console.log(d.toLocaleDateString("en-CA"))')

cleanup
login "$CLIENT" client@example.com
login "$CLIENT2" client2@example.com
login "$STYLIST" stylist@example.com
login "$ADMIN" admin@example.com

# The first service in the booking form
SID=$(page "$CLIENT" "$BASE/book" | grep -o 'option value="[0-9][0-9]*"' | head -1 | grep -o '[0-9][0-9]*')
echo "Booking service #$SID on $DAY"

echo "── Who can book ──"
has   "1. Visitor sees the log in hint" 'to book an appointment' "$(curl -s "$BASE/book" | tr -s '[:space:]' ' ')"
check "2. Visitor POST /book → /login" 302 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/book" -d "service_id=$SID")"
check "3. Stylist POST /book → 403" 403 "$(code "$STYLIST" "$BASE/book" -d "service_id=$SID")"
has   "3. Stylist sees no form" 'Only client accounts can book' "$(page "$STYLIST" "$BASE/book")"
has   "4. 'Book this service' prefills the length" 'value="mid" selected' "$(page "$CLIENT" "$BASE/book?service_id=$SID&hair_length=mid")"

echo "── Validation ──"
BAD=$(curl -s -b "$CLIENT" -w '%{http_code}' "$BASE/book" \
    -d 'service_id=999999&hair_length=xx&date=2020-01-01&time=08:00' --data-urlencode "notes=$(printf 'x%.0s' {1..501})")
check "5. Invalid booking → 400" 400 "${BAD: -3}"
check "5. One error per field (5)" 5 "$(grep -o 'class="field-error"' <<< "$BAD" | wc -l | tr -d ' ')"
has   "5. Past date refused" 'Please choose a day from tomorrow on.' "$BAD"
has   "6. Sunday refused" 'We are closed on Sundays.' "$(page "$CLIENT" "$BASE/book" -d "service_id=$SID&hair_length=mid&date=$SUNDAY&time=10:00")"
has   "6. Impossible date refused" 'Please choose a date.' "$(page "$CLIENT" "$BASE/book" -d "service_id=$SID&hair_length=mid&date=2027-02-30&time=10:00")"

echo "── Workflow: request → confirm → complete ──"
URL=$(book "$CLIENT" -d "service_id=$SID&hair_length=mid&date=$DAY&time=10:30" --data-urlencode 'notes=test-script: quiet room please')
ID=${URL##*/}
check "7. Booking redirects to the new appointment" "$BASE/appointments/$ID" "$URL"
DETAIL=$(page "$CLIENT" "$URL")
has   "7. Flash message" 'Your appointment was requested.' "$DETAIL"
has   "7. Status is requested" 'status status-requested' "$DETAIL"
has   "7. History: requested by the client" 'by Test Client (client)' "$DETAIL"
has   "7. Client can cancel" 'value="cancelled"' "$DETAIL"
hasnt "7. Client can't confirm" 'value="confirmed"' "$DETAIL"

check "8. Client POST confirm → 403" 403 "$(code "$CLIENT" -d 'status=confirmed' "$URL/status")"
check "8. Another client can't view it → 403" 403 "$(code "$CLIENT2" "$URL")"
check "8. Another client can't cancel it → 403" 403 "$(code "$CLIENT2" -d 'status=cancelled' "$URL/status")"
hasnt "8. Another client's list doesn't show it" "View #$ID" "$(page "$CLIENT2" "$BASE/appointments")"

has   "9. Stylist sees it under 'requested'" "View #$ID" "$(page "$STYLIST" "$BASE/appointments?status=requested")"
has   "9. Stylist can confirm" 'value="confirmed"' "$(page "$STYLIST" "$URL")"
CONF=$(page "$STYLIST" -d 'status=confirmed' --data-urlencode 'note=See you then!' "$URL/status")
has   "10. Confirmed with flash" 'The appointment is now confirmed.' "$CONF"
has   "10. History shows the stylist" 'by Sample Stylist (stylist)' "$CONF"
has   "10. History shows the note" 'Note: See you then!' "$CONF"
hasnt "10. Gone from the 'requested' list" "View #$ID" "$(page "$STYLIST" "$BASE/appointments?status=requested")"
has   "11. Can't confirm twice" 'be marked confirmed.' "$(page "$STYLIST" -d 'status=confirmed' "$URL/status")"

DONE=$(page "$ADMIN" -d 'status=completed' "$URL/status")
has   "12. Admin completes it" 'The appointment is now completed.' "$DONE"
check "12. 1 badge + 3 history rows" 4 "$(grep -o 'class="status status-' <<< "$DONE" | wc -l | tr -d ' ')"
hasnt "12. No more buttons" 'Update status' "$(page "$CLIENT" "$URL")"
has   "12. Client can't cancel a completed one" 'be marked cancelled.' "$(page "$CLIENT" -d 'status=cancelled' "$URL/status")"

echo "── Client cancels ──"
URL2=$(book "$CLIENT" -d "service_id=$SID&hair_length=long&date=$DAY&time=14:00" --data-urlencode 'notes=test-script: will cancel')
CANCEL=$(page "$CLIENT" -d 'status=cancelled' "$URL2/status")
has   "13. Client cancels own request" 'The appointment is now cancelled.' "$CANCEL"
has   "13. Status is cancelled" 'status status-cancelled' "$CANCEL"
has   "13. Listed in My Appointments" "View #${URL2##*/}" "$(page "$CLIENT" "$BASE/appointments")"

echo "── Other rules ──"
has   "14. Booked service can't be deleted" 'so it cannot be deleted' "$(page "$ADMIN" -d '' "$BASE/admin/services/$SID/delete")"
check "15. /appointments/abc → 404" 404 "$(code "$ADMIN" "$BASE/appointments/abc")"
check "15. /appointments/999999999 → 404" 404 "$(code "$ADMIN" "$BASE/appointments/999999999")"
check "15. Visitor /appointments → /login" 302 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/appointments")"

cleanup
rm -f "$CLIENT" "$CLIENT2" "$STYLIST" "$ADMIN"
echo "──────────"
echo "Passed: $PASS   Failed: $FAIL"
