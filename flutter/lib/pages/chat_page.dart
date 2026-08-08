/// Chat — message list + composer for one channel. Realtime via the shared
/// WebSocket: `message:new/update/delete` events append straight to the list,
/// exactly like the web app's TanStack cache writes.
library;

import "dart:async";

import "package:flutter/material.dart";

import "../api/api_client.dart";
import "../services/socket_service.dart";

class ChatPage extends StatefulWidget {
  final int channelId;
  final String channelName;
  final String serverName;
  const ChatPage({
    super.key,
    required this.channelId,
    required this.channelName,
    required this.serverName,
  });

  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  final _composer = TextEditingController();
  final _scroll = ScrollController();
  List<dynamic> _messages = [];
  bool _loading = true;
  String? _error;
  StreamSubscription<Map<String, dynamic>>? _sub;

  @override
  void initState() {
    super.initState();
    socket.join(widget.channelId);
    _sub = socket.events.listen(_onEvent);
    _load();
  }

  @override
  void dispose() {
    _sub?.cancel();
    _composer.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final page = await api.messages(widget.channelId);
      if (mounted) {
        setState(() {
          _messages = page["messages"] as List<dynamic>;
          _loading = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    }
  }

  void _onEvent(Map<String, dynamic> data) {
    if (!mounted) return;
    switch (data["type"]) {
      case "message:new":
        final m = data["message"] as Map<String, dynamic>;
        if (m["channel_id"] == widget.channelId &&
            !_messages.any((x) => x["id"] == m["id"])) {
          setState(() => _messages = [..._messages, m]);
          _jumpToBottom();
        }
        break;
      case "message:update":
        final m = data["message"] as Map<String, dynamic>;
        setState(() => _messages = [
          for (final x in _messages) x["id"] == m["id"] ? m : x,
        ]);
      case "message:delete":
        final id = data["id"];
        setState(() => _messages = _messages.where((x) => x["id"] != id).toList());
    }
  }

  void _jumpToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  Future<void> _send() async {
    final text = _composer.text.trim();
    if (text.isEmpty) return;
    setState(() => _composer.clear());
    try {
      await api.sendMessage(widget.channelId, text, "Anon");
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text("# ${widget.channelName}")),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(_error!, textAlign: TextAlign.center),
                  ),
                )
              : Column(
              children: [
                Expanded(
                  child: ListView.builder(
                    controller: _scroll,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    itemCount: _messages.length,
                    itemBuilder: (context, i) {
                      final m = _messages[i];
                      final mine = m["mine"] == true;
                      final align = mine ? Alignment.centerRight : Alignment.centerLeft;
                      final bg = mine ? Theme.of(context).colorScheme.primaryContainer : Theme.of(context).colorScheme.surface;
                      return Align(
                        alignment: align,
                        child: Container(
                          constraints: const BoxConstraints(maxWidth: 320),
                          margin: const EdgeInsets.symmetric(vertical: 3),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                          decoration: BoxDecoration(
                            color: bg,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                m["display_name"] as String? ?? "Anon",
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: Theme.of(context).colorScheme.primary,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(m["content"] as String? ?? ""),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.all(10),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _composer,
                            minLines: 1,
                            maxLines: 4,
                            textInputAction: TextInputAction.send,
                            onSubmitted: (_) => _send(),
                            decoration: const InputDecoration(hintText: "Message…"),
                          ),
                        ),
                        const SizedBox(width: 8),
                        IconButton.filled(
                          onPressed: _send,
                          icon: const Icon(Icons.send),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
    );
  }
}
