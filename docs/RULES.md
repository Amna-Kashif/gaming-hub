# GameHub — game rules

These are the rules the authoritative engine (`packages/game-engine`) implements. Every option listed under
"Room settings" is validated by the game module and can be changed by the host in the lobby.

## Ludo (2–4 players)

* **Board.** 52-cell shared track, four colours (red, green, yellow, blue). Each colour has a yard (4 tokens), a start
  cell, a 5-cell home column and a home triangle. With 2 players the colours are opposite (red/yellow); with 3: red, green, yellow.
* **Turn.** Roll one die, then move one token by exactly that number. The first player is random.
* **Leaving the yard.** A token leaves the yard onto its start cell on a **6** (setting: *one or six*).
* **Exact finish.** A token needs the exact number to reach home (57 steps from the start cell). Overshooting is not allowed.
* **No move.** If no token can move the turn passes (after a 6 the player still rolls again).
* **Captures.** Landing on a cell occupied by opponents sends every opposing token there back to its yard —
  unless the cell is **safe**. Safe cells: the four start cells and the four star cells (8 cells after each start).
  Tokens of different colours may share a safe cell. Home columns are private to their colour.
* **Extra roll.** A 6, a capture, or bringing a token home grants another roll (the capture bonus is a setting).
* **Three sixes.** The third consecutive 6 is not played and the turn is forfeited (setting).
* **Blocks (optional, off by default).** Two tokens of one colour on an open cell form a block: opponents cannot land
  on it (they may pass over it).
* **Winning.** The first player with all four tokens home wins and the match ends. Remaining places are ordered by
  total progress of their tokens.
* **Turn clock.** 30 s by default. On expiry the server rolls / makes a random legal move for the player.

Room settings: `releaseOn` (`six` | `one-or-six`), `captureGrantsExtraTurn`, `sixGrantsExtraTurn`, `homeGrantsExtraTurn`,
`threeSixesForfeit`, `blocks`, `turnSeconds` (10–120).

AI: *Easy* picks a random legal token. *Medium* prefers captures, leaving the yard, safe cells and reaching home.
*Hard* scores every legal move: capture value, progress, safety, entering the home column, minus the chance of being
captured on the destination next round (opponent tokens 1–6 cells behind), plus the value of escaping a threatened cell.

## Color Clash (2–4 players)

An original GameHub shedding game. 108 cards: four colours (coral, azure, lime, amber), each with one 0, two each of
1–9, two Skip, two Reverse, two Draw Two; plus four Wild and four Wild Draw Four.

* **Deal.** 7 cards each (setting 5–10). The first discard is always a number card. The first player is random.
* **Play.** On your turn play one card matching the top card's **colour** or **symbol** (number or action), or any wild.
* **Draw.** Instead of playing (by choice or necessity) draw one card. If it is playable you may play it immediately or
  pass; otherwise the turn ends. You may not play a different card after drawing. (*Draw until playable* is a setting.)
* **Skip.** The next player loses their turn.
* **Reverse.** Direction flips. With two players it acts as a Skip.
* **Draw Two / Wild Draw Four.** The next player draws 2 / 4 and loses their turn. Wild Draw Four may be played at any
  time (no challenge rule). The player of a wild chooses the next colour.
* **Stacking (optional, off by default).** A Draw Two may be answered with a Draw Two, a Wild Draw Four with a Wild
  Draw Four; the total passes to the next player, who must stack again or draw the lot. Draw Two cannot answer Wild Draw
  Four or vice versa.
* **Last card.** When you play down to one card you must call "Last card!" (the `declare` flag on the play, or a late
  `declare` action). If you have not called it, any opponent may `catch` you **before the next player acts** — you then
  draw 2. Can be disabled.
* **Empty deck.** The discard pile (minus its top card) is reshuffled into a new deck. If no cards remain a draw yields nothing.
* **Winning.** The first player to empty their hand wins. A winning Draw Two / Wild Draw Four still makes the next player draw.
  Score: the winner collects the value of all cards left in opponents' hands (numbers = face value, colour actions 20,
  wilds 50); everyone else scores minus their own hand.
* **Turn clock.** 30 s by default. On expiry the server draws for the player (and passes).

Room settings: `handSize`, `stacking`, `drawUntilPlayable`, `lastCardCall`, `turnSeconds`.

AI (never sees other hands or the deck — only card counts and public history): *Easy* plays a random legal card and a
random wild colour, and sometimes forgets to call its last card. *Medium* sheds high cards, keeps wilds back, attacks a
player with two or fewer cards and picks its most-held colour. *Hard* additionally plans a follow-up card, times attack
cards for when someone is close to going out, steers colours toward ones the next player has publicly failed to follow,
always calls its last card and catches opponents who forget.

## Word Battle (2–4 players)

Everyone answers the same challenge at the same time. 6 rounds by default (3–12), 25 s per round (10–60).

Challenge types (rotated so a match uses all four):

1. **Guess the Word** — clues appear one at a time (at 0 %, 30 % and 60 % of the clock).
2. **Word Scramble** — the letters shuffled.
3. **Missing Letters** — about 45 % of the letters blanked.
4. **Word Clue** — a dictionary-style definition.

* **Answers** are case-insensitive, ignore spaces/punctuation, and accept the curated alternatives for a word
  (e.g. *soccer / football*). Up to 8 attempts per round; wrong attempts cost nothing.
* **Scoring.** Base 100 / 150 / 200 for easy / medium / hard words, scaled from 100 % (instant) down to 50 % (last
  moment). Each hint used costs 30 (minimum 10 for a correct answer). A streak of consecutive correct rounds adds
  +10 per round beyond the first (max +50).
* **Hints.** Up to 2 per round; each reveals one letter to that player only.
* **Round end.** When everybody has answered or the clock runs out. The answer is revealed for 5 s, then the next round starts.
* **Words.** Drawn without repetition from the `word_bank` table (seeded with a curated list); `mixed` difficulty ramps
  from easy to hard through the match.
* **Winning.** Highest total; ties break on correct answers, then total answer time.

AI submits a real answer through the same validation as humans. Accuracy and timing are parameters, not fake scores:
base accuracy 45 % / 70 % / 92 % (minus 8 % / 16 % for medium / hard words), answering after 50–90 % / 30–70 % / 12–40 %
of the clock. In Guess the Word an easy AI needs all three clues, medium two, hard one. A miss is a genuinely wrong word.
