import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/settings_state.dart';
import '../../widgets/common.dart';

/// First-run introduction (4 pages). Finishing or skipping leads to sign-in.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final _controller = PageController();
  int _page = 0;

  static const _pages = [
    (Brand.tagline, Brand.description),
    ('Three games, one table', 'Ludo, Word Battle and Color Clash — quick matches you can finish in minutes, against friends, other players or a patient AI.'),
    ('Better with company', 'Open a private room, share the code, and chat and react while you play. Or let matchmaking find you a table.'),
    ('Something to play for', 'Daily challenges, achievements and leaderboards reward the games you actually finish — never what you pay.'),
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _finish() => context.read<SettingsState>().completeOnboarding();

  void _next() {
    if (_page == _pages.length - 1) return _finish();
    final settings = context.read<SettingsState>();
    if (settings.reduceMotion) {
      _controller.jumpToPage(_page + 1);
    } else {
      _controller.nextPage(duration: const Duration(milliseconds: 260), curve: Curves.easeOut);
    }
  }

  Widget _art(BuildContext context, int i) {
    final ext = GhColors.of(context);
    switch (i) {
      case 0:
        return const GhMark(size: 112);
      case 1:
        return SizedBox(
          width: 260,
          height: 170,
          child: Stack(alignment: Alignment.center, children: [
            Positioned(left: 0, top: 26, child: Transform.rotate(angle: -0.09, child: _shadowed(context, const GameCover(GameTypes.wordBattle, width: 112, height: 112)))),
            Positioned(right: 0, top: 26, child: Transform.rotate(angle: 0.09, child: _shadowed(context, const GameCover(GameTypes.colorClash, width: 112, height: 112)))),
            _shadowed(context, const GameCover(GameTypes.ludo, width: 132, height: 132)),
          ]),
        );
      case 2:
        return SizedBox(
          width: 240,
          height: 150,
          child: Stack(alignment: Alignment.center, children: [
            Container(
              width: 220,
              height: 104,
              decoration: BoxDecoration(color: ext.raised, borderRadius: BorderRadius.circular(52), border: Border.all(color: ext.border)),
            ),
            const Positioned(left: 4, top: 6, child: AvatarCircle('preset:panda', size: 58)),
            const Positioned(right: 4, top: 6, child: AvatarCircle('preset:cat', size: 58)),
            const Positioned(left: 28, bottom: 0, child: AvatarCircle('preset:alien', size: 58)),
            const Positioned(right: 28, bottom: 0, child: AvatarCircle('preset:octopus', size: 58)),
            Icon(Icons.forum_outlined, size: 34, color: ext.muted),
          ]),
        );
      default:
        return SizedBox(
          width: 240,
          child: GhCard(
            elevated: true,
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              for (final (icon, label, frac) in const [
                (Icons.flag_outlined, 'Daily challenge', 0.66),
                (Icons.workspace_premium_outlined, 'Achievements', 0.4),
                (Icons.leaderboard_outlined, 'Leaderboard', 0.85),
              ])
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 7),
                  child: Row(children: [
                    Icon(icon, size: 20, color: ext.accent),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(label, style: Theme.of(context).textTheme.labelLarge),
                        const SizedBox(height: 5),
                        ClipRRect(borderRadius: BorderRadius.circular(99), child: LinearProgressIndicator(value: frac, minHeight: 5, color: ext.accentFill)),
                      ]),
                    ),
                  ]),
                ),
            ]),
          ),
        );
    }
  }

  Widget _shadowed(BuildContext context, Widget child) =>
      DecoratedBox(decoration: BoxDecoration(borderRadius: BorderRadius.circular(Gh.radiusCard), boxShadow: Gh.shadow(context)), child: child);

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final last = _page == _pages.length - 1;
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 8, 0),
            child: Row(children: [
              const GhLogo(size: 26),
              const Spacer(),
              TextButton(onPressed: _finish, child: const Text('Skip')),
            ]),
          ),
          Expanded(
            child: PageView.builder(
              controller: _controller,
              itemCount: _pages.length,
              onPageChanged: (i) => setState(() => _page = i),
              itemBuilder: (context, i) {
                final (title, body) = _pages[i];
                return Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 32),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    SizedBox(height: 180, child: Center(child: ExcludeSemantics(child: _art(context, i)))),
                    const SizedBox(height: 36),
                    Text(title, style: t.headlineMedium, textAlign: TextAlign.center),
                    const SizedBox(height: 14),
                    Text(body, style: t.bodyLarge?.copyWith(color: ext.muted), textAlign: TextAlign.center),
                  ]),
                );
              },
            ),
          ),
          Semantics(
            label: 'Page ${_page + 1} of ${_pages.length}',
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var i = 0; i < _pages.length; i++)
                AnimatedContainer(
                  duration: context.read<SettingsState>().motion(const Duration(milliseconds: 180)),
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  width: i == _page ? 22 : 8,
                  height: 8,
                  decoration: BoxDecoration(color: i == _page ? Theme.of(context).colorScheme.primary : ext.border, borderRadius: BorderRadius.circular(99)),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
            child: SizedBox(
              width: double.infinity,
              height: 52,
              child: FilledButton(key: const Key('onboarding-next'), onPressed: _next, child: Text(last ? 'Get started' : 'Next')),
            ),
          ),
        ]),
      ),
    );
  }
}
