# PalMind mobile (trial, Expo)

A thin phone app around the school's PalMind server. The AI, voice and data stay on the school computer;
the phone app finds it on the Wi-Fi and shows PalMind full screen. No internet is needed.

* **Connect:** scan the QR code from Admin → 🧰 Tools → 📡 «شارك مع الصف» (desktop app), or type the address
  (e.g. `192.168.1.20:8711`). The app checks `/api/health` before connecting and remembers the address.
* **PalMind:** the full site in a WebView, microphone allowed for spoken answers and recitation, Android back
  button goes back inside PalMind (at the first page: back to Connect). A lost connection shows a retry screen.

## Try it on a phone (Expo Go)

1. On the phone: install **Expo Go** (Play Store / App Store).
2. On the laptop: open PalMind → Admin → Tools → «شارك مع الصف» (allow the firewall prompt once).
3. On the laptop: `cd mobile` then `npx expo start` (allow Node.js through the firewall once).
4. Phone and laptop on the same Wi-Fi: scan the Expo QR code with Expo Go (Android) or the Camera (iPhone),
   then scan the PalMind QR code inside the app.

## A real installable app (later)

An `.apk` needs a build: `npx eas-cli@latest build -p android --profile preview` (free Expo account) or
`npx expo run:android` with Android Studio. `app.json` already allows plain `http` on the local network
(`usesCleartextTraffic`, iOS `NSAllowsLocalNetworking`) and declares camera + microphone permissions.

Checks: `npx tsc --noEmit`, `npx expo-doctor`, `npx expo export --platform android`.
