import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/models/json.dart';
import '../../core/models/room.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/catalog_state.dart';
import '../../state/session_state.dart';
import '../../state/social_state.dart';
import '../../widgets/common.dart';
import '../../widgets/player_actions.dart';
import '../../widgets/tiles.dart';
import '../game/game_common.dart';

/// Presentation metadata for room settings. Values are always validated by the server
/// (`update_settings` → `BAD_SETTINGS`); this only describes how to draw each control.
class SettingSpec {
  final String key;
  final String label;
  final Map<String, String>? options;
  final int min;
  final int max;
  final int step;
  const SettingSpec(this.key, this.label, {this.options, this.min = 0, this.max = 0, this.step = 1});
}

const _settingSpecs = <String, List<SettingSpec>>{
  GameTypes.ludo: [
    SettingSpec('releaseOn', 'Leave the yard on', options: {'six': 'A six', 'one-or-six': 'A one or six'}),
    SettingSpec('sixGrantsExtraTurn', 'A six earns an extra roll'),
    SettingSpec('captureGrantsExtraTurn', 'A capture earns an extra roll'),
    SettingSpec('homeGrantsExtraTurn', 'Reaching home earns an extra roll'),
    SettingSpec('threeSixesForfeit', 'Three sixes in a row forfeit the turn'),
    SettingSpec('blocks', 'Two tokens together form a block'),
    SettingSpec('turnSeconds', 'Turn timer (seconds)', min: 10, max: 120, step: 5),
  ],
  GameTypes.colorClash: [
    SettingSpec('handSize', 'Starting hand size', min: 5, max: 10),
    SettingSpec('stacking', 'Stack draw cards'),
    SettingSpec('drawUntilPlayable', 'Draw until a card is playable'),
    SettingSpec('lastCardCall', 'Enforce the "Last card!" call'),
    SettingSpec('turnSeconds', 'Turn timer (seconds)', min: 10, max: 120, step: 5),
  ],
  GameTypes.wordBattle: [
    SettingSpec('rounds', 'Rounds', min: 3, max: 12),
    SettingSpec('roundSeconds', 'Seconds per round', min: 10, max: 60, step: 5),
    SettingSpec('difficulty', 'Word difficulty', options: {'mixed': 'Mixed', 'easy': 'Easy', 'medium': 'Medium', 'hard': 'Hard'}),
    SettingSpec('hints', 'Allow hints'),
  ],
};

/// Specs for the settings the room actually has (unknown keys get a generic control).
List<SettingSpec> settingSpecsFor(String gameType, Json settings) {
  final known = _settingSpecs[gameType] ?? const <SettingSpec>[];
  final out = [for (final s in known) if (settings.containsKey(s.key)) s];
  for (final key in settings.keys) {
    if (out.any((s) => s.key == key)) continue;
    final v = settings[key];
    if (v is bool) out.add(SettingSpec(key, key));
    if (v is num) out.add(SettingSpec(key, key, min: 0, max: 999));
  }
  return out;
}

class LobbyView extends StatelessWidget {
  final RoomView room;
  const LobbyView({super.key, required this.room});

  Future<void> _copy(BuildContext context) async {
    await Clipboard.setData(ClipboardData(text: room.code));
    if (context.mounted) showSnack(context, 'Room code ${room.code} copied.');
  }

  Future<void> _copyInvite(BuildContext context) async {
    await Clipboard.setData(ClipboardData(
      text: 'Join my ${GameTypes.label(room.gameType)} room on ${Brand.name}! Open Games → ${GameTypes.label(room.gameType)} → Play with friends and enter code ${room.code}.',
    ));
    if (context.mounted) showSnack(context, 'Invite message copied — paste it into any chat.');
  }

  Future<void> _addAi(BuildContext context) async {
    final session = context.read<SessionState>();
    final difficulty = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 8), child: Align(alignment: Alignment.centerLeft, child: Text('Add an AI opponent', style: Theme.of(ctx).textTheme.titleLarge))),
          for (final d in difficulties)
            ListTile(
              leading: const Icon(Icons.smart_toy_outlined),
              title: Text(cap(d)),
              subtitle: MutedText(switch (d) { 'easy' => 'Plays casually', 'medium' => 'A fair challenge', _ => 'Plays to win' }),
              onTap: () => Navigator.pop(ctx, d),
            ),
          const SizedBox(height: 8),
        ]),
      ),
    );
    if (difficulty != null && context.mounted) await runAck(context, session.addAi(difficulty));
  }

  /// Removing a person (not an AI) is confirmed first.
  Future<void> _kick(BuildContext context, RoomSeat s) async {
    final session = context.read<SessionState>();
    final ok = await confirmAction(context, title: 'Remove ${s.name}?', message: 'They will be taken out of this room. They can rejoin with the code.', confirmLabel: 'Remove', destructive: true);
    if (ok && context.mounted) await runAck(context, session.kick(s.seat));
  }

  void _inviteSheet(BuildContext context) {
    showModalBottomSheet<void>(context: context, isScrollControlled: true, builder: (_) => _InviteSheet(room: room));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    final session = context.read<SessionState>();
    final info = context.watch<CatalogState>().byId(room.gameType);
    final host = room.amHost;
    final me = room.me;
    final open = room.maxPlayers - room.seats.length;
    final minSize = info?.minPlayers ?? 2;
    final maxSize = info?.maxPlayers ?? 4;
    final specs = settingSpecsFor(room.gameType, room.settings);

    return Column(children: [
      Expanded(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 16), children: [
          GhCard(
            elevated: true,
            child: Column(children: [
              const MutedText('Room code'),
              const SizedBox(height: 4),
              SelectableText(room.code, style: t.headlineMedium?.copyWith(letterSpacing: 8, fontFeatures: const [FontFeature.tabularFigures()])),
              const SizedBox(height: 12),
              Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
                OutlinedButton.icon(onPressed: () => _copy(context), icon: const Icon(Icons.copy_rounded, size: 18), label: const Text('Copy code')),
                OutlinedButton.icon(onPressed: () => _copyInvite(context), icon: const Icon(Icons.ios_share_rounded, size: 18), label: const Text('Copy invite')),
                FilledButton.tonalIcon(
                  onPressed: () => _inviteSheet(context),
                  icon: const Icon(Icons.person_add_alt_1_outlined, size: 18),
                  label: const Text('Invite friends'),
                ),
              ]),
            ]),
          ),
          SectionTitle('Players (${room.seats.length}/${room.maxPlayers})'),
          for (final s in room.seats)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: GhCard(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                borderColor: s.seat == room.yourSeat ? scheme.primary : null,
                child: Row(children: [
                  SeatAvatar(room: room, seat: s.seat, size: 44, online: s.isAI ? null : s.connected),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(s.seat == room.yourSeat ? '${s.name} (you)' : s.name, style: t.titleSmall, overflow: TextOverflow.ellipsis),
                      const SizedBox(height: 4),
                      Wrap(spacing: 6, runSpacing: 4, children: [
                        if (s.isHost) Pill('Host', color: ext.highlight, icon: Icons.star_rounded),
                        if (s.isAI) Pill('AI · ${cap(s.difficulty ?? 'medium')}', icon: Icons.smart_toy_outlined),
                        if (!s.isAI && !s.connected) Pill('Offline', color: ext.danger, icon: Icons.wifi_off_rounded),
                        if (s.ready) Pill('Ready', color: ext.success, icon: Icons.check_rounded) else const Pill('Not ready'),
                      ]),
                    ]),
                  ),
                  if (s.seat != room.yourSeat && !s.isAI && s.userId != null)
                    IconButton(
                      key: Key('seat-menu-${s.seat}'),
                      tooltip: 'Options for ${s.name}',
                      onPressed: () => showSeatActions(context, room, s.seat, extra: [
                        if (host) PlayerAction(Icons.person_remove_outlined, 'Remove from room', () async => _kick(context, s), destructive: true),
                      ]),
                      icon: const Icon(Icons.more_vert_rounded),
                    )
                  else if (host && s.seat != room.yourSeat)
                    IconButton(
                      tooltip: 'Remove AI',
                      onPressed: () => runAck(context, session.kick(s.seat)),
                      icon: const Icon(Icons.person_remove_outlined),
                    ),
                ]),
              ),
            ),
          for (var i = 0; i < open; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: GhCard(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                child: Row(children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: ext.border, width: 1.5)),
                    child: Icon(Icons.add_rounded, color: ext.muted),
                  ),
                  const SizedBox(width: 12),
                  const Expanded(child: MutedText('Open seat')),
                  if (host) TextButton.icon(onPressed: () => _addAi(context), icon: const Icon(Icons.smart_toy_outlined, size: 18), label: const Text('Add AI')),
                ]),
              ),
            ),
          if (host) ...[
            const SectionTitle('Table size'),
            SizedBox(
              width: double.infinity,
              child: SegmentedButton<int>(
                showSelectedIcon: false,
                segments: [for (var n = minSize; n <= maxSize; n++) ButtonSegment(value: n, label: Text('$n seats'))],
                selected: {room.maxPlayers.clamp(minSize, maxSize)},
                onSelectionChanged: (s) => runAck(context, session.updateSettings(maxPlayers: s.first)),
              ),
            ),
          ],
          SectionTitle('Game settings', trailing: host ? null : const MutedText('Set by the host')),
          GhCard(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Column(children: [
              if (specs.isEmpty) const Padding(padding: EdgeInsets.all(16), child: MutedText('This game has no settings.')),
              for (final spec in specs) _SettingRow(spec: spec, room: room, editable: host),
            ]),
          ),
        ]),
      ),
      Container(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
        decoration: BoxDecoration(color: scheme.surface, border: Border(top: BorderSide(color: ext.border))),
        child: host
            ? BusyButton(
                key: const Key('lobby-start'),
                expand: true,
                icon: Icons.play_arrow_rounded,
                label: const Text('Start game'),
                onPressed: () => runAck(context, session.startGame()),
              )
            : BusyButton(
                key: const Key('lobby-ready'),
                expand: true,
                outlined: me?.ready ?? false,
                icon: (me?.ready ?? false) ? Icons.undo_rounded : Icons.check_rounded,
                label: Text((me?.ready ?? false) ? 'Not ready' : "I'm ready"),
                onPressed: () => runAck(context, session.setReady(!(me?.ready ?? false))),
              ),
      ),
    ]);
  }
}

class _SettingRow extends StatelessWidget {
  final SettingSpec spec;
  final RoomView room;
  final bool editable;
  const _SettingRow({required this.spec, required this.room, required this.editable});

  void _set(BuildContext context, dynamic value) {
    runAck(context, context.read<SessionState>().updateSettings(settings: {...room.settings, spec.key: value}));
  }

  @override
  Widget build(BuildContext context) {
    final value = room.settings[spec.key];
    final t = Theme.of(context).textTheme;
    Widget control;
    if (value is bool) {
      control = editable
          ? Switch(value: value, onChanged: (v) => _set(context, v))
          : Pill(value ? 'On' : 'Off', color: value ? GhColors.of(context).success : null);
    } else if (spec.options != null) {
      final current = asString(value);
      control = editable
          ? DropdownButton<String>(
              value: spec.options!.containsKey(current) ? current : null,
              underline: const SizedBox.shrink(),
              borderRadius: BorderRadius.circular(Gh.radiusControl),
              items: [for (final e in spec.options!.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
              onChanged: (v) => v == null ? null : _set(context, v),
            )
          : Pill(spec.options![current] ?? current);
    } else if (value is num) {
      final n = value.toInt();
      control = editable
          ? Row(mainAxisSize: MainAxisSize.min, children: [
              IconButton(
                tooltip: 'Decrease',
                onPressed: n - spec.step < spec.min ? null : () => _set(context, n - spec.step),
                icon: const Icon(Icons.remove_circle_outline_rounded),
              ),
              SizedBox(width: 34, child: Text('$n', textAlign: TextAlign.center, style: t.titleSmall)),
              IconButton(
                tooltip: 'Increase',
                onPressed: n + spec.step > spec.max ? null : () => _set(context, n + spec.step),
                icon: const Icon(Icons.add_circle_outline_rounded),
              ),
            ])
          : Pill('$n');
    } else {
      control = Pill(asString(value));
    }
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Row(children: [
        Expanded(child: Text(spec.label)),
        const SizedBox(width: 8),
        control,
      ]),
    );
  }
}

class _InviteSheet extends StatefulWidget {
  final RoomView room;
  const _InviteSheet({required this.room});
  @override
  State<_InviteSheet> createState() => _InviteSheetState();
}

class _InviteSheetState extends State<_InviteSheet> {
  final _invited = <String>{};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<SocialState>().load(silent: context.read<SocialState>().loaded);
    });
  }

  @override
  Widget build(BuildContext context) {
    final social = context.watch<SocialState>();
    final session = context.watch<SessionState>();
    final seated = {for (final s in (session.room ?? widget.room).seats) s.userId};
    final friends = [...social.bundle.friends]..sort((a, b) => a.online == b.online ? a.username.compareTo(b.username) : (a.online ? -1 : 1));
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.7),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
            child: Align(alignment: Alignment.centerLeft, child: Text('Invite friends', style: Theme.of(context).textTheme.titleLarge)),
          ),
          if (!social.loaded)
            social.error != null ? ErrorView(social.error!, onRetry: social.load) : const SkeletonList(rows: 3, padding: EdgeInsets.symmetric(horizontal: 16))
          else if (friends.isEmpty)
            const EmptyView(
              icon: Icons.group_add_outlined,
              title: 'No friends to invite yet',
              subtitle: 'Add friends on the Friends tab, or share the room code instead.',
            )
          else
            Flexible(
              child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), children: [
                for (final f in friends)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: PlayerTile(
                      f,
                      trailing: seated.contains(f.id)
                          ? Pill('In room', color: GhColors.of(context).success)
                          : _invited.contains(f.id)
                              ? const Pill('Invited', icon: Icons.check_rounded)
                              : FilledButton.tonal(
                                  onPressed: () async {
                                    final ok = await runAck(context, session.inviteFriend(f.id));
                                    if (ok && mounted) setState(() => _invited.add(f.id));
                                  },
                                  child: const Text('Invite'),
                                ),
                    ),
                  ),
              ]),
            ),
        ]),
      ),
    );
  }
}
