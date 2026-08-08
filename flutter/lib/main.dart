/// Sypher Flutter client — entry point.
///
/// Flow: LoginPage (login/register toggle) → HomePage (sidebar servers +
/// channels) → ChatPage (messages + composer). The backend is shared with the
/// web app — same REST endpoints, same WebSocket protocol (see api/ + services/).
library;

import "package:flutter/material.dart";

import "sypher_theme.dart";
import "api/api_client.dart";
import "pages/login_page.dart";
import "pages/home_page.dart";

void main() {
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
    return MaterialApp(
      title: "Sypher",
      debugShowCheckedModeBanner: false,
      theme: SypherTheme.dark(),
      home: _checkedSession ? const HomePage() : const LoginPage(),
    );
  }
}
