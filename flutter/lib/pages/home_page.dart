/// Home — your sidebar servers and their channels, fetched from the same
/// /api/servers + /api/servers/:id endpoints the web app uses.
library;

import "package:flutter/material.dart";

import "../api/api_client.dart";
import "../services/socket_service.dart";
import "chat_page.dart";

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  List<dynamic> _servers = [];
  Map<String, dynamic>? _detail;
  String? _activeId;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    socket.connect();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final servers = await api.servers();
      setState(() => _servers = servers);
      if (servers.isNotEmpty && _activeId == null) {
        await _open(servers.first["id"] as String);
      }
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _open(String id) async {
    try {
      final detail = await api.server(id);
      setState(() {
        _activeId = id;
        _detail = detail;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final channels = (_detail?["channels"] as List<dynamic>? ?? []);
    return Scaffold(
      appBar: AppBar(title: const Text("Sypher")),
      body: _loading && _servers.isEmpty
          ? const Center(child: CircularProgressIndicator())
          : _error != null && _servers.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(_error!, textAlign: TextAlign.center),
                  ),
                )
              : Row(
              children: [
                // server list
                SizedBox(
                  width: 240,
                  child: ListView(
                    padding: const EdgeInsets.all(8),
                    children: [
                      for (final s in _servers)
                        Card(
                          child: ListTile(
                            selected: s["id"] == _activeId,
                            title: Text(s["name"] as String, maxLines: 1, overflow: TextOverflow.ellipsis),
                            subtitle: Text("${s["channel_count"] ?? 0} channels"),
                            onTap: () => _open(s["id"] as String),
                          ),
                        ),
                    ],
                  ),
                ),
                // channels
                Expanded(
                  child: channels.isEmpty
                      ? const Center(child: Text("No channels — open or create a server"))
                      : ListView(
                          padding: const EdgeInsets.all(8),
                          children: [
                            for (final c in channels)
                              Card(
                                child: ListTile(
                                  leading: const Icon(Icons.tag),
                                  title: Text(c["name"] as String),
                                  subtitle: c["topic"] is String && (c["topic"] as String).isNotEmpty
                                      ? Text(c["topic"] as String)
                                      : null,
                                  onTap: () => Navigator.of(context).push(MaterialPageRoute(
                                      builder: (_) => ChatPage(
                                            channelId: c["id"] as int,
                                            channelName: c["name"] as String,
                                            serverName: _detail?["name"] as String? ?? "",
                                          ))),
                                ),
                              ),
                          ],
                        ),
                ),
              ],
            ),
    );
  }
}
