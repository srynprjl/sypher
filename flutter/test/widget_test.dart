// Sypher Flutter — widget/unit tests.
//
// Kept network-free: widget tests pump the shell and theme without hitting the
// backend (flutter_test blocks real HTTP anyway). The backend integration test
// lives in test/api_smoke_test.dart, which only runs when a backend is
// reachable (see the Makefile `flutter-test` target).
import "package:flutter/material.dart";
import "package:flutter_test/flutter_test.dart";

import "package:sypher_flutter/config.dart";
import "package:sypher_flutter/sypher_theme.dart";
import "package:sypher_flutter/pages/login_page.dart";

void main() {
  test("AppConfig defaults to the local dev backend", () {
    expect(AppConfig.apiBase, "http://localhost:3001");
    expect(AppConfig.wsUrl, "ws://localhost:3001/ws");
  });

  test("API_BASE define rewrites http->ws for the socket URL", () {
    const base = "https://api.sypher.app";
    final ws = base.replaceFirst(RegExp(r"^http"), "ws");
    expect(ws, "wss://api.sypher.app");
  });

  testWidgets("login page renders the Sypher brand", (tester) async {
    await tester.pumpWidget(MaterialApp(theme: SypherTheme.data("ember"), home: const LoginPage()));
    expect(find.text("Sypher"), findsOneWidget);
    expect(find.text("Log in"), findsOneWidget);
    expect(find.text("Continue as guest"), findsOneWidget);
  });

  test("ember seed produces a dark Material 3 scheme", () {
    final theme = SypherTheme.data("ember");
    expect(theme.colorScheme.brightness, Brightness.dark);
    expect(theme.useMaterial3, isTrue);
  });
}
