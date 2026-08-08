/// Sypher design system — a faithful port of the web app's flat theme.
///
/// The web app (src/index.css) drives everything from CSS variables:
/// surfaces are solid fills separated by hairline borders, accents are solid
/// chips, no gradients anywhere. Each theme here carries the EXACT same RGB
/// triplets as the web `[data-theme=...]` blocks, so the Flutter app looks like
/// the site on every theme (ember, ocean, mint, sakura, amoled, paper).
///
/// Colors are exposed through a [ThemeExtension] so any widget can do
/// `context.sypher.accent` (via the [SypherThemeX] extension).
library;

import "package:flutter/material.dart";
import "package:shared_preferences/shared_preferences.dart";

/// Currently selected theme id, live-updated from the Settings dialog (the
/// app-level equivalent of the web's `data-theme` attribute). The MaterialApp
/// in main.dart rebuilds on change via ValueListenableBuilder.
final ValueNotifier<String> themeIdNotifier = ValueNotifier<String>("ember");

/// Persist + apply a theme id ("ember", "ocean", …). Called from Settings.
Future<void> applyTheme(String id) async {
  if (!sypherThemes.containsKey(id)) return;
  themeIdNotifier.value = id;
  final prefs = await SharedPreferences.getInstance();
  await prefs.setString("sypher_theme", id);
}

/// Restore the saved theme before the first frame (used by main()). Returns
/// null when nothing was saved (fresh install -> ember default).
Future<String?> loadSavedTheme() async {
  final prefs = await SharedPreferences.getInstance();
  final id = prefs.getString("sypher_theme");
  return (id != null && sypherThemes.containsKey(id)) ? id : null;
}

/// One theme's palette — mirrors the web CSS vars one-to-one.
class SypherTokens extends ThemeExtension<SypherTokens> {
  final Color bg, surface, surface2, surface3, surface4;
  final Color border, text, muted, faint;
  final Color accent, accent2, warn, online, danger;

  const SypherTokens({
    required this.bg,
    required this.surface,
    required this.surface2,
    required this.surface3,
    required this.surface4,
    required this.border,
    required this.text,
    required this.muted,
    required this.faint,
    required this.accent,
    required this.accent2,
    required this.warn,
    required this.online,
    required this.danger,
  });

  bool get isDark => bg.computeLuminance() < 0.5;

  @override
  SypherTokens copyWith() => this;

  @override
  SypherTokens lerp(SypherTokens? other, double t) => other ?? this;
}

// ── the six web themes (exact RGB triplets from src/index.css) ─────────

const sypherEmber = SypherTokens(
  bg: Color(0xFF161117), surface: Color(0xFF211A26), surface2: Color(0xFF2D2433),
  surface3: Color(0xFF1A1420), surface4: Color(0xFF382C42), border: Color(0xFF3B2F42),
  text: Color(0xFFF6EEF2), muted: Color(0xFFB3A3AD), faint: Color(0xFF7D6A77),
  accent: Color(0xFFF97316), accent2: Color(0xFFEA580C), warn: Color(0xFFFBBF24),
  online: Color(0xFF34D399), danger: Color(0xFFF43F5E),
);

const sypherOcean = SypherTokens(
  bg: Color(0xFF0D131F), surface: Color(0xFF131C2E), surface2: Color(0xFF1B263C),
  surface3: Color(0xFF101726), surface4: Color(0xFF22304A), border: Color(0xFF2C3C58),
  text: Color(0xFFE8F0FA), muted: Color(0xFFA0B0C8), faint: Color(0xFF697891),
  accent: Color(0xFF22D3EE), accent2: Color(0xFF06B6D4), warn: Color(0xFFFBBF24),
  online: Color(0xFF34D399), danger: Color(0xFFF43F5E),
);

const sypherMint = SypherTokens(
  bg: Color(0xFF0C1612), surface: Color(0xFF12211A), surface2: Color(0xFF192C23),
  surface3: Color(0xFF0F1B16), surface4: Color(0xFF1F362B), border: Color(0xFF284236),
  text: Color(0xFFEAF6F0), muted: Color(0xFFA0BEAF), faint: Color(0xFF698778),
  accent: Color(0xFF34D399), accent2: Color(0xFF10B981), warn: Color(0xFFFBBF24),
  online: Color(0xFF34D399), danger: Color(0xFFF43F5E),
);

const sypherSakura = SypherTokens(
  bg: Color(0xFF180F14), surface: Color(0xFF241722), surface2: Color(0xFF301F2C),
  surface3: Color(0xFF1D121B), surface4: Color(0xFF3B2737), border: Color(0xFF4C3446),
  text: Color(0xFFFAF0F6), muted: Color(0xFFC3A8B7), faint: Color(0xFF8C7380),
  accent: Color(0xFFFB7185), accent2: Color(0xFFF43F5E), warn: Color(0xFFFBBF24),
  online: Color(0xFF34D399), danger: Color(0xFFF43F5E),
);

const sypherAmoled = SypherTokens(
  bg: Color(0xFF000000), surface: Color(0xFF0A0A0D), surface2: Color(0xFF121218),
  surface3: Color(0xFF08080B), surface4: Color(0xFF181820), border: Color(0xFF202028),
  text: Color(0xFFF0F0F5), muted: Color(0xFFAAAAB4), faint: Color(0xFF6E6E78),
  accent: Color(0xFFA78BFA), accent2: Color(0xFF8B5CF6), warn: Color(0xFFFBBF24),
  online: Color(0xFF34D399), danger: Color(0xFFF43F5E),
);

const sypherPaper = SypherTokens(
  bg: Color(0xFFF6F3EF), surface: Color(0xFFFFFFFF), surface2: Color(0xFFF0EBE5),
  surface3: Color(0xFFFAF7F3), surface4: Color(0xFFE8E2DA), border: Color(0xFFD6CEC4),
  text: Color(0xFF221E1A), muted: Color(0xFF696056), faint: Color(0xFF968C80),
  accent: Color(0xFFC2410C), accent2: Color(0xFF9A3412), warn: Color(0xFFB4820A),
  online: Color(0xFF16A373), danger: Color(0xFFDC2626),
);

const Map<String, SypherTokens> sypherThemes = {
  "ember": sypherEmber,
  "ocean": sypherOcean,
  "mint": sypherMint,
  "sakura": sypherSakura,
  "amoled": sypherAmoled,
  "paper": sypherPaper,
};

class SypherTheme {
  static ThemeData data(String id) {
    final t = sypherThemes[id] ?? sypherEmber;
    final scheme = ColorScheme.fromSeed(
      seedColor: t.accent,
      brightness: t.isDark ? Brightness.dark : Brightness.light,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: t.bg,
      extensions: [t],
      // Flat design: no shadows, hairline borders, generous radius.
      dividerTheme: DividerThemeData(color: t.border, thickness: 1),
      appBarTheme: AppBarTheme(
        backgroundColor: t.surface,
        foregroundColor: t.text,
        elevation: 0,
        scrolledUnderElevation: 0,
      ),
      cardTheme: CardThemeData(
        color: t.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: t.border.withValues(alpha: 0.6)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: t.surface2,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: t.border),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: t.surface2,
        elevation: 0,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: t.surface3,
        hintStyle: TextStyle(color: t.faint, fontSize: 14),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: t.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: t.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: t.accent.withValues(alpha: 0.6), width: 1.2),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: t.surface4,
        contentTextStyle: TextStyle(color: t.text, fontSize: 13),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: t.border),
        ),
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: t.accent,
        selectionColor: t.accent.withValues(alpha: 0.25),
        selectionHandleColor: t.accent,
      ),
      listTileTheme: ListTileThemeData(
        iconColor: t.faint,
        textColor: t.text,
        selectedColor: t.accent,
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: t.surface2,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: t.border),
        ),
      ),
    );
  }
}

/// Quick access to the current theme's palette: `context.sypher.accent`.
extension SypherThemeX on BuildContext {
  SypherTokens get sypher => Theme.of(this).extension<SypherTokens>() ?? sypherEmber;
}
