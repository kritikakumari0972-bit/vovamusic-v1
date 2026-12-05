# NovaMusic

Music streaming, AI song detection, official video playback, synchronized lyrics, and offline downloads built with React, Express, and Capacitor Android.

## GitHub Actions Android APK Build

Every push to `main` or `master` (or manual run via **Actions -> Build Android APK -> Run workflow**) automatically builds and attaches `NovaMusic-debug.apk` under workflow **Artifacts**.

### Optional Configuration
- **Repository Variable `VITE_API_BASE_URL`**: Override the backend server URL baked into the APK (also editable inside the Android app under **Settings -> Android Streaming Server**).
- **Release Signing Secrets** *(optional)*: Set `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` to also generate a signed `NovaMusic-release.apk`.

## Local Development & APK Build

```bash
npm install
npm run dev        # Web + Express backend on http://localhost:3000
npm run android:apk # Build web assets, sync Capacitor, and compile debug APK
```
