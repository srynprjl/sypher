/// App configuration.
///
/// Point the app at your backend at build/run time:
///   flutter run --dart-define=API_BASE=https://api.yourdomain.com
/// Defaults to a local dev server.
class AppConfig {
  static const String apiBase = String.fromEnvironment(
    "API_BASE",
    defaultValue: "http://localhost:3001",
  );

  /// WebSocket URL derived from [apiBase] (http -> ws, https -> wss).
  static String get wsUrl {
    final base = apiBase.replaceFirst(RegExp(r"/+$"), "");
    final ws = base.replaceFirst(RegExp(r"^http"), "ws");
    return "$ws/ws";
  }
}
