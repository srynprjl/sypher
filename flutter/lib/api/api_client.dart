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

  // Stable for the whole app run. The backend keys ownership, cooldowns and
  // `mine` flags off this id, so a NEW id per request (the old getter bug)
  // made every request look like a different guest — own messages weren't
  // marked mine, cooldowns never stuck, and presence identity drifted.
  static String? _stableGuestId;
  String get _guestId {
    final id = ApiClient._stableGuestId;
    if (id != null) return id;
    final fresh =
        "g-${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}-${Object().hashCode.toRadixString(36)}";
    ApiClient._stableGuestId = fresh;
    return fresh;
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
    final client = http.Client();
    http.Response res;
    try {
      if (multipart) {
        res = await client.post(uri, headers: headers, body: body);
      } else if (method == "GET") {
        res = await client.get(uri, headers: headers);
      } else {
        // package:http has no top-level `request`/`send` — use a Request via Client.
        final req = http.Request(method, uri)
          ..headers.addAll(headers)
          ..headers["Content-Type"] = "application/json"
          ..body = jsonEncode(body ?? {});
        res = await http.Response.fromStream(await client.send(req));
      }
    } catch (e) {
      throw ApiException(0, "Backend unreachable: $e");
    } finally {
      client.close();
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
  // Note: every accessor awaits _request BEFORE casting — casting the Future
  // itself (no await) throws `Future<dynamic> is not a subtype` at runtime.
  Future<Map<String, dynamic>> login(String username, String password) async =>
      (await _request("/auth/login", method: "POST", body: {"username": username, "password": password})) as Map<String, dynamic>;

  Future<Map<String, dynamic>> register(String username, String password) async =>
      (await _request("/auth/register", method: "POST", body: {"username": username, "password": password})) as Map<String, dynamic>;

  Future<Map<String, dynamic>?> me() async => await _request("/auth/me") as Map<String, dynamic>?;

  Future<void> logout() async => await _request("/auth/logout", method: "POST");

  // ── servers ────────────────────────────────────────────────────────
  Future<List<dynamic>> servers() async => await _request("/servers") as List<dynamic>;

  Future<Map<String, dynamic>> server(String id) async =>
      await _request("/servers/$id") as Map<String, dynamic>;

  Future<Map<String, dynamic>> createServer(Map<String, dynamic> fields) async =>
      (await _request("/servers", method: "POST", body: fields)) as Map<String, dynamic>;

  Future<void> joinServer(String id) async =>
      await _request("/servers/$id/join", method: "POST", body: {});

  // ── messages ───────────────────────────────────────────────────────
  Future<Map<String, dynamic>> messages(int channelId, {int? before}) async =>
      await _request("/channels/$channelId/messages${before != null ? "?before=$before" : ""}") as Map<String, dynamic>;

  Future<Map<String, dynamic>> sendMessage(
    int channelId,
    String content,
    String displayName, {
    int? replyTo,
  }) async =>
      (await _request("/channels/$channelId/messages",
          method: "POST",
          body: {"content": content, "display_name": displayName, "reply_to": replyTo})) as Map<String, dynamic>;

  Future<Map<String, dynamic>> editMessage(int id, String content) async =>
      (await _request("/messages/$id", method: "PATCH", body: {"content": content})) as Map<String, dynamic>;

  Future<void> deleteMessage(int id) async =>
      _request("/messages/$id", method: "DELETE");

  // ── server directory + management ──────────────────────────────────
  Future<List<dynamic>> publicServers() async =>
      await _request("/servers/public") as List<dynamic>;

  Future<Map<String, dynamic>> updateServer(String id, Map<String, dynamic> fields) async =>
      (await _request("/servers/$id", method: "PATCH", body: fields)) as Map<String, dynamic>;

  Future<void> deleteServer(String id) async =>
      _request("/servers/$id", method: "DELETE");

  // ── account ────────────────────────────────────────────────────────
  Future<Map<String, dynamic>> setBadge(String badge) async =>
      (await _request("/me/badge", method: "PATCH", body: {"badge": badge})) as Map<String, dynamic>;

  // ── direct messages (logged-in users) ──────────────────────────────
  Future<List<dynamic>> dmConversations() async =>
      await _request("/dm/conversations") as List<dynamic>;

  Future<Map<String, dynamic>> dmMessages(int conversationId) async =>
      await _request("/dm/conversations/$conversationId/messages") as Map<String, dynamic>;

  Future<Map<String, dynamic>> sendDm(int conversationId, String content) async =>
      (await _request("/dm/conversations/$conversationId/messages",
          method: "POST",
          body: {"content": content})) as Map<String, dynamic>;

  Future<Map<String, dynamic>> startDm(int userId) async =>
      (await _request("/dm/conversations",
          method: "POST",
          body: {"userId": userId})) as Map<String, dynamic>;

  /// Absolute URL for media attached to a message (the API returns paths).
  String absoluteUrl(String path) {
    final base = baseUrl.replaceFirst(RegExp(r"/+$"), "");
    return path.startsWith("http") ? path : "$base$path";
  }
}

/// A shared client instance for the app (base URL from config.dart).
final api = ApiClient(baseUrl: AppConfig.apiBase);
