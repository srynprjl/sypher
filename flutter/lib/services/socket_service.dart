/// Realtime WebSocket client — the same `/ws` protocol as the web app.
///
/// Events are exposed as a broadcast Stream<Map<String, dynamic>> keyed by
/// `type`. Call [join] after connecting to subscribe to a channel (presence +
/// message events), then listen to the stream.
library;

import "dart:async";
import "dart:convert";

import "package:flutter/foundation.dart";
import "package:web_socket_channel/web_socket_channel.dart";
import "package:web_socket_channel/status.dart" as status;

import "package:sypher_flutter/config.dart";

class SypherSocket {
  WebSocketChannel? _channel;
  final _events = StreamController<Map<String, dynamic>>.broadcast();
  Timer? _reconnectTimer;
  bool _joined = false;
  int _channelId = 0;

  /// Live connection state — the TopBar presence dot watches this.
  final ValueNotifier<bool> connectedNotifier = ValueNotifier<bool>(false);

  /// Broadcast of parsed ws messages: {type, ...payload}.
  Stream<Map<String, dynamic>> get events => _events.stream;

  void connect() {
    _channel?.sink.close(status.goingAway);
    final gid = "g-${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}";
    final channel = WebSocketChannel.connect(Uri.parse("${AppConfig.wsUrl}?gid=$gid"));
    _channel = channel;
    channel.stream.listen(
      (raw) {
        connectedNotifier.value = true;
        try {
          final data = jsonDecode(raw as String) as Map<String, dynamic>;
          _events.add(data);
        } catch (_) {/* malformed frame — ignore */}
      },
      onDone: () {
        connectedNotifier.value = false;
        _scheduleReconnect();
      },
      onError: (_) {
        connectedNotifier.value = false;
        _scheduleReconnect();
      },
    );
    if (_joined && _channelId != 0) join(_channelId);
  }

  void _scheduleReconnect() {
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 3), connect);
  }

  void join(int channelId, {String name = "Anon"}) {
    _channelId = channelId;
    _joined = true;
    send("join", {"channelId": channelId, "name": name});
  }

  void send(String type, Map<String, dynamic> payload) {
    _channel?.sink.add(jsonEncode({"type": type, ...payload}));
  }

  void dispose() {
    _reconnectTimer?.cancel();
    _channel?.sink.close(status.goingAway);
    _events.close();
  }
}

/// Shared socket instance.
final socket = SypherSocket();
