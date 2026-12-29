export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  requirements: { kind: 'games' | 'wins' | 'game_wins' | 'all_games' | 'level' | 'hard_ai_win' | 'ranked_win' | 'streak'; count?: number; game?: string };
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-game', name: 'First Steps', description: 'Finish your first match.', icon: 'footprints', requirements: { kind: 'games', count: 1 } },
  { id: 'first-win', name: 'First Victory', description: 'Win a match.', icon: 'trophy', requirements: { kind: 'wins', count: 1 } },
  { id: 'ten-games', name: '10 Games Played', description: 'Finish 10 matches.', icon: 'calendar-check', requirements: { kind: 'games', count: 10 } },
  { id: 'streak-3', name: 'Winning Streak', description: 'Win 3 matches in a row.', icon: 'flame', requirements: { kind: 'streak', count: 3 } },
  { id: 'ten-wins', name: 'On a Roll', description: 'Win 10 matches.', icon: 'medal', requirements: { kind: 'wins', count: 10 } },
  { id: 'fifty-games', name: 'Regular', description: 'Finish 50 matches.', icon: 'coffee', requirements: { kind: 'games', count: 50 } },
  { id: 'ludo-3', name: 'Ludo Champion', description: 'Win 3 Ludo matches.', icon: 'dice-5', requirements: { kind: 'game_wins', game: 'ludo', count: 3 } },
  { id: 'word-3', name: 'Word Master', description: 'Win 3 Word Battle matches.', icon: 'spell-check', requirements: { kind: 'game_wins', game: 'word-battle', count: 3 } },
  { id: 'clash-3', name: 'Card Strategist', description: 'Win 3 Color Clash matches.', icon: 'layers', requirements: { kind: 'game_wins', game: 'color-clash', count: 3 } },
  { id: 'all-rounder', name: 'All-Rounder', description: 'Win at least once in every game.', icon: 'sparkles', requirements: { kind: 'all_games' } },
  { id: 'beat-hard', name: 'Machine Breaker', description: 'Beat a Hard AI opponent.', icon: 'bot', requirements: { kind: 'hard_ai_win' } },
  { id: 'ranked-win', name: 'Contender', description: 'Win a public matchmaking game.', icon: 'swords', requirements: { kind: 'ranked_win' } },
  { id: 'level-5', name: 'Rising Star', description: 'Reach level 5.', icon: 'star', requirements: { kind: 'level', count: 5 } },
];
