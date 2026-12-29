/// Build-time configuration.
///
/// Override with `--dart-define=SERVER_URL=https://play.example.com`.
/// The default targets the host machine from an Android emulator.
class AppConfig {
  const AppConfig._();

  static const String serverUrl = String.fromEnvironment('SERVER_URL', defaultValue: 'http://10.0.2.2:4000');

  static String get apiBase => '${_trim(serverUrl)}/api';
  static String get socketUrl => _trim(serverUrl);

  static String _trim(String s) => s.endsWith('/') ? s.substring(0, s.length - 1) : s;
}
