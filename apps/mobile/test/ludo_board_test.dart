import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/core/ludo_board.dart';
import 'package:playverse/core/protocol.dart';

/// These expectations are taken from packages/game-engine/src/ludo.ts (the source of truth).
void main() {
  group('Ludo coordinate tables', () {
    test('track has 52 unique cells inside the 15x15 grid', () {
      expect(ludoTrackCoords, hasLength(52));
      expect(ludoTrackCoords.toSet(), hasLength(52));
      for (final p in ludoTrackCoords) {
        expect(p.x, inInclusiveRange(0, 14));
        expect(p.y, inInclusiveRange(0, 14));
      }
    });

    test('consecutive track cells are adjacent (including the wrap-around)', () {
      for (var i = 0; i < 52; i++) {
        final a = ludoTrackCoords[i];
        final b = ludoTrackCoords[(i + 1) % 52];
        final dx = (a.x - b.x).abs();
        final dy = (a.y - b.y).abs();
        // straight step, or a diagonal step around one of the four inner corners
        expect(dx <= 1 && dy <= 1 && dx + dy >= 1, isTrue, reason: 'cells $i → ${(i + 1) % 52}: $a → $b');
      }
    });

    test('known cells match the engine', () {
      expect(ludoTrackCoords[0], const GridPoint(1, 6)); // red start
      expect(ludoTrackCoords[4], const GridPoint(5, 6));
      expect(ludoTrackCoords[5], const GridPoint(6, 5));
      expect(ludoTrackCoords[11], const GridPoint(7, 0));
      expect(ludoTrackCoords[13], const GridPoint(8, 1)); // green start
      expect(ludoTrackCoords[26], const GridPoint(13, 8)); // yellow start
      expect(ludoTrackCoords[39], const GridPoint(6, 13)); // blue start
      expect(ludoTrackCoords[50], const GridPoint(0, 7));
      expect(ludoTrackCoords[51], const GridPoint(0, 6));
    });

    test('start cells sit next to their own yard (red TL, green TR, yellow BR, blue BL)', () {
      expect(ludoTrackCoords[ludoAbsCell(0, 0)!].x, lessThan(6));
      expect(ludoTrackCoords[ludoAbsCell(1, 0)!].y, lessThan(6));
      expect(ludoTrackCoords[ludoAbsCell(2, 0)!].x, greaterThan(8));
      expect(ludoTrackCoords[ludoAbsCell(3, 0)!].y, greaterThan(8));
      expect(ludoYardCoords[0].every((p) => p.x < 6 && p.y < 6), isTrue);
      expect(ludoYardCoords[1].every((p) => p.x > 8 && p.y < 6), isTrue);
      expect(ludoYardCoords[2].every((p) => p.x > 8 && p.y > 8), isTrue);
      expect(ludoYardCoords[3].every((p) => p.x < 6 && p.y > 8), isTrue);
    });

    test('safe cells are the four starts plus the four stars', () {
      expect(ludoSafeCells, [0, 8, 13, 21, 26, 34, 39, 47]);
      expect(ludoStartCells.every(ludoSafeCells.contains), isTrue);
    });
  });

  group('ludoAbsCell', () {
    test('maps colour-relative positions onto the shared track', () {
      expect(ludoAbsCell(0, 0), 0);
      expect(ludoAbsCell(1, 0), 13);
      expect(ludoAbsCell(2, 0), 26);
      expect(ludoAbsCell(3, 0), 39);
      expect(ludoAbsCell(3, 20), 7); // wraps past 51
      expect(ludoAbsCell(0, 50), 50);
      expect(ludoAbsCell(1, 50), 11);
    });

    test('is null off the shared track', () {
      expect(ludoAbsCell(0, -1), isNull);
      expect(ludoAbsCell(0, 51), isNull);
      expect(ludoAbsCell(2, 56), isNull);
    });
  });

  group('ludoTokenCoord', () {
    test('yard tokens use their own slot', () {
      expect(ludoTokenCoord(0, 0, -1), const GridPoint(1.5, 1.5));
      expect(ludoTokenCoord(1, 1, -1), const GridPoint(12.5, 1.5));
      expect(ludoTokenCoord(2, 3, -1), const GridPoint(12.5, 12.5));
      expect(ludoTokenCoord(3, 2, -1), const GridPoint(1.5, 12.5));
    });

    test('track positions are relative to the colour start', () {
      expect(ludoTokenCoord(0, 0, 0), const GridPoint(1, 6));
      expect(ludoTokenCoord(1, 0, 0), const GridPoint(8, 1));
      expect(ludoTokenCoord(2, 0, 0), const GridPoint(13, 8));
      expect(ludoTokenCoord(3, 0, 0), const GridPoint(6, 13));
      // the same absolute cell reached by two colours
      expect(ludoTokenCoord(0, 0, 13), ludoTokenCoord(1, 2, 0));
      // the last shared cell is right in front of the colour's own home column
      expect(ludoTokenCoord(0, 0, 50), const GridPoint(0, 7));
      expect(ludoTokenCoord(1, 0, 50), const GridPoint(7, 0));
      expect(ludoTokenCoord(2, 0, 50), const GridPoint(14, 7));
      expect(ludoTokenCoord(3, 0, 50), const GridPoint(7, 14));
    });

    test('home column 51..55 runs towards the centre and 56 is home', () {
      expect(ludoTokenCoord(0, 0, 51), const GridPoint(1, 7));
      expect(ludoTokenCoord(0, 0, 55), const GridPoint(5, 7));
      expect(ludoTokenCoord(0, 0, 56), const GridPoint(6, 7));
      expect(ludoTokenCoord(1, 0, 51), const GridPoint(7, 1));
      expect(ludoTokenCoord(1, 0, 56), const GridPoint(7, 6));
      expect(ludoTokenCoord(2, 0, 51), const GridPoint(13, 7));
      expect(ludoTokenCoord(2, 0, 56), const GridPoint(8, 7));
      expect(ludoTokenCoord(3, 0, 51), const GridPoint(7, 13));
      expect(ludoTokenCoord(3, 0, 56), const GridPoint(7, 8));
    });

    test('every legal position of every token resolves to a cell on the board', () {
      for (var color = 0; color < 4; color++) {
        for (var token = 0; token < 4; token++) {
          for (var p = -1; p <= ludoHomePos; p++) {
            final c = ludoTokenCoord(color, token, p);
            expect(c.x, inInclusiveRange(0, 14));
            expect(c.y, inInclusiveRange(0, 14));
          }
        }
      }
    });
  });

  test('level curve mirrors the shared package', () {
    expect(levelForXp(0), 1);
    expect(levelForXp(99), 1);
    expect(levelForXp(100), 2);
    expect(levelForXp(399), 2);
    expect(levelForXp(400), 3);
    expect(xpForLevel(1), 0);
    expect(xpForLevel(3), 400);
    expect(avatarId('preset:owl'), 'owl');
    expect(avatarIds, hasLength(12));
    expect(avatarLabels.keys.toSet(), avatarIds.toSet(), reason: 'every preset has an emblem name');
    expect(avatarLabels['fox'], 'Pawn');
    expect(quickChat, hasLength(8));
    expect(reactions, ['clap', 'laugh', 'wow', 'think', 'sad', 'heart']);
    expect(reportReasons.keys, ['abusive-chat', 'cheating', 'harassment', 'inappropriate-name', 'other']);
    expect(Brand.wordmark, 'GAMEHUB');
  });
}
