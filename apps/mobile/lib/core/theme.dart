import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'protocol.dart';

/// GameHub brand palette: a warm board-game-café feel. Shared with the web app.
class Gh {
  const Gh._();

  // Brand
  static const forest = Color(0xFF24372E);
  static const ivory = Color(0xFFF4F0E8);
  static const accent = Color(0xFF3F6C8C);

  /// Accent dark enough to carry white text.
  static const accentDeep = Color(0xFF2F5673);
  static const mustard = Color(0xFFD2A84C);
  static const ludoAccent = Color(0xFFB8443E);
  static const beige = Color(0xFFD9D0BD);
  static const charcoal = Color(0xFF242824);
  static const lake = Color(0xFF3B6E8F);
  static const moss = Color(0xFF5E8C4A);
  static const ochre = Color(0xFFD9A441);
  static const sage = Color(0xFFA9C7B0);

  // Game pieces (identical in both themes so a colour always means the same seat)
  static const ludoRed = Color(0xFFB8543A);
  static const ludoGreen = Color(0xFF3F7A56);
  static const ludoYellow = Color(0xFFD9A441);
  static const ludoBlue = Color(0xFF3F6C8C);
  static const ludo = [ludoRed, ludoGreen, ludoYellow, ludoBlue];

  static const ccCoral = Color(0xFFC2573F);
  static const ccAzure = Color(0xFF3B6E8F);
  static const ccLime = Color(0xFF5E8C4A);
  static const ccAmber = Color(0xFFD9A036);
  static const ccWild = Color(0xFF242824);

  static Color cc(String color) => switch (color) {
        'coral' => ccCoral,
        'azure' => ccAzure,
        'lime' => ccLime,
        'amber' => ccAmber,
        _ => ccWild,
      };

  /// Brand accent of a game (cover art, tagline).
  static Color gameAccent(String? type) => switch (type) {
        GameTypes.ludo => ludoAccent,
        GameTypes.wordBattle => forest,
        GameTypes.colorClash => lake,
        _ => forest,
      };

  static IconData gameIcon(String? type) => switch (type) {
        GameTypes.ludo => Icons.casino_outlined,
        GameTypes.wordBattle => Icons.abc_rounded,
        GameTypes.colorClash => Icons.style_outlined,
        _ => Icons.extension_outlined,
      };

  static const radiusControl = 12.0;
  static const radiusCard = 16.0;
  static const radiusSheet = 24.0;

  /// Soft, low, warm shadow. Never a coloured glow.
  static List<BoxShadow> shadow(BuildContext context) => Theme.of(context).brightness == Brightness.dark
      ? const [BoxShadow(color: Color(0x40000000), blurRadius: 14, offset: Offset(0, 5))]
      : const [BoxShadow(color: Color(0x14000000), blurRadius: 16, offset: Offset(0, 6))];
}

/// Surface and semantic tokens that Material's ColorScheme has no slot for.
@immutable
class GhColors extends ThemeExtension<GhColors> {
  final Color raised;
  final Color border;
  final Color muted;
  final Color success;
  final Color danger;
  final Color highlight;

  /// Dusty-blue accent for text / icons on a surface.
  final Color accent;

  /// Accent as a fill that carries [onAccent] text.
  final Color accentFill;
  final Color onAccent;
  const GhColors({
    required this.raised,
    required this.border,
    required this.muted,
    required this.success,
    required this.danger,
    required this.highlight,
    required this.accent,
    required this.accentFill,
    required this.onAccent,
  });

  static const light = GhColors(
    raised: Color(0xFFECE6D9),
    border: Color(0xFFD9D0BD),
    muted: Color(0xFF6B6F64),
    success: Color(0xFF3F7A56),
    danger: Color(0xFFB5533C),
    highlight: Color(0xFFA07A14),
    accent: Color(0xFF2F5673),
    accentFill: Color(0xFF2F5673),
    onAccent: Colors.white,
  );
  static const dark = GhColors(
    raised: Color(0xFF26332B),
    border: Color(0xFF34453A),
    muted: Color(0xFFA4AD9F),
    success: Color(0xFF7DB08C),
    danger: Color(0xFFD9826A),
    highlight: Color(0xFFD9A860),
    accent: Color(0xFF8FB6D1),
    accentFill: Color(0xFF8FB6D1),
    onAccent: Color(0xFF17201A),
  );

  static GhColors of(BuildContext context) => Theme.of(context).extension<GhColors>() ?? light;

  @override
  GhColors copyWith({Color? raised, Color? border, Color? muted, Color? success, Color? danger, Color? highlight, Color? accent, Color? accentFill, Color? onAccent}) => GhColors(
        raised: raised ?? this.raised,
        border: border ?? this.border,
        muted: muted ?? this.muted,
        success: success ?? this.success,
        danger: danger ?? this.danger,
        highlight: highlight ?? this.highlight,
        accent: accent ?? this.accent,
        accentFill: accentFill ?? this.accentFill,
        onAccent: onAccent ?? this.onAccent,
      );

  @override
  GhColors lerp(ThemeExtension<GhColors>? other, double t) {
    if (other is! GhColors) return this;
    return GhColors(
      raised: Color.lerp(raised, other.raised, t)!,
      border: Color.lerp(border, other.border, t)!,
      muted: Color.lerp(muted, other.muted, t)!,
      success: Color.lerp(success, other.success, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      highlight: Color.lerp(highlight, other.highlight, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      accentFill: Color.lerp(accentFill, other.accentFill, t)!,
      onAccent: Color.lerp(onAccent, other.onAccent, t)!,
    );
  }
}

/// Heading style (Fraunces). Falls back to the theme's own heading in tests.
TextStyle ghHeading(BuildContext context, {double size = 22, FontWeight weight = FontWeight.w600, Color? color}) =>
    (Theme.of(context).textTheme.headlineSmall ?? const TextStyle()).copyWith(fontSize: size, fontWeight: weight, color: color);

/// Builds the GameHub theme. [useGoogleFonts] is switched off in widget tests,
/// where fetching fonts over the network is not possible.
ThemeData buildGhTheme(Brightness brightness, {bool useGoogleFonts = true, bool reduceMotion = false}) {
  final dark = brightness == Brightness.dark;
  final bg = dark ? const Color(0xFF141C17) : Gh.ivory;
  final surface = dark ? const Color(0xFF1C2620) : const Color(0xFFFBF8F2);
  final text = dark ? const Color(0xFFF1ECE1) : Gh.charcoal;
  final primary = dark ? Gh.sage : Gh.forest;
  final onPrimary = dark ? const Color(0xFF17201A) : Gh.ivory;
  final ext = dark ? GhColors.dark : GhColors.light;

  final scheme = ColorScheme(
    brightness: brightness,
    primary: primary,
    onPrimary: onPrimary,
    primaryContainer: dark ? const Color(0xFF2B3D32) : const Color(0xFFDDE6DC),
    onPrimaryContainer: dark ? const Color(0xFFDCEBDF) : Gh.forest,
    secondary: ext.accentFill,
    onSecondary: ext.onAccent,
    secondaryContainer: dark ? const Color(0xFF3D2C22) : const Color(0xFFF1DFD2),
    onSecondaryContainer: dark ? const Color(0xFFF3D9C8) : const Color(0xFF5C3018),
    tertiary: dark ? const Color(0xFFD9A860) : Gh.mustard,
    onTertiary: const Color(0xFF2B1C0C),
    tertiaryContainer: dark ? const Color(0xFF3B3020) : const Color(0xFFF2E3CF),
    onTertiaryContainer: dark ? const Color(0xFFF2DDBB) : const Color(0xFF55381A),
    error: ext.danger,
    onError: dark ? const Color(0xFF2A120B) : Colors.white,
    surface: surface,
    onSurface: text,
    onSurfaceVariant: ext.muted,
    surfaceContainerLowest: bg,
    surfaceContainerLow: surface,
    surfaceContainer: surface,
    surfaceContainerHigh: ext.raised,
    surfaceContainerHighest: ext.raised,
    outline: ext.border,
    outlineVariant: ext.border,
    shadow: Colors.black,
    scrim: Colors.black,
    inverseSurface: dark ? const Color(0xFFF1ECE1) : Gh.forest,
    onInverseSurface: dark ? const Color(0xFF17201A) : Gh.ivory,
    inversePrimary: dark ? Gh.forest : Gh.sage,
    surfaceTint: Colors.transparent,
  );

  final base = ThemeData(brightness: brightness, useMaterial3: true, colorScheme: scheme);
  var textTheme = base.textTheme;
  TextStyle? heading(TextStyle? s, FontWeight w) => useGoogleFonts
      ? GoogleFonts.fraunces(textStyle: s, fontWeight: w, letterSpacing: -0.3, height: 1.15)
      : s?.copyWith(fontWeight: w, letterSpacing: -0.3, height: 1.15);
  if (useGoogleFonts) textTheme = GoogleFonts.dmSansTextTheme(textTheme);
  textTheme = textTheme.copyWith(
    displayLarge: heading(textTheme.displayLarge, FontWeight.w600),
    displayMedium: heading(textTheme.displayMedium, FontWeight.w600),
    displaySmall: heading(textTheme.displaySmall, FontWeight.w600),
    headlineLarge: heading(textTheme.headlineLarge, FontWeight.w600),
    headlineMedium: heading(textTheme.headlineMedium, FontWeight.w600),
    headlineSmall: heading(textTheme.headlineSmall, FontWeight.w600),
    titleLarge: heading(textTheme.titleLarge, FontWeight.w600),
  );
  textTheme = textTheme
      .copyWith(
        headlineMedium: textTheme.headlineMedium?.copyWith(fontSize: 28),
        headlineSmall: textTheme.headlineSmall?.copyWith(fontSize: 24),
        titleLarge: textTheme.titleLarge?.copyWith(fontSize: 19),
        titleMedium: textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700, letterSpacing: 0),
        titleSmall: textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700, letterSpacing: 0),
        labelLarge: textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w600, letterSpacing: 0),
        bodyMedium: textTheme.bodyMedium?.copyWith(height: 1.4),
        bodyLarge: textTheme.bodyLarge?.copyWith(height: 1.45),
      )
      .apply(bodyColor: text, displayColor: text);

  final control = RoundedRectangleBorder(borderRadius: BorderRadius.circular(Gh.radiusControl));
  final cardShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(Gh.radiusCard), side: BorderSide(color: ext.border));
  final inputBorder = OutlineInputBorder(borderRadius: BorderRadius.circular(Gh.radiusControl), borderSide: BorderSide(color: ext.border));
  final buttonText = textTheme.labelLarge?.copyWith(fontSize: 15);

  return base.copyWith(
    scaffoldBackgroundColor: bg,
    textTheme: textTheme,
    extensions: [ext],
    splashFactory: reduceMotion ? NoSplash.splashFactory : InkSparkle.splashFactory,
    pageTransitionsTheme: reduceMotion
        ? const PageTransitionsTheme(builders: {
            TargetPlatform.android: _NoTransitions(),
            TargetPlatform.windows: _NoTransitions(),
            TargetPlatform.linux: _NoTransitions(),
            TargetPlatform.macOS: _NoTransitions(),
          })
        : null,
    appBarTheme: AppBarTheme(
      backgroundColor: bg,
      foregroundColor: text,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: textTheme.titleLarge,
    ),
    cardTheme: CardThemeData(color: surface, elevation: 0, margin: EdgeInsets.zero, shape: cardShape),
    dividerTheme: DividerThemeData(color: ext.border, thickness: 1, space: 1),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: const Size(64, 48), shape: control, textStyle: buttonText, padding: const EdgeInsets.symmetric(horizontal: 20)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(64, 48),
        shape: control,
        side: BorderSide(color: ext.border),
        foregroundColor: text,
        textStyle: buttonText,
        padding: const EdgeInsets.symmetric(horizontal: 18),
      ),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: const Size(48, 44), shape: control, textStyle: textTheme.labelLarge)),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: const Size(48, 48))),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: surface,
      border: inputBorder,
      enabledBorder: inputBorder,
      focusedBorder: inputBorder.copyWith(borderSide: BorderSide(color: primary, width: 1.6)),
      errorBorder: inputBorder.copyWith(borderSide: BorderSide(color: ext.danger)),
      focusedErrorBorder: inputBorder.copyWith(borderSide: BorderSide(color: ext.danger, width: 1.6)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      hintStyle: TextStyle(color: ext.muted),
      labelStyle: TextStyle(color: ext.muted),
      prefixIconColor: ext.muted,
      suffixIconColor: ext.muted,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: surface,
      elevation: 0,
      height: 68,
      indicatorColor: dark ? const Color(0xFF2B3D32) : const Color(0xFFDDE6DC),
      indicatorShape: control,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (s) => textTheme.labelSmall?.copyWith(fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500, color: s.contains(WidgetState.selected) ? text : ext.muted, letterSpacing: 0.1),
      ),
      iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(size: 24, color: s.contains(WidgetState.selected) ? primary : ext.muted)),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: surface,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: ext.border,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Gh.radiusSheet))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: surface,
      titleTextStyle: textTheme.titleLarge,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Gh.radiusSheet)),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: dark ? ext.raised : Gh.forest,
      contentTextStyle: textTheme.bodyMedium?.copyWith(color: dark ? text : Gh.ivory),
      actionTextColor: dark ? Gh.sage : const Color(0xFFE9B48F),
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Gh.radiusControl)),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: surface,
      selectedColor: primary,
      side: BorderSide(color: ext.border),
      shape: control,
      labelStyle: textTheme.labelLarge,
      secondaryLabelStyle: textTheme.labelLarge?.copyWith(color: onPrimary),
      showCheckmark: false,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: ButtonStyle(
        shape: WidgetStatePropertyAll(control),
        side: WidgetStatePropertyAll(BorderSide(color: ext.border)),
        minimumSize: const WidgetStatePropertyAll(Size(48, 44)),
        backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? primary : Colors.transparent),
        foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? onPrimary : text),
        textStyle: WidgetStatePropertyAll(textTheme.labelLarge),
      ),
    ),
    listTileTheme: ListTileThemeData(iconColor: ext.muted, contentPadding: const EdgeInsets.symmetric(horizontal: 16), minVerticalPadding: 10),
    switchTheme: SwitchThemeData(
      trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? primary : ext.raised),
      thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? onPrimary : ext.muted),
      trackOutlineColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? primary : ext.border),
    ),
    radioTheme: RadioThemeData(fillColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? primary : ext.muted)),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: primary, linearTrackColor: ext.raised, circularTrackColor: Colors.transparent),
    popupMenuTheme: PopupMenuThemeData(
      color: surface,
      surfaceTintColor: Colors.transparent,
      elevation: 3,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Gh.radiusControl), side: BorderSide(color: ext.border)),
    ),
    badgeTheme: BadgeThemeData(backgroundColor: ext.accentFill, textColor: ext.onAccent),
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(color: dark ? ext.raised : Gh.forest, borderRadius: BorderRadius.circular(8)),
      textStyle: textTheme.bodySmall?.copyWith(color: dark ? text : Gh.ivory),
    ),
  );
}

class _NoTransitions extends PageTransitionsBuilder {
  const _NoTransitions();
  @override
  Widget buildTransitions<T>(PageRoute<T> route, BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation, Widget child) => child;
}
