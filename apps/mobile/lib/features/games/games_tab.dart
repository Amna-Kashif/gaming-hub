import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models/models.dart';
import '../../core/theme.dart';
import '../../state/account_state.dart';
import '../../state/catalog_state.dart';
import '../../widgets/common.dart';
import 'game_detail_screen.dart';

/// Game library from `GET /games`: search, All / Favorites filter, recently played, live activity.
class GamesTab extends StatefulWidget {
  const GamesTab({super.key});

  @override
  State<GamesTab> createState() => _GamesTabState();
}

class _GamesTabState extends State<GamesTab> {
  final _search = TextEditingController();
  String _query = '';
  bool _favoritesOnly = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<CatalogState>().load();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _open(GameInfo g) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GameDetailScreen(game: g)));

  bool _matches(GameInfo g) {
    final q = _query.toLowerCase();
    return q.isEmpty || g.name.toLowerCase().contains(q) || g.tagline.toLowerCase().contains(q) || g.description.toLowerCase().contains(q);
  }

  @override
  Widget build(BuildContext context) {
    final catalog = context.watch<CatalogState>();
    final account = context.watch<AccountState>();
    final t = Theme.of(context).textTheme;
    if (!catalog.loaded) {
      if (catalog.error != null) return OfflineView(message: catalog.error, onRetry: () => catalog.load(force: true));
      return const SkeletonPage();
    }
    final games = [for (final g in catalog.games) if (_matches(g) && (!_favoritesOnly || account.isFavorite(g.id))) g];
    final recent = [for (final id in account.recentGames) ?catalog.byId(id)];
    final filtering = _query.isNotEmpty || _favoritesOnly;

    return RefreshIndicator(
      onRefresh: () => catalog.load(force: true),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          Text('Games', style: t.headlineMedium),
          const SizedBox(height: 4),
          const MutedText('Pick a game, then choose how you want to play.'),
          const SizedBox(height: 16),
          TextField(
            key: const Key('games-search'),
            controller: _search,
            onChanged: (v) => setState(() => _query = v.trim()),
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: 'Search games',
              prefixIcon: const Icon(Icons.search_rounded),
              suffixIcon: _query.isEmpty
                  ? null
                  : IconButton(
                      tooltip: 'Clear search',
                      icon: const Icon(Icons.close_rounded),
                      onPressed: () {
                        _search.clear();
                        setState(() => _query = '');
                      },
                    ),
            ),
          ),
          const SizedBox(height: 12),
          Row(children: [
            ChoiceChip(key: const Key('filter-all'), label: const Text('All'), selected: !_favoritesOnly, onSelected: (_) => setState(() => _favoritesOnly = false)),
            const SizedBox(width: 8),
            ChoiceChip(
              key: const Key('filter-favorites'),
              avatar: Icon(Icons.favorite_rounded, size: 16, color: _favoritesOnly ? Theme.of(context).colorScheme.onPrimary : GhColors.of(context).accent),
              label: Text('Favorites${account.settings.favoriteGames.isEmpty ? '' : ' (${account.settings.favoriteGames.length})'}'),
              selected: _favoritesOnly,
              onSelected: (_) => setState(() => _favoritesOnly = true),
            ),
          ]),
          if (recent.isNotEmpty && !filtering) ...[
            const SectionTitle('Recently played'),
            SizedBox(
              height: 56,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: recent.length,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (context, i) {
                  final g = recent[i];
                  return GhCard(
                    key: Key('recent-${g.id}'),
                    padding: const EdgeInsets.fromLTRB(8, 8, 16, 8),
                    onTap: () => _open(g),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      GameGlyph(g.id, size: 38),
                      const SizedBox(width: 10),
                      Text(g.name, style: t.labelLarge),
                    ]),
                  );
                },
              ),
            ),
          ],
          const SizedBox(height: 20),
          if (games.isEmpty)
            GhCard(
              child: EmptyView(
                icon: _favoritesOnly && _query.isEmpty ? Icons.favorite_border_rounded : Icons.search_off_rounded,
                title: _favoritesOnly && _query.isEmpty ? 'No favorites yet' : 'No games match "$_query"',
                subtitle: _favoritesOnly && _query.isEmpty ? 'Tap the heart on a game to keep it here.' : 'Try a different word.',
                action: OutlinedButton(
                  onPressed: () {
                    _search.clear();
                    setState(() {
                      _query = '';
                      _favoritesOnly = false;
                    });
                  },
                  child: const Text('Show all games'),
                ),
              ),
            ),
          for (final g in games) Padding(padding: const EdgeInsets.only(bottom: 14), child: GameCard(game: g)),
        ],
      ),
    );
  }
}

/// Favourite toggle for a game; persisted with `PATCH /settings { favoriteGames }`.
class FavoriteButton extends StatelessWidget {
  final String gameType;
  final String gameName;
  const FavoriteButton({super.key, required this.gameType, required this.gameName});

  @override
  Widget build(BuildContext context) {
    final account = context.watch<AccountState>();
    final fav = account.isFavorite(gameType);
    final ext = GhColors.of(context);
    return IconButton(
      key: Key('favorite-$gameType'),
      tooltip: fav ? 'Remove $gameName from favorites' : 'Add $gameName to favorites',
      isSelected: fav,
      style: IconButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.surface, side: BorderSide(color: ext.border)),
      icon: Icon(Icons.favorite_border_rounded, color: ext.muted),
      selectedIcon: Icon(Icons.favorite_rounded, color: ext.accent),
      onPressed: () async {
        try {
          await account.toggleFavorite(gameType);
        } catch (e) {
          if (context.mounted) showSnack(context, errorText(e));
        }
      },
    );
  }
}

class GameCard extends StatelessWidget {
  final GameInfo game;
  const GameCard({super.key, required this.game});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final ext = GhColors.of(context);
    final activity = game.activityLine;
    return GhCard(
      key: Key('game-card-${game.id}'),
      elevated: true,
      padding: EdgeInsets.zero,
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GameDetailScreen(game: game))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Stack(children: [
          GameCover(game.id, width: double.infinity, height: 124, radius: 0),
          Positioned(right: 8, top: 8, child: FavoriteButton(gameType: game.id, gameName: game.name)),
        ]),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(game.name, style: t.titleLarge),
                const SizedBox(height: 2),
                MutedText(game.tagline, maxLines: 1),
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Pill('${game.minPlayers}–${game.maxPlayers} players', icon: Icons.group_outlined),
                  Pill(game.duration, icon: Icons.schedule_rounded),
                  if (activity != null) Pill(activity, color: ext.success, icon: Icons.circle),
                ]),
              ]),
            ),
            Icon(Icons.chevron_right_rounded, color: ext.muted),
          ]),
        ),
      ]),
    );
  }
}
