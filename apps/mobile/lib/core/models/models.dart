/// REST models (see docs/API.md).
library;

import 'json.dart';

export 'json.dart';

class User {
  final String id;
  final String username;
  final String? email;
  final String avatar;
  final bool isGuest;
  final bool hasPassword;
  final int xp;
  final int level;
  final int totalGames;
  final int totalWins;
  final int totalLosses;
  final int xpIntoLevel;
  final int xpForNext;

  const User({
    required this.id,
    required this.username,
    this.email,
    required this.avatar,
    this.isGuest = false,
    this.hasPassword = false,
    this.xp = 0,
    this.level = 1,
    this.totalGames = 0,
    this.totalWins = 0,
    this.totalLosses = 0,
    this.xpIntoLevel = 0,
    this.xpForNext = 0,
  });

  factory User.fromJson(Json j) => User(
        id: asString(j['id']),
        username: asString(j['username']),
        email: asStringOrNull(j['email']),
        avatar: asString(j['avatar'], 'preset:fox'),
        isGuest: asBool(j['isGuest']),
        hasPassword: asBool(j['hasPassword']),
        xp: asInt(j['xp']),
        level: asInt(j['level'], 1),
        totalGames: asInt(j['totalGames']),
        totalWins: asInt(j['totalWins']),
        totalLosses: asInt(j['totalLosses']),
        xpIntoLevel: asInt(j['xpIntoLevel']),
        xpForNext: asInt(j['xpForNext']),
      );
}

class AuthResult {
  final String token;
  final User user;
  const AuthResult(this.token, this.user);
}

class GameInfo {
  final String id;
  final String name;
  final String tagline;
  final String description;
  final int minPlayers;
  final int maxPlayers;
  final String duration;
  final String accent;
  final List<String> modes;
  final List<String> howToPlay;
  final Json defaultSettings;

  /// Live numbers from the server: connected players in running matches / in the matchmaking queue.
  final int playing;
  final int searching;

  const GameInfo({
    required this.id,
    required this.name,
    required this.tagline,
    required this.description,
    required this.minPlayers,
    required this.maxPlayers,
    required this.duration,
    required this.accent,
    required this.modes,
    required this.howToPlay,
    required this.defaultSettings,
    this.playing = 0,
    this.searching = 0,
  });

  /// "3 playing now · 1 searching", or null when nobody is around (never invented).
  String? get activityLine {
    final parts = [if (playing > 0) '$playing playing now', if (searching > 0) '$searching searching'];
    return parts.isEmpty ? null : parts.join(' · ');
  }

  factory GameInfo.fromJson(Json j) => GameInfo(
        id: asString(j['id']),
        name: asString(j['name']),
        tagline: asString(j['tagline']),
        description: asString(j['description']),
        minPlayers: asInt(j['minPlayers'], 2),
        maxPlayers: asInt(j['maxPlayers'], 4),
        duration: asString(j['duration']),
        accent: asString(j['accent'], '#24372E'),
        modes: asList(j['modes']).map((e) => e.toString()).toList(),
        howToPlay: asList(j['howToPlay']).map((e) => e.toString()).toList(),
        defaultSettings: asJson(j['defaultSettings']),
        playing: asInt(asJson(j['activity'])['playing']),
        searching: asInt(asJson(j['activity'])['searching']),
      );
}

/// `GET /games`: the catalog plus the live count of connected players.
class Catalog {
  final List<GameInfo> games;
  final int online;
  const Catalog(this.games, this.online);
  factory Catalog.fromJson(Json j) => Catalog(asJsonList(j['games']).map(GameInfo.fromJson).toList(), asInt(j['online']));
}

/// One of today's three challenges (`GET /challenges`, dashboard `daily`).
class DailyChallenge {
  final String id;
  final String title;
  final String description;
  final int goal;
  final int xp;
  final String kind;
  final String? game;
  final int progress;
  final bool completed;

  const DailyChallenge({
    required this.id,
    required this.title,
    required this.description,
    required this.goal,
    required this.xp,
    required this.kind,
    this.game,
    this.progress = 0,
    this.completed = false,
  });

  double get fraction => goal <= 0 ? 0 : (progress / goal).clamp(0.0, 1.0);

  factory DailyChallenge.fromJson(Json j) => DailyChallenge(
        id: asString(j['id']),
        title: asString(j['title']),
        description: asString(j['description']),
        goal: asInt(j['goal'], 1),
        xp: asInt(j['xp']),
        kind: asString(j['kind'], 'play'),
        game: asStringOrNull(j['game']),
        progress: asInt(j['progress']),
        completed: asBool(j['completed']),
      );
}

class DailyChallenges {
  final String day;

  /// Epoch ms (UTC midnight) when the set is replaced.
  final int resetsAt;
  final List<DailyChallenge> challenges;
  const DailyChallenges({this.day = '', this.resetsAt = 0, this.challenges = const []});

  int get completedCount => challenges.where((c) => c.completed).length;

  factory DailyChallenges.fromJson(Json j) => DailyChallenges(
        day: asString(j['day']),
        resetsAt: asInt(j['resetsAt']),
        challenges: asJsonList(j['challenges']).map(DailyChallenge.fromJson).toList(),
      );
}

/// Server-side account preferences (`GET/PATCH /settings`).
class UserSettings {
  final bool chatEnabled;

  /// `everyone` | `nobody`
  final String friendRequests;

  /// `friends` | `nobody`
  final String gameInvites;
  final bool showOnline;
  final List<String> favoriteGames;

  const UserSettings({
    this.chatEnabled = true,
    this.friendRequests = 'everyone',
    this.gameInvites = 'friends',
    this.showOnline = true,
    this.favoriteGames = const [],
  });

  factory UserSettings.fromJson(Json j) => UserSettings(
        chatEnabled: asBool(j['chatEnabled'], true),
        friendRequests: asString(j['friendRequests'], 'everyone'),
        gameInvites: asString(j['gameInvites'], 'friends'),
        showOnline: asBool(j['showOnline'], true),
        favoriteGames: asList(j['favoriteGames']).map((e) => e.toString()).toList(),
      );

  UserSettings copyWith({bool? chatEnabled, String? friendRequests, String? gameInvites, bool? showOnline, List<String>? favoriteGames}) => UserSettings(
        chatEnabled: chatEnabled ?? this.chatEnabled,
        friendRequests: friendRequests ?? this.friendRequests,
        gameInvites: gameInvites ?? this.gameInvites,
        showOnline: showOnline ?? this.showOnline,
        favoriteGames: favoriteGames ?? this.favoriteGames,
      );
}

class BlockedPlayer {
  final String id;
  final String username;
  final String avatar;
  final DateTime? createdAt;
  const BlockedPlayer({required this.id, required this.username, required this.avatar, this.createdAt});
  factory BlockedPlayer.fromJson(Json j) => BlockedPlayer(
        id: asString(j['id']),
        username: asString(j['username']),
        avatar: asString(j['avatar'], 'preset:fox'),
        createdAt: asDate(j['createdAt']),
      );
}

/// A row of `GET /friends/activity`: a friend finished a match or unlocked an achievement.
class FriendActivity {
  /// `match` | `achievement`
  final String type;
  final String userId;
  final String username;
  final String avatar;
  final String? gameType;
  final String? result;
  final String? achievement;
  final DateTime? at;

  const FriendActivity({required this.type, required this.userId, required this.username, required this.avatar, this.gameType, this.result, this.achievement, this.at});

  bool get isMatch => type == 'match';

  factory FriendActivity.fromJson(Json j) => FriendActivity(
        type: asString(j['type'], 'match'),
        userId: asString(j['userId']),
        username: asString(j['username']),
        avatar: asString(j['avatar'], 'preset:fox'),
        gameType: asStringOrNull(j['gameType']),
        result: asStringOrNull(j['result']),
        achievement: asStringOrNull(j['achievement']),
        at: asDate(j['at']),
      );
}

class GameStat {
  final String gameType;
  final int gamesPlayed;
  final int wins;
  final int losses;
  const GameStat(this.gameType, this.gamesPlayed, this.wins, this.losses);
  factory GameStat.fromJson(Json j) => GameStat(asString(j['gameType']), asInt(j['gamesPlayed']), asInt(j['wins']), asInt(j['losses']));
}

class Achievement {
  final String id;
  final String name;
  final String description;
  final String icon;
  final DateTime? unlockedAt;
  const Achievement({required this.id, required this.name, required this.description, required this.icon, this.unlockedAt});
  factory Achievement.fromJson(Json j) => Achievement(
        id: asString(j['id']),
        name: asString(j['name']),
        description: asString(j['description']),
        icon: asString(j['icon']),
        unlockedAt: asDate(j['unlockedAt']),
      );
}

class MatchPlayer {
  final String name;
  final bool isAI;
  final int placement;
  final bool you;
  const MatchPlayer(this.name, this.isAI, this.placement, this.you);
  factory MatchPlayer.fromJson(Json j) => MatchPlayer(asString(j['name']), asBool(j['isAI']), asInt(j['placement']), asBool(j['you']));
}

class MatchSummary {
  final String matchId;
  final String gameType;
  final bool ranked;
  final DateTime? finishedAt;
  final String result;
  final int placement;
  final int score;
  final int points;
  final int xp;
  final List<MatchPlayer> players;

  const MatchSummary({
    required this.matchId,
    required this.gameType,
    required this.ranked,
    required this.finishedAt,
    required this.result,
    required this.placement,
    required this.score,
    required this.points,
    required this.xp,
    required this.players,
  });

  bool get won => result == 'win';

  factory MatchSummary.fromJson(Json j) => MatchSummary(
        matchId: asString(j['matchId']),
        gameType: asString(j['gameType']),
        ranked: asBool(j['ranked']),
        finishedAt: asDate(j['finishedAt']),
        result: asString(j['result']),
        placement: asInt(j['placement']),
        score: asInt(j['score']),
        points: asInt(j['points']),
        xp: asInt(j['xp']),
        players: asJsonList(j['players']).map(MatchPlayer.fromJson).toList(),
      );
}

/// Public player card (friends, search, recent players, online friends).
class PlayerCard {
  final String id;
  final String username;
  final String avatar;
  final int level;
  final bool online;
  final String? requestId;

  const PlayerCard({required this.id, required this.username, required this.avatar, this.level = 1, this.online = false, this.requestId});

  factory PlayerCard.fromJson(Json j) => PlayerCard(
        id: asString(j['id']),
        username: asString(j['username']),
        avatar: asString(j['avatar'], 'preset:fox'),
        level: asInt(j['level'], 1),
        online: asBool(j['online']),
        requestId: asStringOrNull(j['requestId']),
      );

  PlayerCard copyWith({bool? online}) =>
      PlayerCard(id: id, username: username, avatar: avatar, level: level, online: online ?? this.online, requestId: requestId);
}

class FriendsBundle {
  final List<PlayerCard> friends;
  final List<PlayerCard> incoming;
  final List<PlayerCard> outgoing;
  const FriendsBundle({this.friends = const [], this.incoming = const [], this.outgoing = const []});
  factory FriendsBundle.fromJson(Json j) => FriendsBundle(
        friends: asJsonList(j['friends']).map(PlayerCard.fromJson).toList(),
        incoming: asJsonList(j['incoming']).map(PlayerCard.fromJson).toList(),
        outgoing: asJsonList(j['outgoing']).map(PlayerCard.fromJson).toList(),
      );
}

class GameInvite {
  final String id;
  final String roomCode;
  final String gameType;
  final String fromId;
  final String fromName;
  final String fromAvatar;

  const GameInvite({required this.id, required this.roomCode, required this.gameType, required this.fromId, required this.fromName, required this.fromAvatar});

  /// `GET /invites` row.
  factory GameInvite.fromJson(Json j) => GameInvite(
        id: asString(j['id']),
        roomCode: asString(j['roomCode']),
        gameType: asString(j['gameType']),
        fromId: asString(j['fromId']),
        fromName: asString(j['fromName']),
        fromAvatar: asString(j['fromAvatar'], 'preset:fox'),
      );

  /// `invite_received` socket payload.
  factory GameInvite.fromSocket(Json j) {
    final from = asJson(j['from']);
    return GameInvite(
      id: asString(j['id']),
      roomCode: asString(j['roomCode']),
      gameType: asString(j['gameType']),
      fromId: asString(from['id']),
      fromName: asString(from['username']),
      fromAvatar: asString(from['avatar'], 'preset:fox'),
    );
  }
}

class LeaderboardEntry {
  final int rank;
  final String id;
  final String username;
  final String avatar;
  final int level;
  final int points;
  final int wins;
  final int games;
  final int winRate;

  const LeaderboardEntry({
    required this.rank,
    required this.id,
    required this.username,
    required this.avatar,
    required this.level,
    required this.points,
    required this.wins,
    required this.games,
    required this.winRate,
  });

  factory LeaderboardEntry.fromJson(Json j) => LeaderboardEntry(
        rank: asInt(j['rank']),
        id: asString(j['id']),
        username: asString(j['username']),
        avatar: asString(j['avatar'], 'preset:fox'),
        level: asInt(j['level'], 1),
        points: asInt(j['points']),
        wins: asInt(j['wins']),
        games: asInt(j['games']),
        winRate: asInt(j['winRate']),
      );
}

class ActiveRoom {
  final String code;
  final String gameType;
  final String status;
  const ActiveRoom(this.code, this.gameType, this.status);
}

class Dashboard {
  final User user;
  final List<GameStat> stats;
  final String? favoriteGame;
  final List<Achievement> recentAchievements;
  final List<MatchSummary> recentMatches;
  final List<PlayerCard> onlineFriends;
  final int friendCount;
  final ActiveRoom? activeRoom;
  final List<String> recommended;
  final List<LeaderboardEntry> leaderboard;
  final int onlinePlayers;
  final int rating;
  final int winStreak;
  final DailyChallenges daily;

  const Dashboard({
    required this.user,
    required this.stats,
    required this.favoriteGame,
    required this.recentAchievements,
    required this.recentMatches,
    required this.onlineFriends,
    required this.friendCount,
    required this.activeRoom,
    required this.recommended,
    required this.leaderboard,
    required this.onlinePlayers,
    this.rating = 1000,
    this.winStreak = 0,
    this.daily = const DailyChallenges(),
  });

  factory Dashboard.fromJson(Json j) {
    final ar = j['activeRoom'];
    return Dashboard(
      user: User.fromJson(asJson(j['user'])),
      stats: asJsonList(j['stats']).map(GameStat.fromJson).toList(),
      favoriteGame: asStringOrNull(j['favoriteGame']),
      recentAchievements: asJsonList(j['recentAchievements']).map(Achievement.fromJson).toList(),
      recentMatches: asJsonList(j['recentMatches']).map(MatchSummary.fromJson).toList(),
      onlineFriends: asJsonList(j['onlineFriends']).map((e) => PlayerCard.fromJson({...e, 'online': true})).toList(),
      friendCount: asInt(j['friendCount']),
      activeRoom: ar is Map ? ActiveRoom(asString(ar['code']), asString(ar['gameType']), asString(ar['status'])) : null,
      recommended: asList(j['recommended']).map((e) => e.toString()).toList(),
      leaderboard: asJsonList(j['leaderboard']).map(LeaderboardEntry.fromJson).toList(),
      onlinePlayers: asInt(j['onlinePlayers']),
      rating: asInt(j['rating'], 1000),
      winStreak: asInt(j['winStreak']),
      daily: DailyChallenges.fromJson(asJson(j['daily'])),
    );
  }
}

class Profile {
  final User user;
  final List<GameStat> stats;
  final List<Achievement> achievements;
  final List<Achievement> allAchievements;
  final String? favoriteGame;
  final List<MatchSummary> matches;
  final int rating;
  final int winStreak;
  final int bestStreak;

  const Profile({
    required this.user,
    required this.stats,
    required this.achievements,
    required this.allAchievements,
    required this.favoriteGame,
    required this.matches,
    this.rating = 1000,
    this.winStreak = 0,
    this.bestStreak = 0,
  });

  factory Profile.fromJson(Json j) => Profile(
        user: User.fromJson(asJson(j['user'])),
        stats: asJsonList(j['stats']).map(GameStat.fromJson).toList(),
        achievements: asJsonList(j['achievements']).map(Achievement.fromJson).toList(),
        allAchievements: asJsonList(j['allAchievements']).map(Achievement.fromJson).toList(),
        favoriteGame: asStringOrNull(j['favoriteGame']),
        matches: asJsonList(j['matches']).map(MatchSummary.fromJson).toList(),
        rating: asInt(j['rating'], 1000),
        winStreak: asInt(j['winStreak']),
        bestStreak: asInt(j['bestStreak']),
      );
}
