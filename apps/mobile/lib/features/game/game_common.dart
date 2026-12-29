import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/room.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/session_state.dart';
import '../../state/settings_state.dart';
import '../../widgets/common.dart';
import '../../widgets/player_actions.dart';

String seatLabel(RoomView room, int? seat) => seat != null && seat == room.yourSeat ? 'You' : room.nameOf(seat);

/// Opens the add-friend / report / block sheet for another human in the room.
/// Does nothing for your own seat and for AI seats.
void showSeatActions(BuildContext context, RoomView room, int seat, {List<PlayerAction> extra = const []}) {
  final s = room.seatOf(seat);
  if (s == null || s.isAI || s.userId == null || seat == room.yourSeat) return;
  showPlayerActions(context, userId: s.userId!, name: s.name, avatar: s.avatar, subtitle: s.isHost ? 'Host of this room' : 'In this room', extra: extra);
}

/// A seat's avatar with the reaction that player sent a moment ago (from the `reaction` event).
class SeatAvatar extends StatelessWidget {
  final RoomView room;
  final int seat;
  final double size;
  final Color? ring;
  final bool? online;
  const SeatAvatar({super.key, required this.room, required this.seat, this.size = 32, this.ring, this.online});

  @override
  Widget build(BuildContext context) {
    final reaction = context.select<SessionState, SeatReaction?>((s) => s.reactions[seat]);
    final avatar = AvatarCircle(room.seatOf(seat)?.avatar, size: size, ring: ring, online: online);
    if (reaction == null) return avatar;
    final motion = context.read<SettingsState>().motion(const Duration(milliseconds: 220));
    final bubble = size < 36 ? 22.0 : 26.0;
    return Stack(clipBehavior: Clip.none, children: [
      avatar,
      Positioned(
        right: -bubble * 0.45,
        top: -bubble * 0.45,
        child: TweenAnimationBuilder<double>(
          key: ValueKey(reaction.serial),
          tween: Tween(begin: 0.6, end: 1),
          duration: motion,
          curve: Curves.easeOutBack,
          builder: (context, v, child) => Transform.scale(scale: v, child: child),
          child: Semantics(
            liveRegion: true,
            label: '${room.nameOf(seat)} reacted: ${reactionLabels[reaction.emote] ?? reaction.emote}',
            child: Container(
              key: Key('reaction-$seat'),
              width: bubble,
              height: bubble,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                shape: BoxShape.circle,
                border: Border.all(color: GhColors.of(context).border),
                boxShadow: Gh.shadow(context),
              ),
              child: Icon(reactionIcon(reaction.emote), size: bubble * 0.62, color: reactionColor(context, reaction.emote)),
            ),
          ),
        ),
      ),
    ]);
  }
}

/// Status line + turn countdown shared by the turn-based games.
class TurnHeader extends StatelessWidget {
  final String status;
  final String? detail;
  final int? deadline;
  final int totalMs;
  final int Function() serverNow;
  final Color color;
  final bool myTurn;
  const TurnHeader({
    super.key,
    required this.status,
    this.detail,
    required this.deadline,
    required this.totalMs,
    required this.serverNow,
    required this.color,
    required this.myTurn,
  });

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        if (myTurn) ...[Pill('Your turn', color: GhColors.of(context).accent), const SizedBox(width: 8)],
        Expanded(child: Text(status, style: t.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
      ]),
      SizedBox(height: 20, child: detail == null ? null : Align(alignment: Alignment.centerLeft, child: MutedText(detail!, maxLines: 1))),
      const SizedBox(height: 4),
      DeadlineBar(deadline: deadline, totalMs: totalMs, serverNow: serverNow, color: color),
    ]);
  }
}

/// Compact player badge: avatar, name, a game-specific line, turn highlight, connection state.
/// Tapping another human's badge opens the add-friend / report / block sheet.
class SeatChip extends StatelessWidget {
  final RoomView room;
  final int seat;
  final bool active;
  final Color? color;
  final String line;
  final Widget? trailing;
  const SeatChip({super.key, required this.room, required this.seat, required this.active, required this.line, this.color, this.trailing});

  @override
  Widget build(BuildContext context) {
    final s = room.seatOf(seat);
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    final accent = color ?? scheme.primary;
    final offline = s != null && !s.isAI && !s.connected;
    final other = s != null && !s.isAI && s.userId != null && seat != room.yourSeat;
    final radius = BorderRadius.circular(Gh.radiusControl);
    return AnimatedContainer(
      duration: context.read<SettingsState>().motion(const Duration(milliseconds: 180)),
      decoration: BoxDecoration(
        color: active ? Color.alphaBlend(accent.withValues(alpha: 0.12), scheme.surface) : scheme.surface,
        borderRadius: radius,
        border: Border.all(color: active ? accent : ext.border, width: active ? 1.8 : 1),
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          borderRadius: radius,
          onTap: other ? () => showSeatActions(context, room, seat) : null,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
            child: Row(children: [
              SeatAvatar(room: room, seat: seat, size: 32, ring: color),
              const SizedBox(width: 8),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  Row(children: [
                    Flexible(child: Text(seatLabel(room, seat), style: t.labelLarge, maxLines: 1, overflow: TextOverflow.ellipsis)),
                    if (s?.isAI ?? false) Padding(padding: const EdgeInsets.only(left: 4), child: Icon(Icons.smart_toy_outlined, size: 13, color: ext.muted)),
                    if (offline) Padding(padding: const EdgeInsets.only(left: 4), child: Icon(Icons.wifi_off_rounded, size: 13, color: ext.danger)),
                  ]),
                  MutedText(offline ? (s.autopilot ? 'Offline · autopilot' : 'Reconnecting…') : line, maxLines: 1),
                ]),
              ),
              ?trailing,
            ]),
          ),
        ),
      ),
    );
  }
}
