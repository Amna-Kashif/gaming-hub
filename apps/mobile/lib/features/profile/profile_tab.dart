import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/models/models.dart';
import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/account_state.dart';
import '../../state/auth_state.dart';
import '../../state/social_state.dart';
import '../../widgets/common.dart';
import '../../widgets/tiles.dart';
import '../auth/login_screen.dart';
import '../settings/settings_screen.dart';

IconData achievementIcon(String icon) => switch (icon) {
      'footprints' => Icons.directions_walk_rounded,
      'trophy' => Icons.emoji_events_outlined,
      'flame' => Icons.local_fire_department_outlined,
      'calendar-check' => Icons.event_available_outlined,
      'dice-5' => Icons.casino_outlined,
      'spell-check' => Icons.spellcheck_rounded,
      'layers' => Icons.layers_outlined,
      'sparkles' => Icons.auto_awesome_outlined,
      'bot' => Icons.smart_toy_outlined,
      'swords' => Icons.sports_kabaddi_rounded,
      'star' => Icons.star_outline_rounded,
      _ => Icons.workspace_premium_outlined,
    };

/// Profile: level, rating and streaks, stats, friends, recent activity, achievements and match
/// history (`GET /profile`). Settings live on their own screen.
class ProfileTab extends StatelessWidget {
  final void Function(int tab)? onOpenTab;
  const ProfileTab({super.key, this.onOpenTab});

  @override
  Widget build(BuildContext context) {
    final api = context.read<ApiClient>();
    final account = context.read<AccountState>();
    return AsyncView<Profile>(
      load: () async {
        final p = await api.profile();
        account.noteRating(p.rating);
        return p;
      },
      builder: (context, p, reload) => _ProfileBody(p: p, reload: reload, onOpenTab: onOpenTab),
    );
  }
}

/// One line of the merged "recent activity" feed.
class _Activity {
  final DateTime at;
  final MatchSummary? match;
  final Achievement? achievement;
  const _Activity(this.at, {this.match, this.achievement});
}

class _ProfileBody extends StatelessWidget {
  final Profile p;
  final Future<void> Function() reload;
  final void Function(int tab)? onOpenTab;
  const _ProfileBody({required this.p, required this.reload, this.onOpenTab});

  Future<void> _pickAvatar(BuildContext context, String current) async {
    final auth = context.read<AuthState>();
    final picked = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Choose your emblem', style: Theme.of(ctx).textTheme.titleLarge),
            const SizedBox(height: 4),
            const MutedText('Twelve original game pieces. Other players see it next to your name.'),
            const SizedBox(height: 16),
            GridView.count(
              crossAxisCount: 4,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 6,
              crossAxisSpacing: 6,
              childAspectRatio: 0.82,
              children: [
                for (final id in avatarIds)
                  InkWell(
                    key: Key('avatar-$id'),
                    borderRadius: BorderRadius.circular(Gh.radiusControl),
                    onTap: () => Navigator.pop(ctx, id),
                    child: Semantics(
                      selected: id == current,
                      button: true,
                      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        AvatarCircle('preset:$id', size: 56, ring: id == current ? Theme.of(ctx).colorScheme.primary : null),
                        const SizedBox(height: 6),
                        Text(avatarLabels[id] ?? id, style: Theme.of(ctx).textTheme.labelMedium?.copyWith(fontWeight: id == current ? FontWeight.w700 : null)),
                      ]),
                    ),
                  ),
              ],
            ),
          ]),
        ),
      ),
    );
    if (picked == null || picked == current || !context.mounted) return;
    try {
      await auth.updateProfile(avatar: picked);
    } catch (e) {
      if (context.mounted) showSnack(context, errorText(e));
    }
  }

  Future<void> _editUsername(BuildContext context, String current) async {
    final auth = context.read<AuthState>();
    final saved = await showDialog<bool>(context: context, builder: (_) => _UsernameDialog(auth: auth, current: current));
    if (saved == true && context.mounted) showSnack(context, 'Username updated.');
  }

  Future<void> _upgrade(BuildContext context) async {
    final auth = context.read<AuthState>();
    final saved = await showDialog<bool>(context: context, builder: (_) => _UpgradeDialog(auth: auth));
    if (saved == true && context.mounted) {
      showSnack(context, 'Account saved. You can now sign in on any device.');
      reload();
    }
  }

  void _openSettings(BuildContext context) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SettingsScreen()));

  Widget _figure(BuildContext context, IconData icon, String value, String label) => Expanded(
        child: GhCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, size: 20, color: GhColors.of(context).accent),
            const SizedBox(height: 8),
            Text(value, style: Theme.of(context).textTheme.headlineSmall),
            MutedText(label, maxLines: 1),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final auth = context.watch<AuthState>();
    final social = context.watch<SocialState>();
    final user = auth.user ?? p.user;
    final unlocked = {for (final a in p.achievements) a.id: a};
    final stats = {for (final s in p.stats) s.gameType: s};
    final muted = ext.muted;
    final winRate = p.user.totalGames == 0 ? 0 : (p.user.totalWins * 100 / p.user.totalGames).round();
    final friends = [...social.bundle.friends]..sort((a, b) => a.online == b.online ? a.username.compareTo(b.username) : (a.online ? -1 : 1));
    final activity = [
      for (final m in p.matches) if (m.finishedAt != null) _Activity(m.finishedAt!, match: m),
      for (final a in p.achievements) if (a.unlockedAt != null) _Activity(a.unlockedAt!, achievement: a),
    ]..sort((a, b) => b.at.compareTo(a.at));

    return ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 32), children: [
      Row(children: [
        Expanded(child: Text('Profile', style: t.headlineMedium)),
        IconButton(key: const Key('open-settings'), tooltip: 'Settings', onPressed: () => _openSettings(context), icon: const Icon(Icons.settings_outlined)),
      ]),
      const SizedBox(height: 12),
      Row(children: [
        Stack(clipBehavior: Clip.none, children: [
          InkWell(
            customBorder: const CircleBorder(),
            onTap: () => _pickAvatar(context, avatarId(user.avatar)),
            child: AvatarCircle(user.avatar, size: 80),
          ),
          Positioned(
            right: -6,
            bottom: -6,
            child: IconButton.filled(
              key: const Key('change-avatar'),
              tooltip: 'Change emblem',
              style: IconButton.styleFrom(
                backgroundColor: Theme.of(context).colorScheme.primary,
                foregroundColor: Theme.of(context).colorScheme.onPrimary,
                minimumSize: const Size(36, 36),
                padding: EdgeInsets.zero,
                tapTargetSize: MaterialTapTargetSize.padded,
              ),
              iconSize: 16,
              onPressed: () => _pickAvatar(context, avatarId(user.avatar)),
              icon: const Icon(Icons.edit_rounded),
            ),
          ),
        ]),
        const SizedBox(width: 18),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Flexible(child: Text(user.username, style: t.headlineSmall, overflow: TextOverflow.ellipsis)),
              IconButton(tooltip: 'Edit username', onPressed: () => _editUsername(context, user.username), icon: const Icon(Icons.edit_outlined, size: 20)),
            ]),
            if (user.isGuest) Pill('Guest account', color: ext.highlight) else MutedText(user.email ?? '', maxLines: 1),
          ]),
        ),
      ]),
      const SizedBox(height: 18),
      GhCard(
        elevated: true,
        child: Column(children: [
          XpBar(level: p.user.level, into: p.user.xpIntoLevel, forNext: p.user.xpForNext),
          const SizedBox(height: 16),
          Row(children: [
            StatBox('Games', '${p.user.totalGames}'),
            StatBox('Wins', '${p.user.totalWins}'),
            StatBox('Losses', '${p.user.totalLosses}'),
            StatBox('Win rate', '$winRate%'),
          ]),
        ]),
      ),
      const SizedBox(height: 10),
      Row(children: [
        _figure(context, Icons.trending_up_rounded, '${p.rating}', 'Rating'),
        const SizedBox(width: 10),
        _figure(context, Icons.local_fire_department_outlined, '${p.winStreak}', 'Win streak'),
        const SizedBox(width: 10),
        _figure(context, Icons.military_tech_outlined, '${p.bestStreak}', 'Best streak'),
      ]),
      if (user.isGuest) ...[
        const SizedBox(height: 12),
        GhCard(
          color: Color.alphaBlend(ext.highlight.withValues(alpha: 0.1), Theme.of(context).colorScheme.surface),
          borderColor: ext.highlight.withValues(alpha: 0.6),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Save your progress', style: t.titleMedium),
            const SizedBox(height: 4),
            const Text('Add an email and password to keep your stats, friends and achievements.'),
            const SizedBox(height: 12),
            FilledButton.icon(onPressed: () => _upgrade(context), icon: const Icon(Icons.verified_user_outlined, size: 18), label: const Text('Create full account')),
          ]),
        ),
      ],

      SectionTitle('Friends', trailing: onOpenTab == null ? null : TextButton(onPressed: () => onOpenTab!(2), child: Text(friends.isEmpty ? 'Find friends' : 'All ${friends.length}'))),
      if (!social.loaded && social.error == null)
        const SkeletonList(rows: 1)
      else if (friends.isEmpty)
        const GhCard(child: EmptyView(icon: Icons.group_outlined, title: 'No friends yet', subtitle: 'Add players you enjoy a game with.'))
      else
        SizedBox(
          height: 88,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: friends.length.clamp(0, 12),
            separatorBuilder: (_, _) => const SizedBox(width: 14),
            itemBuilder: (context, i) => SizedBox(
              width: 68,
              child: Column(children: [
                AvatarCircle(friends[i].avatar, size: 54, online: friends[i].online),
                const SizedBox(height: 6),
                Text(friends[i].username, style: t.labelSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              ]),
            ),
          ),
        ),

      const SectionTitle('Recent activity'),
      if (activity.isEmpty)
        const GhCard(child: EmptyView(icon: Icons.history_rounded, title: 'Nothing yet', subtitle: 'Matches you finish and achievements you unlock appear here.'))
      else
        GhCard(
          key: const Key('recent-activity'),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          child: Column(children: [
            for (final a in activity.take(8))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  if (a.match != null)
                    GameGlyph(a.match!.gameType, size: 34)
                  else
                    Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(color: ext.highlight.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(9)),
                      child: Icon(achievementIcon(a.achievement!.icon), size: 18, color: ext.highlight),
                    ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      a.match != null
                          ? '${a.match!.won ? 'Won' : 'Finished ${ordinal(a.match!.placement)} in'} ${a.match!.won ? 'a ' : ''}${GameTypes.label(a.match!.gameType)}${a.match!.won ? ' match' : ''}'
                          : 'Unlocked ${a.achievement!.name}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  const SizedBox(width: 8),
                  MutedText(timeAgo(a.at)),
                ]),
              ),
          ]),
        ),

      const SectionTitle('Stats by game'),
      for (final g in GameTypes.all)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Builder(builder: (context) {
            final s = stats[g];
            final played = s?.gamesPlayed ?? 0;
            final rate = played == 0 ? 0 : ((s!.wins * 100) / played).round();
            return GhCard(
              padding: const EdgeInsets.all(12),
              child: Row(children: [
                GameGlyph(g, size: 44),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Flexible(child: Text(GameTypes.label(g), style: t.titleSmall, overflow: TextOverflow.ellipsis)),
                      if (p.favoriteGame == g && played > 0) ...[const SizedBox(width: 8), Pill('Most played', color: ext.accent)],
                    ]),
                    MutedText(played == 0 ? 'Not played yet' : '$played played · ${s!.wins} won · ${s.losses} lost'),
                  ]),
                ),
                Text('$rate%', style: t.titleMedium),
              ]),
            );
          }),
        ),

      SectionTitle('Achievements', trailing: MutedText('${unlocked.length} / ${p.allAchievements.length}')),
      GhCard(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(children: [
          if (p.allAchievements.isEmpty) const EmptyView(icon: Icons.workspace_premium_outlined, title: 'No achievements to show'),
          for (final a in p.allAchievements)
            ListTile(
              dense: true,
              leading: Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: unlocked.containsKey(a.id) ? ext.highlight.withValues(alpha: 0.14) : Colors.transparent,
                  shape: BoxShape.circle,
                  border: Border.all(color: unlocked.containsKey(a.id) ? ext.highlight : ext.border, width: 1.5),
                ),
                child: Icon(achievementIcon(a.icon), color: unlocked.containsKey(a.id) ? ext.highlight : muted, size: 20),
              ),
              title: Text(a.name, style: t.titleSmall?.copyWith(color: unlocked.containsKey(a.id) ? null : muted)),
              subtitle: MutedText(a.description),
              trailing: unlocked.containsKey(a.id)
                  ? Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Icon(Icons.check_circle_rounded, color: ext.success, size: 20),
                      MutedText(timeAgo(unlocked[a.id]!.unlockedAt)),
                    ])
                  : Icon(Icons.lock_outline_rounded, color: muted, size: 18),
            ),
        ]),
      ),

      const SectionTitle('Match history'),
      if (p.matches.isEmpty)
        const GhCard(child: EmptyView(icon: Icons.history_rounded, title: 'No matches yet', subtitle: 'Your finished games are listed here.'))
      else
        for (final m in p.matches) Padding(padding: const EdgeInsets.only(bottom: 8), child: MatchTile(m)),

      const SizedBox(height: 20),
      GhCard(
        padding: EdgeInsets.zero,
        child: ListTile(
          leading: const Icon(Icons.settings_outlined),
          title: const Text('Settings'),
          subtitle: const MutedText('Theme, sound, notifications, privacy, account'),
          trailing: const Icon(Icons.chevron_right_rounded),
          onTap: () => _openSettings(context),
        ),
      ),
    ]);
  }
}

class _UsernameDialog extends StatefulWidget {
  final AuthState auth;
  final String current;
  const _UsernameDialog({required this.auth, required this.current});
  @override
  State<_UsernameDialog> createState() => _UsernameDialogState();
}

class _UsernameDialogState extends State<_UsernameDialog> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.current);
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    final name = _name.text.trim();
    if (name == widget.current) return Navigator.pop(context, false);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.auth.updateProfile(username: name);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = errorText(e);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Edit username'),
        content: Form(
          key: _form,
          child: TextFormField(
            controller: _name,
            autofocus: true,
            maxLength: Limits.usernameMax,
            decoration: InputDecoration(labelText: 'Username', errorText: _error),
            validator: Validators.username,
            onFieldSubmitted: (_) => _save(),
          ),
        ),
        actions: [
          TextButton(onPressed: _busy ? null : () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: _busy ? null : _save, child: const Text('Save')),
        ],
      );
}

class _UpgradeDialog extends StatefulWidget {
  final AuthState auth;
  const _UpgradeDialog({required this.auth});
  @override
  State<_UpgradeDialog> createState() => _UpgradeDialogState();
}

class _UpgradeDialogState extends State<_UpgradeDialog> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.auth.upgradeGuest(_email.text.trim(), _password.text);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = errorText(e);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Create full account'),
        content: Form(
          key: _form,
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              if (_error != null) AuthErrorBox(_error!),
              TextFormField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email'),
                validator: Validators.email,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password', helperText: 'At least 8 characters'),
                validator: Validators.newPassword,
                onFieldSubmitted: (_) => _save(),
              ),
            ]),
          ),
        ),
        actions: [
          TextButton(onPressed: _busy ? null : () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: _busy ? null : _save, child: const Text('Save account')),
        ],
      );
}
