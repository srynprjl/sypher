/// Material 3 theme — warm ember palette to match the web app's Ember theme.
/// Switch the [seedColor] to match whichever web theme you pick in /settings.
library;

import "package:flutter/material.dart";

class SypherTheme {
  static const seed = Color(0xFFF97316); // ember orange

  static ThemeData dark() {
    final scheme = ColorScheme.fromSeed(
      seedColor: seed,
      brightness: Brightness.dark,
      surface: const Color(0xFF211A26),
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: const Color(0xFF161117),
      appBarTheme: const AppBarTheme(
        backgroundColor: Color(0xFF211A26),
        elevation: 0,
        centerTitle: false,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: const Color(0xFF1A1320),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: Color(0xFF3B2F42)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: Color(0xFF3B2F42)),
        ),
      ),
      cardTheme: CardThemeData(
        color: const Color(0xFF211A26),
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: Color(0xFF3B2F42)),
        ),
      ),
    );
  }
}
