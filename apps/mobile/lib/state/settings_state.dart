import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Device-local preferences: theme, sound, reduce motion, notification preferences, first-run flag.
/// (Privacy settings live on the server — see AccountState.)
class SettingsState extends ChangeNotifier {
  SettingsState(this._prefs)
      : themeMode = _parseTheme(_prefs.getString(_themeKey)),
        sound = _prefs.getBool(_soundKey) ?? true,
        reduceMotion = _prefs.getBool(_motionKey) ?? false,
        turnAlerts = _prefs.getBool(_turnKey) ?? true,
        inviteBanners = _prefs.getBool(_inviteKey) ?? true,
        friendRequestAlerts = _prefs.getBool(_requestKey) ?? true,
        onboardingDone = _prefs.getBool(_onboardKey) ?? false;

  // Storage keys keep their original prefix so existing installs keep their settings.
  static const _themeKey = 'pv.theme';
  static const _soundKey = 'pv.sound';
  static const _motionKey = 'pv.reduceMotion';
  static const _onboardKey = 'pv.onboarded';
  static const _turnKey = 'pv.turnAlerts';
  static const _inviteKey = 'pv.inviteBanners';
  static const _requestKey = 'pv.friendRequestAlerts';

  final SharedPreferences _prefs;
  ThemeMode themeMode;
  bool sound;
  bool reduceMotion;

  /// Haptic + banner when it becomes your turn.
  bool turnAlerts;

  /// In-app banner when a game invitation arrives.
  bool inviteBanners;

  /// In-app banner when a friend request arrives.
  bool friendRequestAlerts;
  bool onboardingDone;

  /// The warm light theme is the brand's default look.
  static ThemeMode _parseTheme(String? v) => switch (v) { 'dark' => ThemeMode.dark, 'system' => ThemeMode.system, _ => ThemeMode.light };

  void setThemeMode(ThemeMode mode) {
    themeMode = mode;
    _prefs.setString(_themeKey, mode.name);
    notifyListeners();
  }

  void setSound(bool v) {
    sound = v;
    _prefs.setBool(_soundKey, v);
    notifyListeners();
    if (v) cue();
  }

  void setReduceMotion(bool v) {
    reduceMotion = v;
    _prefs.setBool(_motionKey, v);
    notifyListeners();
  }

  void setTurnAlerts(bool v) {
    turnAlerts = v;
    _prefs.setBool(_turnKey, v);
    notifyListeners();
  }

  void setInviteBanners(bool v) {
    inviteBanners = v;
    _prefs.setBool(_inviteKey, v);
    notifyListeners();
  }

  void setFriendRequestAlerts(bool v) {
    friendRequestAlerts = v;
    _prefs.setBool(_requestKey, v);
    notifyListeners();
  }

  void completeOnboarding() {
    onboardingDone = true;
    _prefs.setBool(_onboardKey, true);
    notifyListeners();
  }

  /// Animation duration that collapses to zero when reduce-motion is on.
  Duration motion(Duration d) => reduceMotion ? Duration.zero : d;

  /// Game sound cue. Uses the platform's built-in click sound plus a light haptic —
  /// no bundled audio assets. Silent when sound is off.
  void cue({bool strong = false}) {
    if (!sound) return;
    SystemSound.play(SystemSoundType.click);
    if (strong) {
      HapticFeedback.mediumImpact();
    } else {
      HapticFeedback.selectionClick();
    }
  }

  /// "It is your turn" nudge: a haptic tick, independent of the sound setting.
  void turnCue() {
    if (!turnAlerts) return;
    HapticFeedback.mediumImpact();
  }
}
