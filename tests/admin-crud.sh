#!/usr/bin/env bash
# Phase 12 checks: admin CRUD for services and categories.
# Needs the server running. It cleans up everything it creates.
BASE="${BASE:-http://localhost:3000}"
JAR=$(mktemp)            # admin cookies (the session)
CLIENT_JAR=$(mktemp)     # client cookies
PASS=0; FAIL=0

check() {   # check "description" "expected" "actual"
    if [ "$2" = "$3" ]; then echo "✅ $1"; PASS=$((PASS+1))
    else echo "❌ $1 (expected: $2, got: $3)"; FAIL=$((FAIL+1)); fi
}
has() {     # has "description" "text to find" "page"
    if grep -qF -- "$2" <<< "$3"; then echo "✅ $1"; PASS=$((PASS+1))
    else echo "❌ $1 (missing: $2)"; FAIL=$((FAIL+1)); fi
}
code() { curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$@"; }       # status only
page() { curl -s -L -b "$JAR" -c "$JAR" "$@" | tr -s '[:space:]' ' '; }   # spaces and line breaks → one space, like a browser
login() { curl -s -o /dev/null -c "$1" -b "$1" "$BASE/login" --data-urlencode "email=$2" --data-urlencode 'password=P@$$w0rd!'; }

login "$JAR" admin@example.com
login "$CLIENT_JAR" client@example.com

echo "── Services ──"
LIST=$(page "$BASE/admin/services")
check "1. Services list opens" 200 "$(code "$BASE/admin/services")"
has   "1. List shows the table" "All services (" "$LIST"

BAD=$(curl -s -b "$JAR" -w '%{http_code}' "$BASE/admin/services" \
    -d 'name=!!!&category_id=&description=hola&duration_minutes=3&image_url=&price_short=-1&price_mid=x&price_long=')
check "2. Invalid form → 400" 400 "${BAD: -3}"
check "2. One error per field (8)" 8 "$(grep -o 'class="field-error"' <<< "$BAD" | wc -l | tr -d ' ')"

FORM=$(page "$BASE/admin/services/new")
CAT=$(grep -o 'option value="[0-9][0-9]*"' <<< "$FORM" | head -1 | grep -o '[0-9]*')
IMG=$(grep -o 'value="/images/[^"]*"' <<< "$FORM" | head -1 | cut -d'"' -f2)
NEW=$(page "$BASE/admin/services" --data-urlencode 'name=Peinado Clásico' -d "category_id=$CAT" \
    --data-urlencode 'description=Classic styling for any event.' -d "duration_minutes=60&image_url=$IMG" \
    -d 'price_short=40&price_mid=50.5&price_long=60&is_active=on')
has   "3. Created with flash" 'was added.' "$NEW"
check "4. Slug made from the name" 200 "$(code "$BASE/services/peinado-clasico")"

ID=$(curl -s -b "$JAR" "$BASE/admin/services" | grep -A12 'peinado-clasico' | grep -o 'services/[0-9]*/edit' | head -1 | cut -d/ -f2)
DUP=$(curl -s -b "$JAR" "$BASE/admin/services" --data-urlencode 'name=peinado clasico' -d "category_id=$CAT" \
    --data-urlencode 'description=Classic styling for any event.' -d "duration_minutes=60&image_url=$IMG" \
    -d 'price_short=40&price_mid=50&price_long=60')
has   "5. Duplicate name refused" 'Another service already has this name.' "$DUP"

EDIT=$(page "$BASE/admin/services/$ID/edit")
has   "6. Edit form prefilled (price 50.5)" 'value="50.5"' "$EDIT"
UPD=$(page "$BASE/admin/services/$ID" --data-urlencode 'name=Peinado Clásico' -d "category_id=$CAT" \
    --data-urlencode 'description=Classic styling for any event.' -d "duration_minutes=75&image_url=$IMG" \
    -d 'price_short=41&price_mid=51&price_long=61')                     # no is_active → hidden
has   "6. Updated with flash" 'was updated.' "$UPD"
check "6. Hidden service → public 404" 404 "$(code "$BASE/services/peinado-clasico")"

DEL=$(page -d '' "$BASE/admin/services/$ID/delete")
has   "8. Deleted with flash" 'The service was deleted.' "$DEL"
check "8. Deleted service → edit 404" 404 "$(code "$BASE/admin/services/$ID/edit")"
check "9. /admin/services/abc/edit → 404" 404 "$(code "$BASE/admin/services/abc/edit")"

echo "── Categories ──"
ADD=$(page "$BASE/admin/categories" --data-urlencode 'name=Bridal Styles')
has   "10. Category added" 'Category added.' "$ADD"
CID=$(grep -o 'id="category-[0-9]*"[^>]*value="Bridal Styles"' <<< "$ADD" | grep -o 'category-[0-9]*' | cut -d- -f2)
has   "11. Duplicate refused" 'A category with that name already exists.' "$(page "$BASE/admin/categories" --data-urlencode 'name=bridal styles')"
has   "11. Blank refused" 'Please enter a category name.' "$(page "$BASE/admin/categories" -d 'name=+')"
has   "12. Renamed" 'Category renamed.' "$(page "$BASE/admin/categories/$CID" --data-urlencode 'name=Bridal & Events')"
has   "12. Shows in the public filter" 'Bridal &amp; Events' "$(page "$BASE/services")"
has   "13. In-use category can't be deleted" 'still has services' "$(page -d '' "$BASE/admin/categories/$CAT/delete")"
has   "14. Empty category deleted" 'Category deleted.' "$(page -d '' "$BASE/admin/categories/$CID/delete")"

echo "── Security ──"
check "Client → /admin/services 403" 403 "$(curl -s -o /dev/null -w '%{http_code}' -b "$CLIENT_JAR" "$BASE/admin/services")"
check "Client → POST delete 403" 403 "$(curl -s -o /dev/null -w '%{http_code}' -b "$CLIENT_JAR" -X POST "$BASE/admin/categories/$CAT/delete")"
check "Visitor → /login redirect" 302 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/admin/services")"

rm -f "$JAR" "$CLIENT_JAR"
echo "──────────"
echo "Passed: $PASS   Failed: $FAIL"
