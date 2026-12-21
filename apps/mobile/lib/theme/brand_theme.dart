import 'package:material_ui/material_ui.dart';

import 'brand_colors.dart';

/// Material 3 theme carrying the bCarz brand tokens.
/// Inter renders Latin text; Noto Sans Bengali fills Bangla glyphs.
abstract final class BrandTheme {
  static const fontFallback = <String>['Inter', 'NotoSansBengali'];

  static ThemeData light() {
    const slate = BrandColors.darkSlateGray;
    const ink = BrandColors.raisinBlack;
    const blue = BrandColors.blueGray;
    const green = BrandColors.iguanaGreen;
    const saffron = BrandColors.deepSaffron;
    final scheme = ColorScheme.light(
      primary: slate,
      onPrimary: Colors.white,
      primaryContainer: Color.lerp(Colors.white, blue, 0.24),
      onPrimaryContainer: ink,
      secondary: Color.lerp(slate, green, 0.21)!,
      onSecondary: Colors.white,
      secondaryContainer: Color.lerp(Colors.white, green, 0.30),
      onSecondaryContainer: ink,
      tertiary: saffron,
      onTertiary: ink,
      tertiaryContainer: Color.lerp(Colors.white, saffron, 0.26),
      onTertiaryContainer: ink,
      surface: Colors.white,
      onSurface: ink,
      surfaceContainerLow: Color.lerp(Colors.white, blue, 0.07),
      surfaceContainerHighest: Color.lerp(Colors.white, blue, 0.14),
      onSurfaceVariant: slate,
      outline: Color.lerp(Colors.white, slate, 0.54),
      outlineVariant: Color.lerp(Colors.white, slate, 0.19),
      error: Color.lerp(ink, saffron, 0.38)!,
      onError: Colors.white,
      errorContainer: Color.lerp(Colors.white, saffron, 0.45),
      onErrorContainer: ink,
    );
    return _base(scheme);
  }

  static ThemeData dark() {
    const slate = BrandColors.darkSlateGray;
    const ink = BrandColors.raisinBlack;
    const blue = BrandColors.blueGray;
    const green = BrandColors.iguanaGreen;
    const saffron = BrandColors.deepSaffron;
    final scheme = ColorScheme.dark(
      primary: blue,
      onPrimary: ink,
      primaryContainer: slate,
      onPrimaryContainer: Colors.white,
      secondary: green,
      onSecondary: ink,
      secondaryContainer: Color.lerp(ink, green, 0.24),
      onSecondaryContainer: Colors.white,
      tertiary: saffron,
      onTertiary: ink,
      tertiaryContainer: Color.lerp(ink, saffron, 0.22),
      onTertiaryContainer: Colors.white,
      surface: Color.lerp(ink, slate, 0.28)!,
      onSurface: Colors.white,
      surfaceContainerLow: ink,
      surfaceContainerHighest: Color.lerp(ink, slate, 0.70),
      onSurfaceVariant: BrandColors.headerCaption,
      outline: Color.lerp(ink, blue, 0.57),
      outlineVariant: Color.lerp(ink, blue, 0.27),
      error: saffron,
      onError: ink,
      errorContainer: Color.lerp(ink, saffron, 0.42),
      onErrorContainer: Colors.white,
    );
    return _base(scheme);
  }

  static ThemeData _base(ColorScheme scheme) {
    final textTheme = Typography.blackMountainView.apply(
      bodyColor: scheme.onSurface,
      displayColor: scheme.onSurface,
      fontFamily: 'Inter',
      fontFamilyFallback: fontFallback,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: scheme.surfaceContainerLow,
      fontFamily: 'Inter',
      fontFamilyFallback: fontFallback,
      textTheme: textTheme,
      splashFactory: InkSparkle.splashFactory,
      appBarTheme: AppBarTheme(
        backgroundColor: scheme.surface,
        foregroundColor: scheme.onSurface,
        surfaceTintColor: scheme.surface,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: textTheme.titleLarge?.copyWith(
          fontWeight: FontWeight.w700,
          color: scheme.onSurface,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: scheme.surface,
        surfaceTintColor: scheme.surface,
        indicatorColor: scheme.primaryContainer,
        labelTextStyle: WidgetStatePropertyAll(
          textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w600),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: scheme.surface,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: scheme.outline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: scheme.outline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: scheme.primary, width: 2),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: scheme.error, width: 1.5),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: scheme.error, width: 2),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(64, 50),
          textStyle: textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w800,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: scheme.primary,
          minimumSize: const Size(64, 46),
          side: BorderSide(color: scheme.outline),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: scheme.primary,
          textStyle: textTheme.labelLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      cardTheme: CardThemeData(
        color: scheme.surface,
        surfaceTintColor: scheme.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: scheme.outlineVariant),
        ),
        margin: EdgeInsets.zero,
      ),
      chipTheme: ChipThemeData(
        backgroundColor: scheme.surfaceContainerHighest,
        selectedColor: scheme.primaryContainer,
        labelStyle: textTheme.labelMedium,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        side: BorderSide(color: scheme.outline),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: BrandColors.raisinBlack,
        contentTextStyle: const TextStyle(color: Colors.white, fontSize: 14),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: scheme.surface,
        surfaceTintColor: scheme.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: scheme.surface,
        surfaceTintColor: scheme.surface,
        modalBarrierColor: BrandColors.raisinBlack.withValues(alpha: 0.55),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
      ),
      listTileTheme: ListTileThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      dividerTheme: DividerThemeData(
        color: scheme.outlineVariant,
        thickness: 1,
        space: 1,
      ),
    );
  }
}
