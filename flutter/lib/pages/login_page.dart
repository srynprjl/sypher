/// Login / register — one account system (admins are users with role admin),
/// styled like the web AuthModal card. When [embedded] is true the page pops
/// with `true` on success (opened from the HomePage account menu); as the app
/// root it replaces itself with HomePage.
library;

import "package:flutter/material.dart";

import "../api/api_client.dart";
import "../sypher_theme.dart";
import "home_page.dart";

class LoginPage extends StatefulWidget {
  final bool embedded;
  const LoginPage({super.key, this.embedded = false});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _user = TextEditingController();
  final _pass = TextEditingController();
  bool _register = false;
  bool _busy = false;
  String? _error;

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (_register) {
        await api.register(_user.text.trim(), _pass.text);
      } else {
        await api.login(_user.text.trim(), _pass.text);
      }
      if (!mounted) return;
      if (widget.embedded) {
        Navigator.of(context).pop(true);
      } else {
        Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const HomePage()));
      }
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    return Scaffold(
      backgroundColor: s.bg,
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 400),
            child: Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: s.surface2,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: s.border),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 42,
                        height: 42,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: s.accent,
                          borderRadius: BorderRadius.circular(13),
                        ),
                        child: const Text("S",
                            style: TextStyle(
                                color: Color(0xFF161117),
                                fontSize: 21,
                                fontWeight: FontWeight.w900)),
                      ),
                      const SizedBox(width: 12),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text("Sypher",
                              style: TextStyle(
                                  color: s.text, fontSize: 22, fontWeight: FontWeight.w800)),
                          Text(_register ? "Join the rooms" : "Welcome back",
                              style: TextStyle(color: s.muted, fontSize: 12.5)),
                        ],
                      ),
                    ],
                  ),
                  const SizedBox(height: 22),
                  TextField(
                    controller: _user,
                    decoration: const InputDecoration(labelText: "Username"),
                    textInputAction: TextInputAction.next,
                    autocorrect: false,
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _pass,
                    obscureText: true,
                    decoration: const InputDecoration(labelText: "Password"),
                    onSubmitted: (_) => _submit(),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                      decoration: BoxDecoration(
                        color: s.danger.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: s.danger.withValues(alpha: 0.35)),
                      ),
                      child: Text(_error!,
                          style: TextStyle(color: s.danger, fontSize: 12, fontWeight: FontWeight.w600)),
                    ),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : _submit,
                    style: FilledButton.styleFrom(
                      backgroundColor: s.accent,
                      foregroundColor: const Color(0xFF161117),
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                    ),
                    child: _busy
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF161117)),
                          )
                        : Text(_register ? "Create account" : "Log in"),
                  ),
                  TextButton(
                    onPressed: () => setState(() => _register = !_register),
                    child: Text(_register ? "Already have an account? Log in" : "New here? Create an account",
                        style: TextStyle(color: s.muted, fontSize: 12.5)),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Expanded(child: Divider(color: s.border.withValues(alpha: 0.7))),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        child: Text("or",
                            style: TextStyle(color: s.faint, fontSize: 11)),
                      ),
                      Expanded(child: Divider(color: s.border.withValues(alpha: 0.7))),
                    ],
                  ),
                  const SizedBox(height: 4),
                  TextButton.icon(
                    onPressed: () {
                      if (widget.embedded) {
                        Navigator.of(context).pop(false);
                      } else {
                        Navigator.of(context).pushReplacement(
                            MaterialPageRoute(builder: (_) => const HomePage()));
                      }
                    },
                    icon: Icon(Icons.person_off_outlined, size: 16, color: s.muted),
                    label: Text("Continue as guest",
                        style: TextStyle(color: s.muted, fontSize: 12.5)),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
