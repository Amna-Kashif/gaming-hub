/// Ludo board geometry — presentation only, mirrored from
/// `packages/game-engine/src/ludo.ts` (LUDO_TRACK_COORDS, LUDO_HOME_COORDS, LUDO_YARD_COORDS).
/// No rules live here: which tokens may move comes from the server view (`legal`).
library;

const int ludoTrackLength = 52;
const int ludoHomePos = 56;
const int ludoLastTrack = 50;
const List<int> ludoSafeCells = [0, 8, 13, 21, 26, 34, 39, 47];
const List<int> ludoStartCells = [0, 13, 26, 39];

/// A point on the 15×15 grid: [x] = column, [y] = row (may be fractional for yard slots).
class GridPoint {
  final double x;
  final double y;
  const GridPoint(this.x, this.y);

  @override
  bool operator ==(Object other) => other is GridPoint && other.x == x && other.y == y;
  @override
  int get hashCode => Object.hash(x, y);
  @override
  String toString() => '[$x, $y]';
}

/// 52 track cells; index 0 is red's start cell.
final List<GridPoint> ludoTrackCoords = _buildTrack();

List<GridPoint> _buildTrack() {
  final c = <GridPoint>[];
  void add(int x, int y) => c.add(GridPoint(x.toDouble(), y.toDouble()));
  for (var x = 1; x <= 5; x++) {
    add(x, 6);
  }
  for (var y = 5; y >= 0; y--) {
    add(6, y);
  }
  add(7, 0);
  for (var y = 0; y <= 5; y++) {
    add(8, y);
  }
  for (var x = 9; x <= 14; x++) {
    add(x, 6);
  }
  add(14, 7);
  for (var x = 14; x >= 9; x--) {
    add(x, 8);
  }
  for (var y = 9; y <= 14; y++) {
    add(8, y);
  }
  add(7, 14);
  for (var y = 14; y >= 9; y--) {
    add(6, y);
  }
  for (var x = 5; x >= 0; x--) {
    add(x, 8);
  }
  add(0, 7);
  add(0, 6);
  return c;
}

/// Home-column cells per colour (positions 51..55), then the centre (56).
const List<List<GridPoint>> ludoHomeCoords = [
  [GridPoint(1, 7), GridPoint(2, 7), GridPoint(3, 7), GridPoint(4, 7), GridPoint(5, 7), GridPoint(6, 7)],
  [GridPoint(7, 1), GridPoint(7, 2), GridPoint(7, 3), GridPoint(7, 4), GridPoint(7, 5), GridPoint(7, 6)],
  [GridPoint(13, 7), GridPoint(12, 7), GridPoint(11, 7), GridPoint(10, 7), GridPoint(9, 7), GridPoint(8, 7)],
  [GridPoint(7, 13), GridPoint(7, 12), GridPoint(7, 11), GridPoint(7, 10), GridPoint(7, 9), GridPoint(7, 8)],
];

/// Yard slots per colour (red TL, green TR, yellow BR, blue BL).
const List<List<GridPoint>> ludoYardCoords = [
  [GridPoint(1.5, 1.5), GridPoint(3.5, 1.5), GridPoint(1.5, 3.5), GridPoint(3.5, 3.5)],
  [GridPoint(10.5, 1.5), GridPoint(12.5, 1.5), GridPoint(10.5, 3.5), GridPoint(12.5, 3.5)],
  [GridPoint(10.5, 10.5), GridPoint(12.5, 10.5), GridPoint(10.5, 12.5), GridPoint(12.5, 12.5)],
  [GridPoint(1.5, 10.5), GridPoint(3.5, 10.5), GridPoint(1.5, 12.5), GridPoint(3.5, 12.5)],
];

/// Absolute track cell for a colour-relative position, or null when off the shared track.
int? ludoAbsCell(int color, int p) => (p < 0 || p > ludoLastTrack) ? null : (color * 13 + p) % ludoTrackLength;

/// Grid coordinate of token [token] of [color] at relative position [p] (-1 yard … 56 home).
GridPoint ludoTokenCoord(int color, int token, int p) {
  if (p == -1) return ludoYardCoords[color][token];
  if (p <= ludoLastTrack) return ludoTrackCoords[ludoAbsCell(color, p)!];
  return ludoHomeCoords[color][p - 51];
}
