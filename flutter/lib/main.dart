/// Sypher Flutter client — entry point.
///
/// Flow: LoginPage (login/register toggle) → HomePage (the full app shell:
/// server rail + chat + composer — mirrors the web ChatPage). The backend is
/// shared with the web app — same REST endpoints, same WebSocket protocol
/// (see api/ + services/).
///
/// Theme: the saved theme is restored before the first frame, and the whole
/// MaterialApp rebuilds whenever [themeIdNotifier] changes (Settings dialog),
/// exactly like the web's `data-theme` attribute swap.
library;

import "package:flutter/material.dart";

import "sypher_theme.dart";
import "api/api_client.dart";
import "pages/login_page.dart";
import "pages/home_page.dart";

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Prefs are ready on all platforms; restore the saved theme pre-paint so
  // the first frame isn't a flash of the default.
  final saved = await loadSavedTheme();
  if (saved != null) themeIdNotifier.value = saved;
  runApp(const SypherApp());
}

class SypherApp extends StatefulWidget {
  const SypherApp({super.key});

  @override
  State<SypherApp> createState() => _SypherAppState();
}

class _SypherAppState extends State<SypherApp> {
  bool _checkedSession = false;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    // Ask the backend if our cookie jar still holds a session.
    try {
      await api.me();
    } catch (_) {/* offline — still show the app, reads will fail visibly */}
    if (mounted) setState(() => _checkedSession = true);
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<String>(
      valueListenable: themeIdNotifier,
      builder: (context, themeId, _) => MaterialApp(
        title: "Sypher",
        debugShowCheckedModeBanner: false,
        theme: SypherTheme.data(themeId),
        home: _checkedSession ? const HomePage() : const LoginPage(),
      ),
    );
  }
}
