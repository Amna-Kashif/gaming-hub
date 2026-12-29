import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/protocol.dart';
import '../core/theme.dart';
import '../state/account_state.dart';
import '../state/social_state.dart';
import 'common.dart';

/// Confirms, then blocks [userId] (`POST /blocks`). Returns whether the player was blocked.
Future<bool> blockPlayer(BuildContext context, String userId, String name) async {
  final account = context.read<AccountState>();
  final social = context.read<SocialState>();
  final ok = await confirmAction(
    context,
    title: 'Block $name?',
    message: 'You will not see their messages or reactions, you will not be matched together, and they cannot join your rooms. '
        'Any friendship or pending request is removed. You can unblock them in Settings.',
    confirmLabel: 'Block',
    destructive: true,
  );
  if (!ok) return false;
  try {
    await account.block(userId);
    social.load(silent: true);
    if (context.mounted) showSnack(context, '$name is blocked.');
    return true;
  } catch (e) {
    if (context.mounted) showSnack(context, errorText(e));
    return false;
  }
}

/// Opens the report sheet (reason + optional details) and sends `POST /reports`.
Future<void> reportPlayer(BuildContext context, String userId, String name) async {
  final sent = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    builder: (_) => _ReportSheet(userId: userId, name: name),
  );
  if (sent == true && context.mounted) showSnack(context, 'Thanks — your report about $name was sent.');
}

class _ReportSheet extends StatefulWidget {
  final String userId;
  final String name;
  const _ReportSheet({required this.userId, required this.name});
  @override
  State<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends State<_ReportSheet> {
  final _details = TextEditingController();
  String? _reason;
  String? _error;

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final reason = _reason;
    if (reason == null) return;
    setState(() => _error = null);
    try {
      await context.read<AccountState>().report(widget.userId, reason, details: _details.text.trim());
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Report ${widget.name}', style: t.titleLarge),
            const SizedBox(height: 4),
            const MutedText('Tell us what happened. Recent chat from the room you share is attached by the server.'),
            const SizedBox(height: 12),
            for (final e in reportReasons.entries)
              InkWell(
                key: Key('report-${e.key}'),
                borderRadius: BorderRadius.circular(Gh.radiusControl),
                onTap: () => setState(() => _reason = e.key),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Row(children: [
                    Icon(_reason == e.key ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded, color: _reason == e.key ? Theme.of(context).colorScheme.primary : ext.muted),
                    const SizedBox(width: 12),
                    Expanded(child: Text(e.value, style: t.bodyLarge)),
                  ]),
                ),
              ),
            const SizedBox(height: 8),
            TextField(
              controller: _details,
              maxLength: Limits.reportDetailsMax,
              minLines: 2,
              maxLines: 4,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(hintText: 'Details (optional)'),
            ),
            if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_error!, style: TextStyle(color: ext.danger))),
            BusyButton(key: const Key('report-send'), expand: true, label: const Text('Send report'), onPressed: _reason == null ? null : _send),
          ]),
        ),
      ),
    );
  }
}

/// Bottom sheet with what you can do about another player: add as a friend, block, report.
/// [extra] rows (e.g. "Remove friend", "Remove from room") are listed first.
Future<void> showPlayerActions(
  BuildContext context, {
  required String userId,
  required String name,
  required String? avatar,
  String? subtitle,
  List<PlayerAction> extra = const [],
}) {
  return showModalBottomSheet<void>(
    context: context,
    builder: (sheet) {
      final social = sheet.watch<SocialState>();
      final ext = GhColors.of(sheet);
      final friend = social.isFriend(userId);
      final pending = social.isPending(userId);
      Future<void> run(Future<void> Function() f) async {
        Navigator.pop(sheet);
        await f();
      }

      return SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
            child: Row(children: [
              AvatarCircle(avatar, size: 44),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(name, style: Theme.of(sheet).textTheme.titleMedium, overflow: TextOverflow.ellipsis),
                  if (subtitle != null) MutedText(subtitle),
                ]),
              ),
            ]),
          ),
          const Divider(),
          for (final a in extra)
            ListTile(
              leading: Icon(a.icon, color: a.destructive ? ext.danger : null),
              title: Text(a.label, style: a.destructive ? TextStyle(color: ext.danger) : null),
              onTap: () => run(a.run),
            ),
          if (!friend)
            ListTile(
              key: const Key('player-add'),
              enabled: !pending,
              leading: const Icon(Icons.person_add_alt_1_outlined),
              title: Text(pending ? 'Friend request pending' : 'Add friend'),
              onTap: () => run(() async {
                try {
                  final status = await social.sendRequest(userId);
                  if (context.mounted) showSnack(context, status == 'accepted' ? 'You and $name are now friends.' : 'Friend request sent to $name.');
                } catch (e) {
                  if (context.mounted) showSnack(context, errorText(e));
                }
              }),
            ),
          ListTile(
            key: const Key('player-report'),
            leading: const Icon(Icons.flag_outlined),
            title: const Text('Report'),
            onTap: () => run(() => reportPlayer(context, userId, name)),
          ),
          ListTile(
            key: const Key('player-block'),
            leading: Icon(Icons.block_rounded, color: ext.danger),
            title: Text('Block', style: TextStyle(color: ext.danger)),
            onTap: () => run(() async {
              await blockPlayer(context, userId, name);
            }),
          ),
          const SizedBox(height: 8),
        ]),
      );
    },
  );
}

class PlayerAction {
  final IconData icon;
  final String label;
  final Future<void> Function() run;
  final bool destructive;
  const PlayerAction(this.icon, this.label, this.run, {this.destructive = false});
}
