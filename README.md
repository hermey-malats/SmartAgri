# SmartAgri Water

**SmartAgri Water** is a user-authenticated IoT farm water storage monitoring and automated irrigation web application built for small-scale farms. It connects an ESP32 controller (ultrasonic tank water level sensor, capacitive soil moisture sensor, and water pump relay) to your Firebase project (`smartagri-water`, Spark plan) using **Firebase Authentication (Google SSO)**, **Firebase Realtime Database (`asia-southeast1`)**, **Cloud Firestore (`(default)` database, `asia-southeast1`)**, and the **Gemini API** (`gemini-3.6-flash` with automated fallback ladder).

---

## Architecture & Data Structure

- **User Identity**: Firebase Authentication (Google Sign-In only; no passwords stored).
- **Super Administrator**: `johnvincenttelmosa@gmail.com` (verified Google SSO).
- **Firebase Realtime Database (`asia-southeast1`)**:
  - `/device/readings`: `{ tankLevel, soilMoisture, pumpStatus, mode, timestamp }`
  - `/device/control`: `{ mode, pumpCommand, updatedBy, updatedAt }`
  - `/device/history`: Timestamped historical readings for chart & table views
- **Cloud Firestore (`(default)`, `asia-southeast1`)**:
  - `/users/{userId}`: User profiles and immutable role assignments (`farmer` / `admin`)
  - `/users/{userId}/interactions/{interactionId}`: Strictly user-isolated Water Assistant prompts, replies, summaries, and sensor snapshots
  - `/guidelines/{guidelineId}`: Admin-uploaded farm water guidelines passed as read-only context to Gemini

---

## 1. Environment Variables (Zero Hardcoding)

Configure these environment variables locally (`.env`) or in your hosting/Cloud Run environment (never commit real credentials to source control):

- `GEMINI_API_KEY`: Gemini API key (server-side only; bound from Secret Manager in Cloud Run)
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID` (e.g., `smartagri-water`)
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

The Express server reads `VITE_FIREBASE_PROJECT_ID` to verify Firebase ID tokens specifically for your `smartagri-water` project before invoking Gemini.

---

## 2. Secret Manager Configuration (Cloud Run)

Store your Gemini API key securely in Google Cloud Secret Manager and grant the Cloud Run runtime service account read access:

```bash
# Enable required Google Cloud APIs
gcloud services enable \
  run.googleapis.com \
  secretmanager.googleapis.com \
  firestore.googleapis.com \
  cloudbuild.googleapis.com

# Create and populate the secret
gcloud secrets create GEMINI_API_KEY --replication-policy="automatic"
echo -n "YOUR_API_KEY" | gcloud secrets versions add GEMINI_API_KEY --data-file=-

# Grant the default Cloud Run service account access to read the secret
gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:YOUR_PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

---

## 3. Database Security Configuration

Paste `firestore.rules` into **Firebase Console → Firestore Database → Rules** and `database.rules.json` into **Firebase Console → Realtime Database → Rules** (or deploy via Firebase CLI):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/interactions/{interactionId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

The complete hardened `firestore.rules` in this repository adds strict schema validation, server-side timestamps, role immutability, verified-email enforcement, and super-admin rules for `/guidelines` and consolidated interaction summaries.

```bash
firebase login
firebase use smartagri-water
firebase deploy --only firestore:rules,database
```

---

## 4. Local Development

```bash
npm install
npm run dev
```

The unified Express + Vite server runs on `http://localhost:3000`.

---

## 5. Cloud Run Deployment Flow

Build and deploy the full-stack application to Google Cloud Run with Secret Manager binding:

```bash
gcloud run deploy smartagri-water \
  --source . \
  --region asia-southeast1 \
  --platform managed \
  --allow-unauthenticated \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest" \
  --set-env-vars="NODE_ENV=production,VITE_FIREBASE_PROJECT_ID=smartagri-water"
```

### Required Campaign Verification Labeling

```bash
gcloud run services update <SERVICE_NAME> \
  --update-labels=dev-tutorial=cloud-run-ai-challenge \
  --region=<REGION>
```
