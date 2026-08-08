// Sypher Flutter — live backend smoke test.
//
// Verifies the Dart client really talks to the Sypher API: health, session
// probe and the guest server list, using the same endpoints the app hits.
// It needs a backend on :3001 (start one with `make dev-api` or `make test-env`)
// and **skips itself when none is reachable**, so plain `flutter test` stays
// green offline.
import "package:flutter_test/flutter_test.dart";
import "package:http/http.dart" as http;

import "package:sypher_flutter/api/api_client.dart";

const base = "http://localhost:3001";

Future<bool> _backendUp() async {
  try {
    final res =
        await http.get(Uri.parse("$base/api/health")).timeout(const Duration(seconds: 3));
    return res.statusCode == 200;
  } catch (_) {
    return false;
  }
}

void main() {
  test("health, session probe and guest server list work end-to-end", () async {
    if (!await _backendUp()) {
      markTestSkipped("no backend on :3001 — start it with `make dev-api` first");
      return;
    }
    final api = ApiClient(baseUrl: base);

    // GET /api/auth/me — 200 with `user: null` for a guest.
    final me = await api.me();
    expect(me, isNull);

    // GET /api/servers — guests get the admin-broadcast list (a JSON array).
    final servers = await api.servers();
    expect(servers, isA<List<dynamic>>());
  }, timeout: const Timeout(Duration(seconds: 10)));
}
