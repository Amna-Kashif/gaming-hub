import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/room.dart';
import '../../core/protocol.dart';
import '../../core/socket_service.dart';
import '../../core/theme.dart';
import '../../state/account_state.dart';
import '../../state/session_state.dart';
import '../../widgets/common.dart';

/// Opens the room chat as a bottom sheet (lobby, match and results all use the same one).
Future<void> showChatSheet(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => const ChatPanel(),
    );

/// Chat button for the room app bar with an unread badge.
class ChatButton extends StatelessWidget {
  const ChatButton({super.key});
  @override
  Widget build(BuildContext context) {
    final unread = context.select<SessionState, int>((s) => s.unreadChat);
    return IconButton(
      key: const Key('room-chat'),
      tooltip: unread > 0 ? 'Chat, $unread unread' : 'Chat',
      onPressed: () => showChatSheet(context),
      icon: Badge(isLabelVisible: unread > 0, label: Text(unread > 9 ? '9+' : '$unread'), child: const Icon(Icons.chat_bubble_outline_rounded)),
    );
  }
}

/// Message list (`chat_history` + `chat_message`), reactions, quick-chat chips and a text box.
/// Everything is sent to the server, which cleans, rate-limits and delivers it.
class ChatPanel extends StatefulWidget {
  const ChatPanel({super.key});

  @override
  State<ChatPanel> createState() => _ChatPanelState();
}

class _ChatPanelState extends State<ChatPanel> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  SessionState? _session;
  int _seen = 0;
  String? _notice;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _session = context.read<SessionState>();
    _seen = _session!.chat.length;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _session!.setChatOpen(true);
      _jumpToEnd();
    });
  }

  @override
  void dispose() {
    _session?.setChatOpen(false);
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _jumpToEnd() {
    if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
  }

  /// Turns a failed ack into a friendly line under the message list.
  void _report(Ack ack) {
    if (!mounted) return;
    setState(() {
      _notice = ack.ok
          ? null
          : switch (ack.code) {
              'RATE_LIMITED' => 'Easy there — you are sending messages very quickly. Try again in a few seconds.',
              'CHAT_DISABLED' => 'Chat is turned off in your privacy settings.',
              'OFFLINE' || 'TIMEOUT' => 'You are offline. Your message was not sent.',
              _ => ack.message,
            };
    });
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    final ack = await _session!.sendChat(text);
    if (!mounted) return;
    if (ack.ok) _input.clear();
    setState(() => _sending = false);
    _report(ack);
  }

  Future<void> _quick(int id) async => _report(await _session!.sendQuickChat(id));
  Future<void> _react(String emote) async => _report(await _session!.sendReaction(emote));

  Future<void> _enableChat() async {
    try {
      await context.read<AccountState>().setChatEnabled(true);
      if (mounted) setState(() => _notice = null);
    } catch (e) {
      if (mounted) setState(() => _notice = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<SessionState>();
    final chatOn = context.watch<AccountState>().settings.chatEnabled;
    final room = session.room;
    final messages = session.chat;
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;

    if (messages.length != _seen) {
      _seen = messages.length;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _jumpToEnd();
      });
    }

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.72,
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 8, 4),
            child: Row(children: [
              Expanded(child: Text('Room chat', style: t.titleLarge)),
              IconButton(tooltip: 'Close chat', onPressed: () => Navigator.pop(context), icon: const Icon(Icons.close_rounded)),
            ]),
          ),
          const Divider(),
          Expanded(
            child: messages.isEmpty
                ? const Center(
                    child: EmptyView(
                      icon: Icons.forum_outlined,
                      title: 'No messages yet',
                      subtitle: 'Say hello, or tap a quick message below.',
                    ),
                  )
                : ListView.builder(
                    key: const Key('chat-list'),
                    controller: _scroll,
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                    itemCount: messages.length,
                    itemBuilder: (context, i) => _bubble(context, room, messages[i]),
                  ),
          ),
          if (_notice != null)
            Container(
              key: const Key('chat-notice'),
              width: double.infinity,
              margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(color: ext.highlight.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(Gh.radiusControl)),
              child: Row(children: [
                Icon(Icons.info_outline_rounded, size: 18, color: ext.highlight),
                const SizedBox(width: 8),
                Expanded(child: Text(_notice!, style: t.bodySmall)),
              ]),
            ),
          Container(
            decoration: BoxDecoration(color: scheme.surface, border: Border(top: BorderSide(color: ext.border))),
            padding: const EdgeInsets.only(top: 6, bottom: 10),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              // reactions: shown on your chip for everyone in the room
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  for (final r in reactions)
                    IconButton(
                      key: Key('react-$r'),
                      tooltip: 'React: ${reactionLabels[r]}',
                      onPressed: () => _react(r),
                      icon: Icon(reactionIcon(r), color: reactionColor(context, r)),
                    ),
                ]),
              ),
              if (!chatOn)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 4),
                  child: Row(children: [
                    const Expanded(child: MutedText('Chat is off in your privacy settings. Reactions still work.')),
                    TextButton(key: const Key('chat-enable'), onPressed: _enableChat, child: const Text('Turn on')),
                  ]),
                )
              else ...[
                SizedBox(
                  height: 44,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    itemCount: quickChat.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (context, i) => ActionChip(key: Key('quick-$i'), label: Text(quickChat[i]), onPressed: () => _quick(i)),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 8, 0),
                  child: Row(children: [
                    Expanded(
                      child: TextField(
                        key: const Key('chat-input'),
                        controller: _input,
                        maxLength: Limits.chatMax,
                        minLines: 1,
                        maxLines: 3,
                        textCapitalization: TextCapitalization.sentences,
                        textInputAction: TextInputAction.send,
                        decoration: const InputDecoration(hintText: 'Message the room', counterText: '', isDense: true),
                        onSubmitted: (_) => _send(),
                      ),
                    ),
                    const SizedBox(width: 4),
                    IconButton.filled(
                      key: const Key('chat-send'),
                      tooltip: 'Send message',
                      style: IconButton.styleFrom(backgroundColor: scheme.primary, foregroundColor: scheme.onPrimary),
                      onPressed: _sending ? null : _send,
                      icon: const Icon(Icons.arrow_upward_rounded),
                    ),
                  ]),
                ),
              ],
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _bubble(BuildContext context, RoomView? room, ChatMessage m) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    if (m.isSystem) {
      // System lines (e.g. "The host ended the match.") are centred notes, not bubbles.
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(children: [
          const Expanded(child: Divider()),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Text(m.text, key: Key('chat-system-${m.id}'), style: t.labelSmall?.copyWith(color: ext.muted, fontStyle: FontStyle.italic)),
          ),
          const Expanded(child: Divider()),
        ]),
      );
    }
    final mine = room != null && m.seat != null && m.seat == room.yourSeat;
    final bubble = Container(
      constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.72),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: mine ? scheme.primary : ext.raised,
        borderRadius: BorderRadius.only(
          topLeft: const Radius.circular(14),
          topRight: const Radius.circular(14),
          bottomLeft: Radius.circular(mine ? 14 : 4),
          bottomRight: Radius.circular(mine ? 4 : 14),
        ),
        border: m.kind == 'quick' && !mine ? Border.all(color: ext.border) : null,
      ),
      child: Text(m.text, style: t.bodyMedium?.copyWith(color: mine ? scheme.onPrimary : null)),
    );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        mainAxisAlignment: mine ? MainAxisAlignment.end : MainAxisAlignment.start,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (!mine) ...[AvatarCircle(room?.seatOf(m.seat)?.avatar, size: 28), const SizedBox(width: 8)],
          Column(crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
            if (!mine) Padding(padding: const EdgeInsets.only(left: 4, bottom: 2), child: Text(m.name, style: t.labelSmall?.copyWith(color: ext.muted))),
            bubble,
          ]),
        ],
      ),
    );
  }
}
