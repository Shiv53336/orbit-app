# Paid plans: setup

What's in the code (`lib/plans.ts`):

- Creating and joining trips is free, any number. A free trip shares 30 photos, for up to 15 people, kept online 90 days after it ends.
- **Trip Pass** (one-time, ₹99, for the whole group): one trip gets the Pro features and 200 photos, kept online 6 months.
- **Big Group Pass** (one-time, ₹499): the same for up to 150 people. Agency trips need it, after the agency's free first one.
- **Orbit Pro** (subscription): monthly ₹149 or yearly ₹799 with a 7-day free trial. Every trip has the Pro features, 1,500 photos in all.
- Pro features: AI import beyond 2 per trip, AI help in Running late, trip video in 1080p without "Made with Orbit".
- Trips from before these terms have no limits and their photos are never removed.

Until the `billing` function is deployed, the app keeps everything free, so test builds work before the steps below.

## 1. Play Console

1. **Payments profile**: Setup → Payments profile. Payouts go to the account set here.
2. **Trip Pass**: Monetise → Products → In-app products → Create product.
   - Product ID: `trip_pass` (exactly)
   - Name: Trip Pass. Price: ₹99 (let Play convert other countries, about $1.99 in the US). Activate it.
   **Big Group Pass**: the same way, a second one-time product.
   - Product ID: `big_group_pass` (exactly)
   - Name: Big Group Pass. Price: ₹499. Activate it. Until it exists, the app can't sell it and agencies can't make a second client trip.
3. **Orbit Pro**: Monetise → Products → Subscriptions → Create subscription.
   - Product ID: `orbit_pro` (exactly)
   - Base plan `monthly`: auto-renewing, every 1 month, ₹149 (about $3.99).
   - Base plan `yearly`: auto-renewing, every 1 year, ₹799 (about $24.99).
   - On `yearly`, add an offer: free trial, 7 days, eligibility "New customer acquisition". Activate both base plans and the offer.
4. **Licence testers**: Setup → License testing → add the testers' Gmail addresses. They can buy without being charged.
5. **Access for the server**: Users and permissions → Invite new users → the email of the functions' service account,
   `959854398323-compute@developer.gserviceaccount.com` (the default compute account that 2nd-gen functions run as;
   check it on any function's Details page in Google Cloud). App permissions for Orbit:
   **View financial data, orders and cancellation survey responses** and **Manage orders and subscriptions**.
   It can take up to a day before Google Play accepts the account's calls.
6. **Real-time notifications**: Monetise → Monetisation setup → Real-time developer notifications →
   topic `projects/orbit-7ae96/topics/play-billing` (the topic exists after the first deploy in step 2 below). Send a test notification.

## 2. Google Cloud / Firebase

1. Turn on the **Google Play Android Developer API** for project `orbit-7ae96`
   (console.cloud.google.com → APIs & Services → Library).
2. Deploy the functions: `npm run deploy:functions`. This creates `billing`, `playNotifications` and the `play-billing` topic.
3. Let Google Play publish to the topic: Pub/Sub → Topics → `play-billing` → Permissions → add
   `google-play-developer-notifications@system.gserviceaccount.com` as **Pub/Sub Publisher**.
4. **Before the new app version goes out**, deploy the functions, the Firestore rules and the Storage rules
   (`firebase/storage.rules`): the new app asks the server for photo limits and private payments. `npm run deploy:firebase` (or `--only firestore:rules`). Older app versions can still create
   trips until 15 Feb 2027 (`oldApp` in `firebase/firestore.rules`); after that date creating a trip needs this version or newer.
   They can always open and edit trips.

## 3. Test

Install the test APK from a licence-tester account:

1. Create two trips: both are free. Add more than 30 photos to one: the rest say "Only on your phone" and the unlock screen opens.
2. Buy a Trip Pass for it (test card "Always approves"): the waiting photos go up, and Orbit offers to split the price.
   As an agency, make a second client trip: it asks for a Big Group Pass.
3. In a free trip, try AI import three times: the third asks to unlock. Settings in the trip → Plan → Unlock.
4. Subscribe to Pro yearly: the free trial starts and new trips are Pro.
5. Cancel the test subscription in Google Play: Pro ends at the end of the period (test renewals are minutes long).

## 4. Photos that expire

`photoExpiry` runs every morning at 10:30. It starts in **list-only mode**: the log says which trips it would remind or clear, and nothing
is sent or removed. The first dates come up 90 days after the first free trip with photos ends.

1. Watch the log for some days: Firebase console → Functions → `photoExpiry` → Logs.
2. When the list looks right, put `PHOTO_EXPIRY=on` in `functions/.env` and deploy the functions. From then on it sends the
   reminders (30, 7 and 1 days before) and removes the online copies. It always gives at least a week's notice first.
3. To stop it, take the line out and deploy again.

Set a budget alert in Google Cloud (Billing → Budgets & alerts) before release: photos are the main cost.

## 5. Before release

- Play Console → App content → **Data safety**: add Purchase history, App interactions, Crash logs, Diagnostics and
  Device or other IDs (Firebase app instance ID), collected, not shared, for Analytics and App functionality.
- The privacy policy and terms in the app are updated on this branch; publish the web build so the policy link shows them.
- Turn paid plans off in a build with `NEXT_PUBLIC_PAID_PLANS=0`.
