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

  /// Best-guess origin of the *web app* (for shareable invite links). In dev
  /// the API lives on :3001 and the site on :3000; in production they share
  /// the API origin, so that's what we fall back to.
  static String get webBase {
    if (apiBase == "http://localhost:3001") return "http://localhost:3000";
    return apiBase.replaceFirst(RegExp(r"/+$"), "");
  }
}
