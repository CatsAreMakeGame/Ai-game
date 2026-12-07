# Firebase Cloud Saves Setup (2 minutes)

Alien Shooter supports both **Guest** (local + IndexedDB) saves and **Username + Password** cloud accounts powered by **Firebase Authentication + Cloud Firestore**, so players can sign in from any browser or device and pick up with all their progress intact.

## 1. Create a Firebase Project
1. Go to [Firebase Console](https://console.firebase.google.com/) and create a project on the free **Spark** plan.
2. Open **Authentication → Sign-in method** and enable **Email/Password** (leave "Email link (passwordless)" off). The game maps usernames like `StarPilot` internally to `starpilot@players.alienshooter.app`.
3. Open **Firestore Database → Create database** (Production mode is fine; choose a region near your players).

## 2. Add Firestore Security Rules
In **Firestore Database → Rules**, paste:

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /players/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

Click **Publish**. Each signed-in player can only read and write their own save document.

## 3. Paste Your Web App Config
In Firebase Console → **Project settings → Your apps → Add app (Web `</>`)**, copy `firebaseConfig` and paste the keys into [js/cloud-config.js](js/cloud-config.js):

```js
window.AG.FIREBASE_CONFIG = {
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "..."
};
```

Commit and deploy (for example, GitHub Pages). If your repository is hosted on a custom domain, ensure that domain is listed under **Authentication → Settings → Authorized domains** in Firebase Console.

## 4. Continuous Auto-Sync & Public Release Gate
- Once signed in, saves automatically push on every profile change (with exponential offline retry), listen to real-time Firestore `onSnapshot` / tab updates, and reconcile on focus/visibility/reconnect.
- While testing privately behind the `"ADMIN99"` code (or `?code=ADMIN99`), accounts default to an in-browser test data store until Firebase keys are filled in. When ready to release publicly, add your Firebase keys above and set `window.AG.UPDATE_GATE_ENABLED = false;` in [js/cloud-config.js](js/cloud-config.js).

