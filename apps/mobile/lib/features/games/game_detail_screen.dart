import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/models/models.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/account_state.dart';
import '../../state/catalog_state.dart';
import '../../state/session_state.dart';
import '../../widgets/common.dart';
import '../../widgets/tiles.dart';
import 'games_tab.dart' show FavoriteButton;

/// Game description, how-to-play and the three ways to start a match.
class GameDetailScreen extends StatefulWidget {
  final GameInfo game;
  const GameDetailScreen({super.key, required this.game});

  @override
  State<GameDetailScreen> createState() => _GameDetailScreenState();
}

class _GameDetailScreenState extends State<GameDetailScreen> {
  String _difficulty = 'medium';
  int _opponents = 1;
  int _onlinePlayers = 2;
  int _friendPlayers = 4;
  bool _similarSkill = false;
  final _code = TextEditingController();

  @override
  void initState() {
    super.initState();
    _onlinePlayers = widget.game.minPlayers;
    _friendPlayers = widget.game.maxPlayers;
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _playAi(GameInfo g) async {
    final session = context.read<SessionState>();
    await runAck(context, session.createRoom(gameType: g.id, maxPlayers: _opponents + 1, ai: List.filled(_opponents, _difficulty), autoStart: true));
  }

  Future<void> _createRoom(GameInfo g) async {
    final session = context.read<SessionState>();
    await runAck(context, session.createRoom(gameType: g.id, maxPlayers: _friendPlayers));
  }

  Future<void> _join() async {
    final code = _code.text.trim().toUpperCase();
    if (code.length != Limits.roomCodeLength) {
      showSnack(context, 'Room codes are ${Limits.roomCodeLength} characters long.');
      return;
    }
    FocusScope.of(context).unfocus();
    final ok = await runAck(context, context.read<SessionState>().joinRoom(code));
    if (ok) _code.clear();
  }

  Widget _segments<T>(List<(T, String)> items, T selected, void Function(T) onChanged) => SizedBox(
        width: double.infinity,
        child: SegmentedButton<T>(
          showSelectedIcon: false,
          segments: [for (final (value, label) in items) ButtonSegment(value: value, label: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis))],
          selected: {selected},
          onSelectionChanged: (s) => onChanged(s.first),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    // Prefer the catalog's copy so the live activity line follows refreshes.
    final g = context.watch<CatalogState>().byId(widget.game.id) ?? widget.game;
    final rating = context.watch<AccountState>().rating;
    final session = context.watch<SessionState>();
    final queue = session.queue;
    final queuedHere = queue.queued && queue.gameType == g.id;
    final queuedElsewhere = queue.queued && !queuedHere;
    final tableSizes = [for (var n = g.minPlayers; n <= g.maxPlayers; n++) n];
    final activity = g.activityLine;

    return Scaffold(
      appBar: AppBar(
        title: Text(g.name),
        actions: [Padding(padding: const EdgeInsets.only(right: 8), child: FavoriteButton(gameType: g.id, gameName: g.name))],
      ),
      body: Column(
        children: [
          const ConnectionBanner(),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 32),
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(Gh.radiusCard), boxShadow: Gh.shadow(context)),
                  child: GameCover(g.id, width: double.infinity, height: 148),
                ),
                const SizedBox(height: 16),
                Text(g.tagline, style: t.headlineSmall),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    Pill('${g.minPlayers}–${g.maxPlayers} players', icon: Icons.group_outlined),
                    Pill(g.duration, icon: Icons.schedule_rounded),
                    if (activity != null) Pill(activity, color: ext.success, icon: Icons.circle),
                  ],
                ),
                const SizedBox(height: 12),
                Text(g.description, style: t.bodyMedium?.copyWith(color: ext.muted)),

                // ---------------------------------------------------- vs AI
                if (g.modes.contains('ai')) ...[
                  const SectionTitle('Play vs AI'),
                  GhCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const MutedText('Difficulty'),
                        const SizedBox(height: 8),
                        _segments<String>([for (final d in difficulties) (d, cap(d))], _difficulty, (v) => setState(() => _difficulty = v)),
                        const SizedBox(height: 14),
                        const MutedText('AI opponents'),
                        const SizedBox(height: 8),
                        _segments<int>([for (var n = g.minPlayers - 1; n <= g.maxPlayers - 1; n++) (n, '$n')], _opponents, (v) => setState(() => _opponents = v)),
                        const SizedBox(height: 16),
                        BusyButton(
                          key: const Key('play-ai'),
                          expand: true,
                          icon: Icons.smart_toy_outlined,
                          label: const Text('Start match'),
                          onPressed: () => _playAi(g),
                        ),
                      ],
                    ),
                  ),
                ],

                // ---------------------------------------------------- online
                if (g.modes.contains('online')) ...[
                  const SectionTitle('Play online'),
                  GhCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (queuedHere) ...[
                          Row(
                            children: [
                              const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4)),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('Looking for players…', style: t.titleSmall),
                                    MutedText(
                                      '${queue.players ?? _onlinePlayers}-player table'
                                      '${queue.waiting != null ? ' · ${queue.waiting} waiting' : ''}'
                                      '${queue.skill == 'similar' ? ' · similar skill' : ''}',
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          if (queue.skill == 'similar') ...[
                            const SizedBox(height: 8),
                            const MutedText('The rating range widens the longer you wait.'),
                          ],
                          const SizedBox(height: 14),
                          BusyButton(
                            expand: true,
                            outlined: true,
                            icon: Icons.close_rounded,
                            label: const Text('Cancel search'),
                            onPressed: () => runAck(context, session.queueLeave()),
                          ),
                        ] else ...[
                          Row(children: [
                            const Expanded(child: MutedText('Ranked matchmaking against other players at a table of this size.')),
                            if (rating != null) ...[
                              const SizedBox(width: 12),
                              Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                                Text('$rating', key: const Key('my-rating'), style: t.titleLarge),
                                const MutedText('Your rating'),
                              ]),
                            ],
                          ]),
                          const SizedBox(height: 12),
                          _segments<int>([for (final n in tableSizes) (n, '$n players')], _onlinePlayers, (v) => setState(() => _onlinePlayers = v)),
                          const SizedBox(height: 6),
                          SwitchListTile(
                            key: const Key('similar-skill'),
                            contentPadding: EdgeInsets.zero,
                            title: const Text('Similar skill'),
                            subtitle: const MutedText('Only match players close to your rating. May take longer.'),
                            value: _similarSkill,
                            onChanged: (v) => setState(() => _similarSkill = v),
                          ),
                          const SizedBox(height: 8),
                          BusyButton(
                            key: const Key('find-match'),
                            expand: true,
                            icon: Icons.public_rounded,
                            label: Text(queuedElsewhere ? 'Searching for ${GameTypes.label(queue.gameType)}…' : 'Find a match'),
                            onPressed: queuedElsewhere ? null : () => runAck(context, session.queueJoin(g.id, _onlinePlayers, skill: _similarSkill ? 'similar' : 'any')),
                          ),
                          if (queuedElsewhere)
                            Center(
                              child: TextButton(onPressed: () => runAck(context, session.queueLeave()), child: const Text('Cancel that search')),
                            ),
                        ],
                      ],
                    ),
                  ),
                ],

                // ---------------------------------------------------- friends
                if (g.modes.contains('friends')) ...[
                  const SectionTitle('Play with friends'),
                  GhCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const MutedText('Create a private room and share its code, or join a friend\'s room.'),
                        const SizedBox(height: 12),
                        _segments<int>([for (final n in tableSizes) (n, '$n seats')], _friendPlayers, (v) => setState(() => _friendPlayers = v)),
                        const SizedBox(height: 12),
                        BusyButton(key: const Key('create-room'), expand: true, icon: Icons.add_rounded, label: const Text('Create private room'), onPressed: () => _createRoom(g)),
                        const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Divider()),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _code,
                                textCapitalization: TextCapitalization.characters,
                                maxLength: Limits.roomCodeLength,
                                inputFormatters: [FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]'))],
                                style: t.titleMedium?.copyWith(letterSpacing: 4),
                                decoration: const InputDecoration(hintText: 'ROOM CODE', counterText: ''),
                                onSubmitted: (_) => _join(),
                              ),
                            ),
                            const SizedBox(width: 10),
                            BusyButton(outlined: true, label: const Text('Join'), onPressed: _join),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],

                const SectionTitle('How to play'),
                GhCard(
                  child: Column(
                    children: [
                      for (var i = 0; i < g.howToPlay.length; i++)
                        Padding(
                          padding: EdgeInsets.only(bottom: i == g.howToPlay.length - 1 ? 0 : 14),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                width: 26,
                                height: 26,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: ext.border, width: 1.5)),
                                child: Text('${i + 1}', style: t.labelSmall?.copyWith(color: ext.accent, fontWeight: FontWeight.w800)),
                              ),
                              const SizedBox(width: 12),
                              Expanded(child: Padding(padding: const EdgeInsets.only(top: 3), child: Text(g.howToPlay[i]))),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
