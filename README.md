# Habit Calendar

Android-first habit calendar for gardening and supplements. The app keeps its source of truth on the phone with SQLite, schedules Android local notifications, and can manually back up or restore a versioned JSON bundle through Google Drive app data storage.

## Run

```bash
npm install
npm run start
```

For Android notification testing, run on a real Android device or emulator through Expo. Google Drive backup needs OAuth client IDs added to `app.json`:

```json
"extra": {
  "googleOAuth": {
    "androidClientId": "YOUR_ANDROID_CLIENT_ID",
    "webClientId": "YOUR_WEB_CLIENT_ID"
  }
}
```

The Drive scope used is `https://www.googleapis.com/auth/drive.appdata`.
