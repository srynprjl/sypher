import "package:sypher_flutter/config.dart";

/// REST client for the Sypher backend.
///
/// Mirrors the web client (src/lib/api): JSON endpoints under /api, a guest id
/// header for anonymous identity, and cookie-based sessions. The web client
/// relies on the browser cookie jar; here we keep a tiny in-memory jar by
/// parsing `Set-Cookie` from login/register responses and echoing it back.
///
/// CSRF: the backend mints a readable `sypher_csrf` cookie on login/register
/// and requires the `X-CSRF-Token` header on state-changing requests. We store
/// that cookie too and attach the header automatically.
library;

import "dart:convert";

import "package:http/http.dart" as http;

class ApiException implements Exception {
  final int status;
  final String message;
  ApiException(this.status, this.message);
  @override
  String toString() => message;
}

class ApiClient {
  final String baseUrl;
  ApiClient({required this.baseUrl});

  // ── cookie jar (session + csrf) ────────────────────────────────────
  String? _cookie;
  String? _csrf;

  String get _guestId {
    // Persisted? For a real app, store with shared_preferences. In-memory for
    // this scaffold — fine for a session, but guests re-roll per launch.
    return "g-${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}-${Object().hashCode.toRadixString(36)}";
  }

  void _absorbCookies(http.Response res) {
    final setCookie = res.headers["set-cookie"];
    if (setCookie == null) return;
    final kept = <String>[];
    for (final part in setCookie.split(",")) {
      final seg = part.split(";").first.trim();
      if (seg.startsWith("sypher_csrf=")) {
        _csrf = seg.split("=").sublist(1).join("=");
        kept.add(seg);
      } else if (!seg.startsWith("Path=") && !seg.startsWith("HttpOnly") && seg.contains("=")) {
        kept.add(seg); // session cookie
      }
    }
    if (kept.isNotEmpty) _cookie = kept.join("; ");
  }

  Future<dynamic> _request(String path,
      {String method = "GET", Map<String, dynamic>? body, bool multipart = false}) async {
    final uri = Uri.parse("$baseUrl/api$path");
    final headers = <String, String>{
      "X-Guest-Id": _guestId,
      if (_cookie != null) "Cookie": _cookie!,
      if (method != "GET" && _csrf != null) "X-CSRF-Token": _csrf!,
    };
    http.Response res;
    try {
      if (multipart) {
        res = await http.post(uri, headers: headers, body: body);
      } else if (method == "GET") {
        res = await http.get(uri, headers: headers);
      } else {
        headers["Content-Type"] = "application/json";
        res = await http.request(uri,
            method: method, headers: headers, body: jsonEncode(body ?? {}));
      }
    } catch (e) {
      throw ApiException(0, "Backend unreachable: $e");
    }
    _absorbCookies(res);
    final decoded = res.body.isEmpty ? null : jsonDecode(res.body);
    if (res.statusCode >= 400) {
      final msg = (decoded is Map && decoded["error"] is String)
          ? decoded["error"] as String
          : "HTTP ${res.statusCode}";
      throw ApiException(res.statusCode, msg);
    }
    return decoded;
  }

  // ── auth ───────────────────────────────────────────────────────────
  Future<Map<String, dynamic>> login(String username, String password) async =>
      (await _request("/auth/login", method: "POST", body: {"username": username, "password": password})) as Map<String, dynamic>;

  Future<Map<String, dynamic>> register(String username, String password) async =>
      (await _request("/auth/register", method: "POST", body: {"username": username, "password": password})) as Map<String, dynamic>;

  Future<Map<String, dynamic>?> me() async => _request("/auth/me") as Map<String, dynamic>?;

  Future<void> logout() async => _request("/auth/logout", method: "POST");

  // ── servers ────────────────────────────────────────────────────────
  Future<List<dynamic>> servers() async => _request("/servers") as List<dynamic>;

  Future<Map<String, dynamic>> server(String id) async =>
      _request("/servers/$id") as Map<String, dynamic>;

  Future<Map<String, dynamic>> createServer(Map<String, dynamic> fields) async =>
      (await _request("/servers", method: "POST", body: fields)) as Map<String, dynamic>;

  Future<void> joinServer(String id) async =>
      _request("/servers/$id/join", method: "POST", body: {});

  // ── messages ───────────────────────────────────────────────────────
  Future<Map<String, dynamic>> messages(int channelId, {int? before}) async =>
      _request("/channels/$channelId/messages${before != null ? "?before=$before" : ""}") as Map<String, dynamic>;

  Future<Map<String, dynamic>> sendMessage(
    int channelId,
    String content,
    String displayName, {
    int? replyTo,
  }) async =>
      (await _request("/channels/$channelId/messages",
          method: "POST",
          body: {"content": content, "display_name": displayName, "reply_to": replyTo})) as Map<String, dynamic>;
}

/// A shared client instance for the app (base URL from config.dart).
final api = ApiClient(baseUrl: AppConfig.apiBase);
