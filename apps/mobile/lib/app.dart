import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/api_client.dart';
import 'core/models/models.dart';
import 'core/protocol.dart';
import 'core/socket_service.dart';
import 'core/theme.dart';
import 'features/auth/login_screen.dart';
import 'features/home/home_shell.dart';
import 'features/onboarding/onboarding_screen.dart';
import 'features/room/room_screen.dart';
import 'features/splash/splash_screen.dart';
import 'state/account_state.dart';
import 'state/auth_state.dart';
import 'state/catalog_state.dart';
import 'state/session_state.dart';
import 'state/settings_state.dart';
import 'state/social_state.dart';

/// Object graph for the app: one API client, one socket, and the state built on top of them.
class AppServices {
  final ApiClient api;
  final SocketService socket;
  final AuthState auth;
  final SettingsState settings;
  final SessionState session;
  final SocialState social;
  final CatalogState catalog;
  final AccountState account;

  AppServices({
    required this.api,
    required this.socket,
    required this.auth,
    required this.settings,
    required this.session,
    required this.social,
    required this.catalog,
    required this.account,
  });

  factory AppServices.create(SharedPreferences prefs, {ApiClient? api, SocketService? socket}) {
    final a = api ?? ApiClient();
    final s = socket ?? SocketService();
    return AppServices(
      api: a,
      socket: s,
      auth: AuthState(a, prefs),
      settings: SettingsState(prefs),
      session: SessionState(s),
      social: SocialState(a, s),
      catalog: CatalogState(a),
      account: AccountState(a),
    );
  }

  List<SingleChildWidget> get providers => [
        Provider<ApiClient>.value(value: api),
        ChangeNotifierProvider<AuthState>.value(value: auth),
        ChangeNotifierProvider<SettingsState>.value(value: settings),
        ChangeNotifierProvider<SessionState>.value(value: session),
        ChangeNotifierProvider<SocialState>.value(value: social),
        ChangeNotifierProvider<CatalogState>.value(value: catalog),
        ChangeNotifierProvider<AccountState>.value(value: account),
      ];
}

class GameHubApp extends StatefulWidget {
  final AppServices services;
  final bool useGoogleFonts;
  const GameHubApp({super.key, required this.services, this.useGoogleFonts = true});

  @override
  State<GameHubApp> createState() => _GameHubAppState();
}

class _GameHubAppState extends State<GameHubApp> with WidgetsBindingObserver {
  final _nav = GlobalKey<NavigatorState>();
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  final _subs = <StreamSubscription<dynamic>>[];
  String? _socketToken;
  bool _roomOpen = false;

  AppServices get s => widget.services;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    s.socket.onUnauthenticated = s.auth.sessionExpired;
    s.auth.addListener(_onAuth);
    s.session.addListener(_onSession);
    _subs.add(s.session.notices.listen(_snack));
    _subs.add(s.social.inviteArrived.listen(_onInvite));
    _subs.add(s.social.requestArrived.listen(_onFriendRequest));
    _onAuth();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    s.auth.removeListener(_onAuth);
    s.session.removeListener(_onSession);
    for (final sub in _subs) {
      sub.cancel();
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Coming back from the background: ask the server for the current room / match state.
    if (state == AppLifecycleState.resumed && s.auth.signedIn && s.session.online) s.session.sync();
  }

  void _onAuth() {
    final token = s.auth.signedIn ? s.auth.token : null;
    if (token == _socketToken) return;
    _socketToken = token;
    _nav.currentState?.popUntil((r) => r.isFirst);
    if (token != null) {
      s.socket.connect(token);
      s.social.load();
      s.catalog.load();
      s.account.load();
    } else {
      s.socket.disconnect();
      s.session.reset();
      s.social.reset();
      s.account.reset();
    }
  }

  void _onSession() {
    if (s.session.room != null && !_roomOpen && s.auth.signedIn) {
      final nav = _nav.currentState;
      if (nav == null) return;
      _roomOpen = true;
      nav.push(MaterialPageRoute<void>(builder: (_) => const RoomScreen(), settings: const RouteSettings(name: 'room'))).whenComplete(() {
        _roomOpen = false;
        // If the route was closed while the server still has us seated, show it again.
        if (s.session.room != null) scheduleMicrotask(_onSession);
      });
    }
  }

  void _snack(String message) {
    _messenger.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  void _onFriendRequest(PlayerCard from) {
    if (!s.settings.friendRequestAlerts) return;
    _snack('${from.username} sent you a friend request.');
  }

  void _onInvite(GameInvite inv) {
    // The invitation stays listed on the Friends tab either way.
    if (!s.settings.inviteBanners) return;
    _messenger.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        duration: const Duration(seconds: 8),
        content: Text('${inv.fromName} invited you to play ${GameTypes.label(inv.gameType)}'),
        action: SnackBarAction(
          label: 'Join',
          onPressed: () async {
            final ack = await s.session.joinRoom(inv.roomCode);
            if (ack.ok) {
              s.social.forgetInvite(inv.id);
            } else {
              _snack(ack.message);
            }
          },
        ),
      ));
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: s.providers,
      child: Consumer<SettingsState>(
        builder: (context, settings, _) => MaterialApp(
          title: Brand.name,
          debugShowCheckedModeBanner: false,
          navigatorKey: _nav,
          scaffoldMessengerKey: _messenger,
          themeMode: settings.themeMode,
          theme: buildGhTheme(Brightness.light, useGoogleFonts: widget.useGoogleFonts, reduceMotion: settings.reduceMotion),
          darkTheme: buildGhTheme(Brightness.dark, useGoogleFonts: widget.useGoogleFonts, reduceMotion: settings.reduceMotion),
          home: const AppGate(),
        ),
      ),
    );
  }
}

/// Chooses the root screen from the auth state.
class AppGate extends StatelessWidget {
  const AppGate({super.key});

  @override
  Widget build(BuildContext context) {
    final status = context.select<AuthState, AuthStatus>((a) => a.status);
    final onboarded = context.select<SettingsState, bool>((s) => s.onboardingDone);
    return switch (status) {
      AuthStatus.loading => const SplashScreen(),
      AuthStatus.signedOut => onboarded ? const LoginScreen() : const OnboardingScreen(),
      AuthStatus.signedIn => const HomeShell(),
    };
  }
}
