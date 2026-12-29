import 'package:flutter/foundation.dart';

import '../core/api_client.dart';
import '../core/models/models.dart';

/// The game catalog from `GET /games` (names, how-to-play, default settings) plus the live
/// activity numbers the same response carries. Nothing here is estimated on the client.
class CatalogState extends ChangeNotifier {
  CatalogState(this.api);

  final ApiClient api;
  List<GameInfo> games = const [];

  /// Connected players, as reported by the server with the last catalog response.
  int online = 0;
  bool loading = false;
  String? error;

  bool get loaded => games.isNotEmpty;

  GameInfo? byId(String? id) {
    for (final g in games) {
      if (g.id == id) return g;
    }
    return null;
  }

  Future<void> load({bool force = false}) async {
    if (loading || (loaded && !force)) return;
    loading = true;
    error = null;
    notifyListeners();
    try {
      final c = await api.catalog();
      games = c.games;
      online = c.online;
    } on ApiException catch (e) {
      error = e.message;
    }
    loading = false;
    notifyListeners();
  }
}
