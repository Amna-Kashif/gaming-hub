import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/game_views.dart';
import '../../core/models/json.dart';
import '../../core/models/room.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/session_state.dart';
import '../../state/settings_state.dart';
import '../../widgets/common.dart';
import '../../widgets/table_art.dart';
import '../../widgets/tiles.dart';
import 'game_common.dart';

/// Word Battle round screen. Answers are checked by the server; the result comes back in the
/// `answer` event of the next `game_state_update`, and the word itself only in `reveal`.
class WordBattleGame extends StatefulWidget {
  final RoomView room;
  final WbView view;
  const WordBattleGame({super.key, required this.room, required this.view});

  @override
  State<WordBattleGame> createState() => _WordBattleGameState();
}

class _WordBattleGameState extends State<WordBattleGame> with SingleTickerProviderStateMixin {
  late final AnimationController _shake;
  final _input = TextEditingController();
  final _focus = FocusNode();
  StreamSubscription<GameUpdate>? _sub;
  bool _sending = false;
  bool? _lastCorrect;
  String? _feedback;

  SessionState get _session => context.read<SessionState>();
  SettingsState get _settings => context.read<SettingsState>();

  @override
  void initState() {
    super.initState();
    _shake = AnimationController(vsync: this, duration: const Duration(milliseconds: 420));
    _sub = _session.updates.listen(_onUpdate);
  }

  @override
  void didUpdateWidget(WordBattleGame old) {
    super.didUpdateWidget(old);
    if (widget.view.round != old.view.round) {
      _input.clear();
      _lastCorrect = null;
      _feedback = null;
    }
  }

  @override
  void dispose() {
    _sub?.cancel();
    _shake.dispose();
    _input.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onUpdate(GameUpdate u) {
    final v = u.view;
    if (v is! WbView || !mounted) return;
    for (final e in u.events) {
      if (e['type'] == 'answer' && asIntOrNull(e['seat']) == v.yourSeat) {
        final correct = asBool(e['correct']);
        _settings.cue(strong: correct);
        setState(() {
          _lastCorrect = correct;
          _feedback = correct ? 'Correct! +${asInt(e['points'])} points' : 'Not quite — try again';
        });
        if (correct) {
          _focus.unfocus();
        } else {
          _input.clear();
          if (!_settings.reduceMotion) _shake.forward(from: 0);
        }
      } else if (e['type'] == 'hint' && asIntOrNull(e['seat']) == v.yourSeat) {
        setState(() {
          _lastCorrect = null;
          _feedback = 'A letter was revealed (costs part of this round\'s score)';
        });
      }
    }
  }

  Future<void> _submit() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    await runAck(context, _session.act({'type': 'answer', 'text': text}));
    if (mounted) setState(() => _sending = false);
  }

  Future<void> _hint() async {
    if (_sending) return;
    setState(() => _sending = true);
    await runAck(context, _session.act({'type': 'hint'}));
    if (mounted) setState(() => _sending = false);
  }

  static String _typeTitle(String type) => switch (type) {
        'guess' => 'Guess the word from the clues',
        'scramble' => 'Unscramble the letters',
        'missing' => 'Fill in the missing letters',
        _ => 'Which word matches this definition?',
      };

  @override
  Widget build(BuildContext context) {
    final v = widget.view;
    final room = widget.room;
    final ch = v.challenge;
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final scheme = Theme.of(context).colorScheme;
    final you = v.you;
    final inRound = v.phase == 'round';
    final canAnswer = inRound && you != null && !you.answered && you.attemptsLeft > 0;
    final reveal = v.reveal;
    final board = [...v.players]..sort((a, b) => b.score.compareTo(a.score));

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      children: [
        Row(children: [
          Expanded(child: Text(v.isFinished ? 'Final round' : 'Round ${v.round} of ${v.totalRounds}', style: t.titleLarge)),
          Pill(cap(ch.category), color: scheme.primary),
          const SizedBox(width: 6),
          Pill(cap(ch.difficulty), color: switch (ch.difficulty) { 'easy' => ext.success, 'medium' => ext.highlight, _ => ext.danger }),
        ]),
        const SizedBox(height: 10),
        if (inRound)
          DeadlineBar(deadline: v.roundEnd, start: v.roundStart, totalMs: v.roundEnd - v.roundStart, serverNow: () => _session.serverNow, color: scheme.primary)
        else if (!v.isFinished)
          Row(children: [
            const Padding(padding: EdgeInsets.only(right: 10), child: MutedText('Next round in')),
            Expanded(child: DeadlineBar(deadline: v.deadline, totalMs: 5000, serverNow: () => _session.serverNow, color: ext.muted, warn: false)),
          ]),
        const SizedBox(height: 12),

        // ------------------------------------------------ challenge
        GhCard(
          elevated: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_typeTitle(ch.type), style: t.titleSmall?.copyWith(color: ext.accent)),
            const SizedBox(height: 10),
            if (ch.type == 'guess')
              for (var i = 0; i < ch.clues.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Container(
                      width: 22,
                      height: 22,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: ext.border, width: 1.5)),
                      child: Text('${i + 1}', style: t.labelSmall?.copyWith(color: ext.accent, fontWeight: FontWeight.w800)),
                    ),
                    const SizedBox(width: 10),
                    Expanded(child: Text(ch.clues[i], style: t.bodyLarge)),
                  ]),
                ),
            if (ch.type == 'guess' && inRound) const MutedText('More clues appear as the clock runs down.'),
            if (ch.type == 'scramble' && ch.scrambled != null)
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final c in ch.scrambled!.split(''))
                  MapleTile(letter: c, size: 42),
              ]),
            if (ch.definition != null && ch.type == 'clue')
              Text(ch.definition!, style: t.bodyLarge),
            const SizedBox(height: 14),
            // letter slots from `pattern` (known letters, own hints; everything after the round)
            SizedBox(
              width: double.infinity,
              child: FeltPanel(
                tone: FeltTone.word,
                radius: 14,
                padding: const EdgeInsets.all(12),
                child: Wrap(spacing: 5, runSpacing: 6, children: [
                  for (final letter in ch.pattern)
                    SizedBox(
                      width: 32,
                      height: 40,
                      child: CustomPaint(
                        painter: const RecessedSlotPainter(),
                        child: letter == null ? null : Center(child: Padding(padding: const EdgeInsets.only(bottom: 3), child: MapleTile(letter: letter, size: 27))),
                      ),
                    ),
                ]),
              ),
            ),
            const SizedBox(height: 6),
            MutedText('${ch.length} letters'),
          ]),
        ),
        const SizedBox(height: 12),

        // ------------------------------------------------ answer / feedback
        if (inRound && you != null) ...[
          if (you.answered)
            GhCard(
              color: Color.alphaBlend(ext.success.withValues(alpha: 0.12), scheme.surface),
              borderColor: ext.success,
              child: Row(children: [
                Icon(Icons.check_circle_rounded, color: ext.success),
                const SizedBox(width: 10),
                Expanded(child: Text('Correct! +${you.gained} points. Waiting for the other players…', style: t.titleSmall)),
              ]),
            )
          else ...[
            AnimatedBuilder(
              animation: _shake,
              builder: (context, child) => Transform.translate(offset: Offset(math.sin(_shake.value * math.pi * 6) * 8 * (1 - _shake.value), 0), child: child),
              child: Row(children: [
                Expanded(
                  child: TextField(
                    key: const Key('wb-input'),
                    controller: _input,
                    focusNode: _focus,
                    enabled: canAnswer,
                    autocorrect: false,
                    enableSuggestions: false,
                    textCapitalization: TextCapitalization.none,
                    textInputAction: TextInputAction.send,
                    maxLength: 64,
                    decoration: InputDecoration(hintText: canAnswer ? 'Type your answer' : 'No attempts left', counterText: ''),
                    onSubmitted: (_) {
                      _submit();
                      _focus.requestFocus();
                    },
                  ),
                ),
                const SizedBox(width: 8),
                SizedBox(height: 52, child: FilledButton(key: const Key('wb-submit'), onPressed: canAnswer && !_sending ? _submit : null, child: const Text('Submit'))),
              ]),
            ),
            const SizedBox(height: 8),
            Row(children: [
              if (v.hintsEnabled)
                OutlinedButton.icon(
                  key: const Key('wb-hint'),
                  onPressed: canAnswer && you.hintsLeft > 0 && !_sending ? _hint : null,
                  icon: const Icon(Icons.lightbulb_outline_rounded, size: 18),
                  label: Text('Hint (${you.hintsLeft})'),
                ),
              const Spacer(),
              MutedText('${you.attemptsLeft} attempt${you.attemptsLeft == 1 ? '' : 's'} left'),
            ]),
          ],
          if (_feedback != null && !you.answered)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(children: [
                Icon(
                  _lastCorrect == null ? Icons.lightbulb_rounded : (_lastCorrect! ? Icons.check_circle_rounded : Icons.cancel_rounded),
                  size: 18,
                  color: _lastCorrect == null ? ext.highlight : (_lastCorrect! ? ext.success : ext.danger),
                ),
                const SizedBox(width: 8),
                Expanded(child: Text(_feedback!, style: t.labelLarge?.copyWith(color: _lastCorrect == false ? ext.danger : null))),
              ]),
            ),
        ],
        if (inRound && you == null) const MutedText('You are watching this match.'),

        // ------------------------------------------------ reveal
        if (reveal != null) ...[
          GhCard(
            color: scheme.primaryContainer.withValues(alpha: 0.55),
            borderColor: scheme.primary.withValues(alpha: 0.5),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const MutedText('The answer was'),
              Text(reveal.answer.toUpperCase(), style: t.headlineSmall?.copyWith(letterSpacing: 2)),
              const SizedBox(height: 4),
              Text(reveal.definition),
              const Divider(height: 24),
              for (final r in reveal.results)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(children: [
                    Icon(r.correct ? Icons.check_circle_rounded : Icons.cancel_rounded, size: 18, color: r.correct ? ext.success : ext.muted),
                    const SizedBox(width: 8),
                    Expanded(child: Text(seatLabel(room, r.seat), overflow: TextOverflow.ellipsis)),
                    if (r.timeMs != null) Padding(padding: const EdgeInsets.only(right: 10), child: MutedText('${(r.timeMs! / 1000).toStringAsFixed(1)}s')),
                    Text(r.correct ? '+${r.gained}' : '0', style: t.titleSmall),
                  ]),
                ),
            ]),
          ),
        ],

        // ------------------------------------------------ scoreboard
        SectionTitle(v.isFinished ? 'Final scores' : 'Scoreboard'),
        for (var i = 0; i < board.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: GhCard(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              borderColor: board[i].seat == v.yourSeat ? scheme.primary : null,
              onTap: board[i].seat != v.yourSeat && room.seatOf(board[i].seat)?.userId != null ? () => showSeatActions(context, room, board[i].seat) : null,
              child: Row(children: [
                SizedBox(width: 22, child: Text('${i + 1}', style: t.titleSmall)),
                SeatAvatar(room: room, seat: board[i].seat, size: 34),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(seatLabel(room, board[i].seat), style: t.titleSmall, overflow: TextOverflow.ellipsis),
                    MutedText('${board[i].correct} correct${board[i].streak >= 2 ? ' · ${board[i].streak} in a row' : ''}'),
                  ]),
                ),
                if (inRound)
                  Padding(
                    padding: const EdgeInsets.only(right: 10),
                    child: board[i].answered
                        ? Icon(Icons.check_circle_rounded, color: ext.success, size: 20)
                        : Icon(Icons.more_horiz_rounded, color: ext.muted, size: 20),
                  ),
                Text('${board[i].score}', style: t.titleMedium),
              ]),
            ),
          ),
      ],
    );
  }
}
