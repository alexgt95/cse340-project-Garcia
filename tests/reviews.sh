#!/usr/bin/env bash
# Phase 13 checks: service reviews. Needs the server running; cleans up after itself.
BASE="${BASE:-http://localhost:3000}"
CLIENT=$(mktemp); STYLIST=$(mktemp); ADMIN=$(mktemp)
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
code() { local jar=$1; shift; curl -s -o /dev/null -w '%{http_code}' -b "$jar" "$@"; }   # code JAR URL ...
page() { local jar=$1; shift; curl -s -L -b "$jar" -c "$jar" "$@" | tr -s '[:space:]' ' '; }   # spaces and line breaks → one space, like a browser
login() { curl -s -o /dev/null -c "$1" -b "$1" "$BASE/login" --data-urlencode "email=$2" --data-urlencode 'password=P@$$w0rd!'; }
review_id() { curl -s -b "$CLIENT" "$BASE/services/$SLUG" | grep -o '/reviews/[0-9]*/delete' | head -1 | cut -d/ -f3; }

login "$CLIENT" client@example.com
login "$STYLIST" stylist@example.com
login "$ADMIN" admin@example.com

# Use the first service on the public list
SLUG=$(curl -s "$BASE/services" | grep -o 'href="/services/[a-z0-9-]*"' | head -1 | cut -d/ -f3 | tr -d '"')
URL="$BASE/services/$SLUG"
echo "Testing on /services/$SLUG"

# Start clean: delete the client's old review here, if a past run left one
OLD=$(review_id); [ -n "$OLD" ] && curl -s -o /dev/null -b "$CLIENT" -d '' "$BASE/reviews/$OLD/delete"

echo "── Who can post ──"
has   "1. Visitor sees the log in hint" 'to leave a review' "$(curl -s "$URL")"
check "2. Visitor POST → redirect to /login" 302 "$(curl -s -o /dev/null -w '%{http_code}' "$URL/reviews" -d 'rating=5&comment=Visitors cannot post')"
check "3. Stylist POST → 403" 403 "$(code "$STYLIST" "$URL/reviews" -d 'rating=5&comment=Stylists cannot post')"
check "3. Admin POST → 403" 403 "$(code "$ADMIN" "$URL/reviews" -d 'rating=5&comment=Admins cannot post')"
hasnt "3. Stylist sees no review form" 'Write a review' "$(page "$STYLIST" "$URL")"

echo "── Client writes ──"
BAD=$(curl -s -b "$CLIENT" -w '%{http_code}' "$URL/reviews" -d 'rating=7' --data-urlencode 'comment=short')
check "4. Invalid review → 400" 400 "${BAD: -3}"
has   "4. Rating error" 'Please choose from 1 to 5 stars.' "$BAD"
has   "4. Comment error" 'between 10 and 1000 characters' "$BAD"
has   "4. Comment is sticky" '>short</textarea>' "$BAD"

NEW=$(page "$CLIENT" "$URL/reviews" -d 'rating=5' --data-urlencode 'comment=Loved it! <script>alert(1)</script>')
has   "5. Saved with flash" 'Your review was saved.' "$NEW"
has   "5. Shows 1 review, 5.0" '5.0 out of 5 stars · 1 review' "$NEW"
has   "5. HTML in comments is escaped (no XSS)" '&lt;script&gt;' "$NEW"
has   "5. Form switches to edit mode" 'Edit your review' "$NEW"

UPD=$(page "$CLIENT" "$URL/reviews" -d 'rating=4' --data-urlencode 'comment=Changed my mind, still great.')
has   "6. Posting again updates (still 1 review)" '4.0 out of 5 stars · 1 review' "$UPD"
hasnt "6. Old text is gone" 'Loved it!' "$UPD"
check "6. Form prefilled with my rating" 'value="4"' "$(grep -o 'value="[0-9]" required *checked' <<< "$UPD" | cut -d' ' -f1)"

has   "7. My Account lists the review" 'Changed my mind, still great.' "$(page "$CLIENT" "$BASE/account")"
hasnt "7. Stylist account has no review list" 'My reviews' "$(page "$STYLIST" "$BASE/account")"

echo "── Who can delete ──"
ID=$(review_id)
check "8. Stylist can't delete it → 403" 403 "$(code "$STYLIST" -d '' "$BASE/reviews/$ID/delete")"
check "8. Visitor can't delete it → /login" 302 "$(curl -s -o /dev/null -w '%{http_code}' -d '' "$BASE/reviews/$ID/delete")"
has   "9. Author deletes own review" 'The review was deleted.' "$(page "$CLIENT" -d '' "$BASE/reviews/$ID/delete")"
check "9. Deleted review → 404" 404 "$(code "$CLIENT" -d '' "$BASE/reviews/$ID/delete")"

curl -s -o /dev/null -b "$CLIENT" "$URL/reviews" -d 'rating=3' --data-urlencode 'comment=Posted again for the admin test.'
ID=$(review_id)
has   "10. Admin sees a delete button" "/reviews/$ID/delete" "$(page "$ADMIN" "$URL")"
has   "10. Admin deletes any review" 'The review was deleted.' "$(page "$ADMIN" -d '' "$BASE/reviews/$ID/delete")"
has   "10. Page is back to no reviews" 'No reviews yet.' "$(page "$CLIENT" "$URL")"

echo "── Bad addresses ──"
check "11. /reviews/abc/delete → 404" 404 "$(code "$CLIENT" -d '' "$BASE/reviews/abc/delete")"
check "11. Review on a missing service → 404" 404 "$(code "$CLIENT" "$BASE/services/no-such-service/reviews" -d 'rating=5&comment=This service does not exist')"

rm -f "$CLIENT" "$STYLIST" "$ADMIN"
echo "──────────"
echo "Passed: $PASS   Failed: $FAIL"
