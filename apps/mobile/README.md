# GameHub — Android app

"Good Games. Great Company." Flutter client for GameHub (Ludo, Word Battle, Color Clash). The server is
authoritative; this app renders the per-player game view and sends actions.

```bash
flutter pub get
flutter run                                                    # emulator → http://10.0.2.2:4000
flutter run --dart-define=SERVER_URL=http://192.168.1.20:4000  # real device on the LAN
flutter analyze && flutter test
flutter test tool/generate_launcher_icon.dart                  # re-render the launcher icons from the logo
```

Branding and design tokens, architecture, server URLs, integration tests, APK / signed AAB steps and known
limitations: see [`docs/MOBILE.md`](../../docs/MOBILE.md).
