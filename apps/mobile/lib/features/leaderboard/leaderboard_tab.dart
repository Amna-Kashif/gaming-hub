import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/models/models.dart';
import '../../core/protocol.dart';
import '../../state/auth_state.dart';
import '../../widgets/common.dart';
import '../../widgets/tiles.dart';

/// Leaderboards with period / game / ranked-casual filters (`GET /leaderboard`).
class LeaderboardTab extends StatefulWidget {
  const LeaderboardTab({super.key});

  @override
  State<LeaderboardTab> createState() => _LeaderboardTabState();
}

class _LeaderboardTabState extends State<LeaderboardTab> {
  String _period = 'all';
  String _mode = 'ranked';
  String? _game;

  List<LeaderboardEntry>? _entries;
  String? _error;
  bool _loading = false;
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final id = ++_request;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final entries = await context.read<ApiClient>().leaderboard(period: _period, game: _game, mode: _mode);
      if (!mounted || id != _request) return;
      setState(() => _entries = entries);
    } catch (e) {
      if (!mounted || id != _request) return;
      setState(() {
        _error = errorText(e);
        _entries = null;
      });
    } finally {
      if (mounted && id == _request) setState(() => _loading = false);
    }
  }

  void _set(VoidCallback change) {
    setState(change);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final myId = context.select<AuthState, String?>((a) => a.user?.id);
    final ranked = _mode == 'ranked';
    final entries = _entries;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 20, 20, 28), children: [
        Text('Leaderboards', style: t.headlineMedium),
        const SizedBox(height: 4),
        const MutedText('Every result here was recorded by the server.'),
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 'all', label: Text('All time')),
              ButtonSegment(value: 'monthly', label: Text('Monthly')),
              ButtonSegment(value: 'weekly', label: Text('Weekly')),
            ],
            selected: {_period},
            onSelectionChanged: (s) => _set(() => _period = s.first),
          ),
        ),
        const SizedBox(height: 10),
        SizedBox(
          width: double.infinity,
          child: SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 'ranked', label: Text('Ranked'), icon: Icon(Icons.public_rounded)),
              ButtonSegment(value: 'casual', label: Text('Casual'), icon: Icon(Icons.weekend_outlined)),
            ],
            selected: {_mode},
            onSelectionChanged: (s) => _set(() => _mode = s.first),
          ),
        ),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            ChoiceChip(label: const Text('All games'), selected: _game == null, onSelected: (_) => _set(() => _game = null)),
            for (final g in GameTypes.all)
              Padding(
                padding: const EdgeInsets.only(left: 8),
                child: ChoiceChip(label: Text(GameTypes.label(g)), selected: _game == g, onSelected: (_) => _set(() => _game = g)),
              ),
          ]),
        ),
        const SizedBox(height: 6),
        MutedText(ranked ? 'Public matchmaking games between players, ordered by points.' : 'Every finished match, including games vs AI, ordered by wins.'),
        const SizedBox(height: 12),
        if (_loading) const Padding(padding: EdgeInsets.only(bottom: 12), child: LinearProgressIndicator(minHeight: 3)),
        if (_error != null)
          GhCard(child: ErrorView(_error!, onRetry: _load))
        else if (entries == null)
          const SkeletonList(rows: 5)
        else if (entries.isEmpty)
          const GhCard(child: EmptyView(icon: Icons.leaderboard_outlined, title: 'Nobody here yet', subtitle: 'Play a match to claim the top spot.'))
        else
          for (final e in entries)
            Padding(padding: const EdgeInsets.only(bottom: 8), child: LeaderboardRow(e, ranked: ranked, highlight: e.id == myId)),
      ]),
    );
  }
}
