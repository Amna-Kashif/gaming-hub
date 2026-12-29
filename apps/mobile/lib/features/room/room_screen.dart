import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/game_views.dart';
import '../../core/models/room.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/session_state.dart';
import '../../state/settings_state.dart';
import '../../widgets/common.dart';
import '../../widgets/tiles.dart';
import '../game/color_clash_game.dart';
import '../game/ludo_game.dart';
import '../game/word_battle_game.dart';
import 'chat_sheet.dart';
import 'lobby_view.dart';
import 'results_overlay.dart';

/// The room the user is seated in: lobby → match → results, driven by `room_state.status`.
class RoomScreen extends StatefulWidget {
  const RoomScreen({super.key});

  @override
  State<RoomScreen> createState() => _RoomScreenState();
}

class _RoomScreenState extends State<RoomScreen> {
  SessionState? _session;
  ModalRoute<dynamic>? _route;
  StreamSubscription<String>? _turnSub;
  Timer? _turnTimer;
  bool _turnBanner = false;
  bool _closing = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _route = ModalRoute.of(context);
    final session = context.read<SessionState>();
    if (_session != session) {
      _session?.removeListener(_onSession);
      _turnSub?.cancel();
      _session = session..addListener(_onSession);
      _turnSub = session.turnStarted.listen(_onTurn);
    }
  }

  @override
  void dispose() {
    _session?.removeListener(_onSession);
    _turnSub?.cancel();
    _turnTimer?.cancel();
    super.dispose();
  }

  /// When the server no longer has us in a room (left, kicked, closed), close this screen
  /// together with any dialog or sheet opened on top of it.
  void _onSession() {
    if (_session?.room != null || _closing || !mounted) return;
    _closing = true;
    final route = _route;
    final nav = Navigator.of(context);
    if (route != null && route.isActive) {
      nav.popUntil((r) => r == route || r.isFirst);
      if (route.isCurrent && !route.isFirst) nav.pop();
    }
  }

  /// Turn notification: a haptic tick and a short banner, if the player wants them.
  void _onTurn(String _) {
    if (!mounted) return;
    final settings = context.read<SettingsState>();
    if (!settings.turnAlerts) return;
    settings.turnCue();
    _turnTimer?.cancel();
    setState(() => _turnBanner = true);
    _turnTimer = Timer(const Duration(milliseconds: 1800), () {
      if (mounted) setState(() => _turnBanner = false);
    });
  }

  Future<void> _leave() async {
    final session = context.read<SessionState>();
    final room = session.room;
    if (room == null) return;
    if (!room.isFinished) {
      final playing = room.isPlaying;
      final ok = await confirmAction(
        context,
        title: playing ? 'Leave the match?' : 'Leave the room?',
        message: playing ? 'The server will finish the game for your seat and this match counts as a loss.' : 'Your seat will be freed for someone else.',
        confirmLabel: 'Leave',
        cancelLabel: 'Stay',
        destructive: playing,
      );
      if (!ok) return;
    }
    final ack = await session.leaveRoom();
    if (!ack.ok && ack.code != 'NOT_IN_ROOM' && mounted) showSnack(context, ack.message);
  }

  Future<void> _endMatch() async {
    final session = context.read<SessionState>();
    final ok = await confirmAction(
      context,
      title: 'End this match?',
      message: 'The match stops for everyone and no result is recorded. You all return to the lobby.',
      confirmLabel: 'End match',
      cancelLabel: 'Keep playing',
      destructive: true,
    );
    if (ok && mounted) await runAck(context, session.endMatch());
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<SessionState>();
    final room = session.room;
    if (room == null) return const Scaffold(body: LoadingView());
    final canEnd = room.isPlaying && room.amHost && room.visibility == 'private';

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _leave();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(tooltip: 'Leave', icon: const Icon(Icons.close_rounded), onPressed: _leave),
          titleSpacing: 0,
          title: Row(children: [
            Flexible(child: Text(GameTypes.label(room.gameType), overflow: TextOverflow.ellipsis)),
            const SizedBox(width: 10),
            Pill(room.visibility == 'public' ? 'Ranked' : 'Room ${room.code}'),
          ]),
          actions: [
            const ChatButton(),
            if (canEnd)
              PopupMenuButton<String>(
                key: const Key('room-menu'),
                tooltip: 'Host options',
                onSelected: (_) => _endMatch(),
                itemBuilder: (context) => [
                  PopupMenuItem(
                    value: 'end',
                    child: Row(children: [
                      Icon(Icons.stop_circle_outlined, size: 20, color: GhColors.of(context).danger),
                      const SizedBox(width: 10),
                      const Text('End match'),
                    ]),
                  ),
                ],
              ),
            const SizedBox(width: 4),
          ],
        ),
        body: SafeArea(
          top: false,
          child: Column(children: [
            const ConnectionBanner(),
            Expanded(
              child: Stack(children: [
                Positioned.fill(child: room.isLobby ? LobbyView(room: room) : _match(session, room)),
                Positioned(top: 6, left: 0, right: 0, child: _TurnBanner(visible: _turnBanner && room.isPlaying)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _match(SessionState session, RoomView room) {
    final update = session.game;
    final view = update?.view;
    if (update == null || view == null) {
      return Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        const CircularProgressIndicator(strokeWidth: 3),
        const SizedBox(height: 16),
        const Text('Loading the match…'),
        const SizedBox(height: 8),
        TextButton(onPressed: session.sync, child: const Text('Refresh')),
      ]);
    }
    final game = switch (view) {
      LudoView v => LudoGame(room: room, view: v),
      CcView v => ColorClashGame(room: room, view: v),
      WbView v => WordBattleGame(room: room, view: v),
    };
    return Stack(children: [
      Positioned.fill(child: game),
      if (room.isFinished) Positioned.fill(child: ResultsOverlay(room: room, view: view, result: session.finished, onLeave: _leave)),
    ]);
  }
}

/// "Your turn" — slides in under the app bar for a moment; never blocks touches.
class _TurnBanner extends StatelessWidget {
  final bool visible;
  const _TurnBanner({required this.visible});

  @override
  Widget build(BuildContext context) {
    final ext = GhColors.of(context);
    final d = context.read<SettingsState>().motion(const Duration(milliseconds: 220));
    return IgnorePointer(
      child: AnimatedSlide(
        offset: visible ? Offset.zero : const Offset(0, -0.6),
        duration: d,
        curve: Curves.easeOut,
        child: AnimatedOpacity(
          opacity: visible ? 1 : 0,
          duration: d,
          child: Center(
            child: Semantics(
              liveRegion: visible,
              child: Container(
                key: const Key('turn-banner'),
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
                decoration: BoxDecoration(color: ext.accentFill, borderRadius: BorderRadius.circular(Gh.radiusControl), boxShadow: Gh.shadow(context)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.notifications_active_outlined, size: 18, color: ext.onAccent),
                  const SizedBox(width: 8),
                  Text('Your turn', style: Theme.of(context).textTheme.labelLarge?.copyWith(color: ext.onAccent)),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
