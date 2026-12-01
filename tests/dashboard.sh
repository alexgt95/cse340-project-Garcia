#!/usr/bin/env bash
# Phase 15 checks: dashboard counters, contact messages and role changes.
# Needs the server running. Run it from anywhere: it moves to the project folder,
# because it reads and cleans the database directly with the sql helper below.
cd "$(dirname "$0")/.." || exit 1
BASE="${BASE:-http://localhost:3000}"
ADMIN=$(mktemp); STYLIST=$(mktemp); CLIENT2=$(mktemp)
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
code() { local jar=$1; shift; curl -s -o /dev/null -w '%{http_code}' -b "$jar" "$@"; }          # code JAR URL ...
page() { local jar=$1; shift; curl -s -L -b "$jar" -c "$jar" "$@" | tr -s '[:space:]' ' '; }   # page JAR URL ...
login() { curl -s -o /dev/null -c "$1" -b "$1" "$BASE/login" --data-urlencode "email=$2" --data-urlencode 'password=P@$$w0rd!'; }
sql() {     # sql "SELECT ..." → prints each row's values on one line
    node --env-file=.env --input-type=module -e "
        import db from './src/models/db.js';
        const result = await db.query(process.argv[1]);
        result.rows.forEach((row) => console.log(Object.values(row).join(' ')));
        await db.end();" "$1" 2>/dev/null
}
# EJS escapes ' as &#39;, so texts with an apostrophe are matched by a piece without it
# The number shown in a dashboard counter: counter "/admin/messages?status=received"
counter() { grep -o "href=\"$1\"> *<span class=\"stat-number\"> *[0-9]*" <<< "$DASH" | grep -o '[0-9]*$'; }

# Test messages use this email; client2 always goes back to being a client
cleanup() {
    sql "DELETE FROM contact_messages WHERE email = 'test-script@example.com'"
    sql "UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'client') WHERE email = 'client2@example.com'"
}

cleanup
login "$ADMIN" admin@example.com
login "$STYLIST" stylist@example.com
login "$CLIENT2" client2@example.com
ADMIN_ID=$(sql "SELECT id FROM users WHERE email = 'admin@example.com'")
CLIENT2_ID=$(sql "SELECT id FROM users WHERE email = 'client2@example.com'")

echo "── Who sees the dashboard ──"
check "1. Admin → 200" 200 "$(code "$ADMIN" "$BASE/admin")"
check "1. Stylist → 403" 403 "$(code "$STYLIST" "$BASE/admin")"
check "1. Visitor → /login" 302 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/admin")"
check "1. Stylist → messages 403" 403 "$(code "$STYLIST" "$BASE/admin/messages")"

echo "── Counters ──"
DASH=$(page "$ADMIN" "$BASE/admin")
BEFORE=$(counter '/admin/messages?status=received')
has   "2. Appointments counter links to the filtered list" 'href="/appointments?status=requested"' "$DASH"
check "2. Database agrees with the requested counter" "$(sql "SELECT COUNT(*) FROM appointments WHERE status = 'requested'")" "$(counter '/appointments?status=requested')"

curl -s -o /dev/null "$BASE/contact" -d 'name=Test Script' --data-urlencode 'email=test-script@example.com' \
    --data-urlencode $'message=Hello!\nDo you have time on Saturday? <b>bold</b>'
DASH=$(page "$ADMIN" "$BASE/admin")
check "3. New message adds 1 to 'received'" "$((BEFORE + 1))" "$(counter '/admin/messages?status=received')"

echo "── Messages workflow ──"
LIST=$(page "$ADMIN" "$BASE/admin/messages")
MID=$(sql "SELECT id FROM contact_messages WHERE email = 'test-script@example.com'")
has   "4. Message is listed" 'Do you have time on Saturday?' "$LIST"
has   "4. HTML in messages is escaped (no XSS)" '&lt;b&gt;bold&lt;/b&gt;' "$LIST"
has   "4. Reply link opens an email" 'href="mailto:test-script@example.com?subject=' "$LIST"
has   "4. Can mark it replied" "action=\"/admin/messages/$MID/status\"" "$LIST"

has   "5. Marked replied" 'The message from Test Script is now replied.' "$(page "$ADMIN" "$BASE/admin/messages/$MID/status" -d 'status=replied')"
has   "5. Can't mark replied twice" 'be marked replied.' "$(page "$ADMIN" "$BASE/admin/messages/$MID/status" -d 'status=replied')"
has   "6. Unknown status refused" 'Unknown status.' "$(page "$ADMIN" "$BASE/admin/messages/$MID/status" -d 'status=deleted')"
has   "7. Closed" 'The message from Test Script is now closed.' "$(page "$ADMIN" "$BASE/admin/messages/$MID/status" -d 'status=closed')"
has   "7. Closed is final" 'A closed message can' "$(page "$ADMIN" "$BASE/admin/messages/$MID/status" -d 'status=replied')"
has   "8. Filter 'closed' shows it" 'test-script@example.com' "$(page "$ADMIN" "$BASE/admin/messages?status=closed")"
hasnt "8. Filter 'received' hides it" 'test-script@example.com' "$(page "$ADMIN" "$BASE/admin/messages?status=received")"
check "9. Stylist POST → 403" 403 "$(code "$STYLIST" "$BASE/admin/messages/$MID/status" -d 'status=closed')"
check "9. /admin/messages/abc/status → 404" 404 "$(code "$ADMIN" "$BASE/admin/messages/abc/status" -d 'status=closed')"
check "9. Missing message → 404" 404 "$(code "$ADMIN" "$BASE/admin/messages/999999999/status" -d 'status=closed')"

echo "── Roles ──"
DASH=$(page "$ADMIN" "$BASE/admin")
has   "10. Other accounts get a role form" "action=\"/admin/users/$CLIENT2_ID/role\"" "$DASH"
hasnt "10. Your own account doesn't" "action=\"/admin/users/$ADMIN_ID/role\"" "$DASH"
has   "10. Changing your own role is refused" 'change your own role.' "$(page "$ADMIN" "$BASE/admin/users/$ADMIN_ID/role" -d 'role=client')"
has   "11. Unknown role refused" 'Please choose a role.' "$(page "$ADMIN" "$BASE/admin/users/$CLIENT2_ID/role" -d 'role=owner')"
has   "11. Same role: nothing to do" 'is already a client.' "$(page "$ADMIN" "$BASE/admin/users/$CLIENT2_ID/role" -d 'role=client')"

check "12. Client2 is logged in before" 200 "$(code "$CLIENT2" "$BASE/account")"
has   "12. Admin makes client2 a stylist" 'is now a stylist.' "$(page "$ADMIN" "$BASE/admin/users/$CLIENT2_ID/role" -d 'role=stylist')"
check "12. Client2's old session was ended" 302 "$(code "$CLIENT2" "$BASE/account")"
check "12. The admin stays logged in" 200 "$(code "$ADMIN" "$BASE/admin")"
login "$CLIENT2" client2@example.com
has   "13. After logging in again, client2 works as a stylist" 'Show:' "$(page "$CLIENT2" "$BASE/appointments")"
check "13. Stylist2 can't book anymore" 403 "$(code "$CLIENT2" "$BASE/book" -d 'service_id=1')"

check "14. Stylist can't change roles → 403" 403 "$(code "$STYLIST" "$BASE/admin/users/$CLIENT2_ID/role" -d 'role=admin')"
check "14. /admin/users/abc/role → 404" 404 "$(code "$ADMIN" "$BASE/admin/users/abc/role" -d 'role=client')"
check "14. Missing user → 404" 404 "$(code "$ADMIN" "$BASE/admin/users/999999999/role" -d 'role=client')"
has   "15. Admin changes client2 back" 'is now a client.' "$(page "$ADMIN" "$BASE/admin/users/$CLIENT2_ID/role" -d 'role=client')"

cleanup
rm -f "$ADMIN" "$STYLIST" "$CLIENT2"
echo "──────────"
echo "Passed: $PASS   Failed: $FAIL"
