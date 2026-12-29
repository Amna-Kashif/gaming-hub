import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../state/auth_state.dart';
import '../../state/session_state.dart';
import '../../state/social_state.dart';
import '../../widgets/common.dart';
import '../friends/friends_tab.dart';
import '../games/games_tab.dart';
import '../leaderboard/leaderboard_tab.dart';
import '../profile/profile_tab.dart';
import 'dashboard_tab.dart';

/// Signed-in root: bottom navigation over the five main sections.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;
  final _visited = <int>{0};

  /// Bumped when a room closes so the dashboard and profile reload fresh stats.
  int _epoch = 0;
  bool _hadRoom = false;
  SessionState? _session;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final session = context.read<SessionState>();
    if (_session != session) {
      _session?.removeListener(_onSession);
      _session = session..addListener(_onSession);
      _hadRoom = session.room != null;
    }
  }

  @override
  void dispose() {
    _session?.removeListener(_onSession);
    super.dispose();
  }

  void _onSession() {
    final has = _session?.room != null;
    if (_hadRoom && !has && mounted) {
      context.read<AuthState>().refresh();
      setState(() => _epoch++);
    }
    _hadRoom = has;
  }

  void _go(int i) => setState(() {
        _index = i;
        _visited.add(i);
      });

  @override
  Widget build(BuildContext context) {
    final badge = context.select<SocialState, int>((s) => s.badgeCount);
    Widget tab(int i, Widget Function() build) => _visited.contains(i) ? build() : const SizedBox.shrink();
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(children: [
          const ConnectionBanner(),
          const QueueBanner(),
          Expanded(
            child: IndexedStack(index: _index, children: [
              tab(0, () => DashboardTab(key: ValueKey('dash$_epoch'), onOpenTab: _go)),
              tab(1, () => const GamesTab()),
              tab(2, () => const FriendsTab()),
              tab(3, () => LeaderboardTab(key: ValueKey('lead$_epoch'))),
              tab(4, () => ProfileTab(key: ValueKey('profile$_epoch'), onOpenTab: _go)),
            ]),
          ),
        ]),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: _go,
        destinations: [
          const NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: 'Home'),
          const NavigationDestination(icon: Icon(Icons.grid_view_outlined), selectedIcon: Icon(Icons.grid_view_rounded), label: 'Games'),
          NavigationDestination(
            icon: Badge(isLabelVisible: badge > 0, label: Text('$badge'), child: const Icon(Icons.group_outlined)),
            selectedIcon: Badge(isLabelVisible: badge > 0, label: Text('$badge'), child: const Icon(Icons.group_rounded)),
            label: 'Friends',
          ),
          const NavigationDestination(icon: Icon(Icons.leaderboard_outlined), selectedIcon: Icon(Icons.leaderboard_rounded), label: 'Ranks'),
          const NavigationDestination(icon: Icon(Icons.person_outline_rounded), selectedIcon: Icon(Icons.person_rounded), label: 'Profile'),
        ],
      ),
    );
  }
}
