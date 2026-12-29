// Regenerates the Android launcher icons from the GameHub mark (lib/widgets/brand.dart).
//
//   flutter test tool/generate_launcher_icon.dart
//
// It runs under flutter_test only because that gives a headless dart:ui canvas; nothing is asserted
// beyond "the files were written". No extra packages or SDK components are needed.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter_test/flutter_test.dart';
import 'package:playverse/widgets/brand.dart';

const _sizes = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192};

void main() {
  testWidgets('write mipmap-*/ic_launcher.png', (tester) async {
    await tester.runAsync(() async {
      for (final e in _sizes.entries) {
        final px = e.value.toDouble();
        final recorder = ui.PictureRecorder();
        final canvas = ui.Canvas(recorder);
        // A small transparent margin, as legacy launcher icons have.
        final inset = px * 0.06;
        canvas.translate(inset, inset);
        const GhMarkPainter().paint(canvas, ui.Size(px - inset * 2, px - inset * 2));
        final image = await recorder.endRecording().toImage(e.value, e.value);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        final file = File('android/app/src/main/res/mipmap-${e.key}/ic_launcher.png');
        await file.writeAsBytes(bytes!.buffer.asUint8List());
        expect(file.lengthSync(), greaterThan(100));
      }
    });
  });
}
