/// Home — the full app shell, mirroring the web ChatPage: TopBar, server rail
/// (servers + channels with unread counts), the inline chat panel (messages +
/// composer with anon toggle / replies / cooldown / emoji) and all the modals
/// (create server, manage, settings, browse public). Realtime via the shared
/// WebSocket: `presence`, `message:new/update/delete` and `typing` events are
/// applied straight to state, exactly like the web's TanStack cache writes.
library;

import "dart:async";

import "package:flutter/material.dart";
import "package:flutter/services.dart"; // Clipboard for invite links

import "package:sypher_flutter/config.dart";
import "../api/api_client.dart";
import "../services/socket_service.dart";
import "../sypher_theme.dart";
import "../format.dart";
import "../widgets/top_bar.dart";
import "../widgets/server_rail.dart";
import "../widgets/message_item.dart";
import "../widgets/message_composer.dart";
import "../widgets/dialogs.dart";
import "login_page.dart";

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  // ── data ────────────────────────────────────────────────────────────
  List<dynamic> _servers = [];
  Map<String, dynamic>? _detail; // active server: channels, cooldown, slug…
  String? _activeServerId;
  int? _activeChannelId;
  List<dynamic> _messages = [];
  final Map<int, int> _unread = {}; // channelId -> count (cleared on open)
  Map<String, dynamic>? _me; // {id, username, role, custom_badge}
  int _presence = 0;
  bool _connected = false;

  // ── composer state (mirrors the web MessageInput) ───────────────────
  bool _anon = true;
  String _displayName = "";
  int _cooldown = 5;
  Map<String, dynamic>? _replyTo;
  int? _editingId;
  String _editText = "";
  TextEditingController? _editController; // hoisted so typing doesn't rebuild it
  String? _sendError;

  // ── ui state ────────────────────────────────────────────────────────
  bool _loading = true;
  bool _loadingServer = false;
  bool _loadingMore = false;
  String? _error;
  // Sidebar starts closed so phones get the full-width chat; on desktop the
  // rail is always shown regardless (see build's `showRail`).
  bool _railOpen = false;
  final _scroll = ScrollController();
  final Set<String> _typingNames = {}; // flushed every 700ms by the server
  StreamSubscription<Map<String, dynamic>>? _sub;

  bool get _loggedIn => _me != null;
  String? get _username => _me?["username"] as String?;
  bool get _isAdmin => _me?["role"] == "admin";
  bool get _isOwner => _detail?["is_owner"] == true || _me?["role"] == "admin";

  @override
  void initState() {
    super.initState();
    socket.connect();
    _sub = socket.events.listen(_onEvent);
    socket.connectedNotifier.addListener(_onConnChanged);
    _loadAll();
  }

  @override
  void dispose() {
    _sub?.cancel();
    socket.connectedNotifier.removeListener(_onConnChanged);
    _editController?.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _onConnChanged() {
    final v = socket.connectedNotifier.value;
    if (v != _connected && mounted) setState(() => _connected = v);
  }

  void _clearEditing() {
    _editController?.dispose();
    _editController = null;
    _editingId = null;
  }

  // ── loading ─────────────────────────────────────────────────────────

  Future<void> _loadAll() async {
    try {
      _me = await api.me();
    } catch (_) {/* offline — reads will fail visibly */}
    if (_me != null) {
      _displayName = _username ?? "";
      _anon = false;
    }
    await _loadServers();
  }

  Future<void> _loadServers() async {
    setState(() {
      _loading = _servers.isEmpty;
      _error = null;
    });
    try {
      final servers = await api.servers();
      if (!mounted) return;
      setState(() => _servers = servers);
      if (servers.isNotEmpty &&
          (_activeServerId == null || !servers.any((s) => s["id"] == _activeServerId))) {
        await _openServer(servers.first["id"] as String);
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openServer(String id) async {
    _clearEditing();
    setState(() {
      _activeServerId = id;
      _loadingServer = true;
      _detail = null;
      _activeChannelId = null;
      _messages = [];
      _replyTo = null;
      _sendError = null;
      _typingNames.clear();
    });
    try {
      final detail = await api.server(id);
      if (!mounted || _activeServerId != id) return;
      setState(() {
        _detail = detail;
        _loadingServer = false;
        _cooldown = clampCooldown(detail["cooldown_seconds"]);
      });
      final channels = detail["channels"] as List<dynamic>? ?? [];
      if (channels.isNotEmpty) {
        await _openChannel((channels.first["id"] as num).toInt(), serverId: id);
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _loadingServer = false;
          _error = e.message;
        });
      }
    }
  }

  Future<void> _openChannel(int id, {String? serverId}) async {
    // A rapid server switch between _openServer's fetch and here would join a
    // channel of a server that's no longer active — bail instead.
    if (serverId != null && _activeServerId != serverId) return;
    _clearEditing();
    setState(() {
      _activeChannelId = id;
      _messages = [];
      _replyTo = null;
      _sendError = null;
    });
    socket.join(id, name: _displayName.isEmpty ? "Anon" : _displayName);
    try {
      final page = await api.messages(id);
      if (!mounted || _activeChannelId != id) return;
      final pageMsgs = page["messages"] as List<dynamic>;
      // Merge, don't replace: realtime messages that arrived between join() and
      // the fetch response must survive (the fetch would otherwise drop them).
      setState(() {
        _messages = [
          ...pageMsgs,
          ..._messages.where((m) => !pageMsgs.any((p) => p["id"] == m["id"])),
        ];
        _unread.remove(id);
      });
      _jumpToBottom();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _loadMore() async {
    if (_loadingMore || _messages.isEmpty) return;
    final cid = _activeChannelId;
    if (cid == null) return;
    final firstId = _messages.first["id"];
    if (firstId == null) return;
    setState(() => _loadingMore = true);
    try {
      final page = await api.messages(cid, before: (firstId as num).toInt());
      // Bail if the user switched channels mid-flight (stale page would
      // prepend the old channel's messages).
      if (!mounted || _activeChannelId != cid) return;
      final older = page["messages"] as List<dynamic>;
      if (older.isNotEmpty) {
        setState(() => _messages = [...older, ..._messages]);
      }
    } on ApiException catch (_) {/* keep current page on failure */}
    finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  void _jumpToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.jumpTo(_scroll.position.maxScrollExtent);
      }
    });
  }

  // ── realtime ────────────────────────────────────────────────────────

  void _onEvent(Map<String, dynamic> data) {
    if (!mounted) return;
    switch (data["type"]) {
      case "presence":
        final count = (data["count"] as num?)?.toInt();
        if (count != null) setState(() => _presence = count);
      case "message:new":
        _onMessageNew(data["message"] as Map<String, dynamic>? ?? {});
      case "message:update":
        final m = data["message"] as Map<String, dynamic>? ?? {};
        setState(() {
          _messages = [
            for (final x in _messages) x["id"] == m["id"] ? m : x,
          ];
        });
      case "message:delete":
        final id = data["id"];
        setState(() => _messages = _messages.where((x) => x["id"] != id).toList());
      case "typing":
        _onTyping(data);
    }
  }

  void _onMessageNew(Map<String, dynamic> m) {
    final cid = (m["channel_id"] as num?)?.toInt();
    if (cid == null) return;
    if (cid == _activeChannelId) {
      setState(() {
        if (!_messages.any((x) => x["id"] == m["id"])) _messages = [..._messages, m];
        _unread.remove(cid);
      });
      _jumpToBottom();
    } else {
      setState(() => _unread[cid] = (_unread[cid] ?? 0) + 1);
    }
  }

  // The server flushes a fresh {names: [...]} list every 700ms while anyone
  // types (and an empty list to clear), so we just mirror it.
  void _onTyping(Map<String, dynamic> data) {
    final names = (data["names"] as List<dynamic>? ?? []).map((n) => n.toString()).toSet();
    setState(() => _typingNames
      ..clear()
      ..addAll(names));
  }

  // ── composer actions ────────────────────────────────────────────────

  Future<void> _sendMessage(String content) async {
    final cid = _activeChannelId;
    if (cid == null) return;
    setState(() => _sendError = null);
    try {
      await api.sendMessage(cid, content, _anon ? "Anon" : _displayName.trim(),
          replyTo: _replyTo?["id"] as int?);
      if (mounted) setState(() => _replyTo = null);
    } on ApiException catch (e) {
      if (mounted) setState(() => _sendError = e.message);
    }
  }

  void _startReply(Map<String, dynamic> m) => setState(() => _replyTo = m);

  void _startEdit(Map<String, dynamic> m) {
    _editController?.dispose();
    _editController = TextEditingController(text: m["content"] as String? ?? "");
    setState(() {
      _editingId = m["id"] as int;
      _editText = m["content"] as String? ?? "";
    });
  }

  Future<void> _saveEdit() async {
    final id = _editingId;
    if (id == null) return;
    try {
      final updated = await api.editMessage(id, _editText.trim());
      if (!mounted) return;
      _clearEditing();
      setState(() {
        _messages = [
          for (final x in _messages) x["id"] == updated["id"] ? updated : x,
        ];
      });
    } on ApiException catch (e) {
      if (mounted) snack(e.message);
    }
  }

  Future<void> _deleteMessage(Map<String, dynamic> m) async {
    final mine = m["mine"] == true;
    final ok = await _confirm(mine ? "Delete this message?" : "Delete this message? (admin power)");
    if (ok != true || !mounted) return;
    try {
      await api.deleteMessage(m["id"] as int);
      if (mounted) {
        setState(() => _messages = _messages.where((x) => x["id"] != m["id"]).toList());
      }
    } on ApiException catch (e) {
      if (mounted) snack(e.message);
    }
  }

  // ── dialogs / flows ─────────────────────────────────────────────────

  Future<void> _createServer() async {
    final fields = await showCreateServerDialog(context);
    if (fields == null || !mounted) return;
    try {
      final sv = await api.createServer({
        "name": fields.name,
        "description": fields.description,
        "visibility": fields.visibility,
      });
      await _loadServers();
      await _openServer(sv["id"] as String);
    } on ApiException catch (e) {
      if (mounted) snack(e.message);
    }
  }

  Future<void> _manage() async {
    final detail = _detail;
    if (detail == null) return;
    final res = await showManageServerDialog(context, server: detail);
    if (res == null || !mounted) return;
    final id = detail["id"] as String;
    if (res.delete) {
      final ok = await _confirm(
          "Delete \"${detail["name"]}\" and all its channels and messages? This cannot be undone.");
      if (ok != true || !mounted) return;
      try {
        await api.deleteServer(id);
        if (mounted) {
          _activeServerId = null;
          _activeChannelId = null;
          _detail = null;
          _messages = [];
          snack("Server deleted");
          await _loadServers();
        }
      } on ApiException catch (e) {
        if (mounted) snack(e.message);
      }
      return;
    }
    final fields = <String, dynamic>{};
    if (res.name != null) fields["name"] = res.name;
    if (res.description != null) fields["description"] = res.description;
    if (res.welcomeText != null) fields["welcome_text"] = res.welcomeText;
    if (res.visibility != null) fields["visibility"] = res.visibility;
    if (res.cooldown != null) fields["cooldown_seconds"] = res.cooldown;
    if (res.slug != null) fields["slug"] = res.slug!.isEmpty ? null : res.slug;
    if (fields.isEmpty) return;
    try {
      await api.updateServer(id, fields);
      await _loadServers();
      await _openServer(id);
      if (mounted) snack("Server updated");
    } on ApiException catch (e) {
      if (mounted) snack(e.message);
    }
  }

  Future<void> _invite() async {
    final detail = _detail;
    if (detail == null) return;
    final id = detail["id"] as String;
    final slug = detail["slug"] as String?;
    final url = "${AppConfig.webBase}/${(slug != null && slug.isNotEmpty) ? "c/$slug" : "s/$id"}";
    await Clipboard.setData(ClipboardData(text: url));
    if (mounted) snack("Invite link copied");
  }

  Future<void> _openBrowse() async {
    try {
      final pubs = await api.publicServers();
      if (!mounted) return;
      await showBrowseServersSheet(
        context,
        servers: pubs,
        isJoined: (id) => _servers.any((s) => s["id"] == id),
        onOpen: _openPublicServer,
      );
    } on ApiException catch (e) {
      if (mounted) snack(e.message);
    }
  }

  Future<void> _openPublicServer(Map<String, dynamic> sv) async {
    final id = sv["id"] as String;
    if (!_servers.any((s) => s["id"] == id)) {
      try {
        await api.joinServer(id);
        await _loadServers();
      } on ApiException catch (e) {
        if (mounted) snack(e.message);
        return;
      }
    }
    if (mounted) await _openServer(id);
  }

  Future<void> _openSettings() async {
    final res = await showSettingsDialog(context,
        currentTheme: themeIdNotifier.value,
        loggedIn: _loggedIn,
        currentBadge: _me?["custom_badge"] as String? ?? "");
    if (res == null || !mounted) return;
    if (res.themeId != null && res.themeId != themeIdNotifier.value) {
      await applyTheme(res.themeId!);
    }
    if (_loggedIn && res.badge != null) {
      try {
        await api.setBadge(res.badge!);
        final me = await api.me();
        if (mounted) setState(() => _me = me);
      } on ApiException catch (e) {
        if (mounted) snack(e.message);
      }
    }
  }

  Future<void> _logout() async {
    if (!_loggedIn) {
      if (mounted) snack("You're browsing as a guest");
      return;
    }
    try {
      await api.logout();
    } on ApiException catch (_) {/* cookie jar is cleared client-side too */}
    if (!mounted) return;
    setState(() {
      _me = null;
      _displayName = "";
      _anon = true;
    });
    await _loadServers();
    if (mounted) snack("Logged out");
  }

  Future<void> _openLogin() async {
    final ok = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => const LoginPage(embedded: true)));
    if (ok == true && mounted) await _loadAll();
  }

  Future<bool?> _confirm(String message) => showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          content: Text(message, style: TextStyle(fontSize: 13.5, color: ctx.sypher.text)),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text("Cancel", style: TextStyle(color: ctx.sypher.muted)),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              style: FilledButton.styleFrom(backgroundColor: ctx.sypher.danger),
              child: const Text("Delete",
                  style: TextStyle(color: Color(0xFF161117), fontWeight: FontWeight.w700)),
            ),
          ],
        ),
      );

  void snack(String msg) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(msg), duration: const Duration(seconds: 2)));
  }

  // ── build ───────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    final channels = _detail?["channels"] as List<dynamic>? ?? [];
    final channelName = _activeChannel(channels);
    return Scaffold(
      body: LayoutBuilder(
        builder: (context, constraints) {
          final narrow = constraints.maxWidth < 720;
          final showRail = !narrow || _railOpen;
          return Column(
            children: [
              TopBar(
                serverName: _detail?["name"] as String? ?? "",
                channelName: channelName,
                presence: _presence,
                connected: _connected,
                loggedIn: _loggedIn,
                username: _username,
                isAdmin: _isAdmin,
                onToggleSidebar: () => setState(() => _railOpen = !_railOpen),
                onOpenSettings: _openSettings,
                onBrowsePublic: _openBrowse,
                onLogout: _logout,
                onLogin: _openLogin,
              ),
              Expanded(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (showRail)
                      ServerRail(
                        servers: _servers,
                        channels: channels,
                        activeServerId: _activeServerId,
                        activeChannelId: _activeChannelId,
                        unread: _unread,
                        isOwner: _isOwner,
                        canManage: _isOwner,
                        onSelectServer: _openServer,
                        onSelectChannel: _openChannel,
                        onCreateServer: _createServer,
                        onManageServer: _manage,
                        onInvite: _invite,
                      ),
                    Expanded(child: _body(s, channels)),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  String _activeChannel(List<dynamic> channels) {
    for (final c in channels) {
      if ((c["id"] as num).toInt() == _activeChannelId) return c["name"] as String? ?? "";
    }
    return "";
  }

  Widget _body(SypherTokens s, List<dynamic> channels) {
    if (_loading && _servers.isEmpty) {
      return const Center(child: CircularProgressIndicator(strokeWidth: 2.5));
    }
    if (_error != null && _servers.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.cloud_off, size: 34, color: s.faint),
              const SizedBox(height: 12),
              Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: s.muted, fontSize: 13)),
              const SizedBox(height: 16),
              OutlinedButton(onPressed: _loadServers, child: const Text("Retry")),
            ],
          ),
        ),
      );
    }
    if (_servers.isEmpty) return _emptyState(s);
    if (_loadingServer) {
      return const Center(child: CircularProgressIndicator(strokeWidth: 2.5));
    }
    if (channels.isEmpty) {
      return Center(
        child: Text("No channels in this server yet.",
            style: TextStyle(color: s.faint, fontSize: 13)),
      );
    }
    if (_activeChannelId == null) {
      return Center(
        child: Text("Pick a channel to start chatting.",
            style: TextStyle(color: s.faint, fontSize: 13)),
      );
    }
    return _chatPanel(s);
  }

  /// The web ChatPage's no-servers onboarding hero.
  Widget _emptyState(SypherTokens s) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 320),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 60,
                  height: 60,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: s.accent,
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: const Text("S",
                      style: TextStyle(
                          color: Color(0xFF161117), fontSize: 28, fontWeight: FontWeight.w900)),
                ),
              ),
              const SizedBox(height: 18),
              Text("Welcome to Sypher",
                  textAlign: TextAlign.center,
                  style: TextStyle(color: s.text, fontSize: 20, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              Text("Anonymous voice & text rooms. No email, no phone.",
                  textAlign: TextAlign.center,
                  style: TextStyle(color: s.muted, fontSize: 13, height: 1.4)),
              const SizedBox(height: 26),
              FilledButton.icon(
                onPressed: _createServer,
                icon: const Icon(Icons.add, size: 18),
                label: const Text("Create a server"),
                style: FilledButton.styleFrom(
                  backgroundColor: s.accent,
                  foregroundColor: const Color(0xFF161117),
                  padding: const EdgeInsets.symmetric(vertical: 13),
                  textStyle: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: _openBrowse,
                icon: const Icon(Icons.explore_outlined, size: 18),
                label: const Text("Browse public servers"),
                style: OutlinedButton.styleFrom(
                  foregroundColor: s.text,
                  side: BorderSide(color: s.border),
                  padding: const EdgeInsets.symmetric(vertical: 13),
                  textStyle: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
              if (!_loggedIn) ...[
                const SizedBox(height: 16),
                Text("Accounts are optional — create rooms as a guest, or log in to keep them.",
                    textAlign: TextAlign.center,
                    style: TextStyle(color: s.faint, fontSize: 11.5, height: 1.4)),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _chatPanel(SypherTokens s) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(child: _messageList(s)),
        if (_typingNames.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 4),
            child: Text("${_typingNames.join(", ")} is typing…",
                style: TextStyle(
                    color: s.accent.withValues(alpha: 0.9),
                    fontSize: 11.5,
                    fontStyle: FontStyle.italic)),
          ),
        MessageComposer(
          channelId: _activeChannelId ?? 0,
          cooldown: _cooldown,
          enabled: _activeChannelId != null && !_loadingServer,
          displayName: _displayName,
          anon: _anon,
          onAnonChanged: (v) => setState(() => _anon = v),
          onSetName: (n) => setState(() => _displayName = n),
          replyTo: _replyTo,
          onClearReply: () => setState(() => _replyTo = null),
          onSend: _sendMessage,
          error: _sendError,
        ),
      ],
    );
  }

  Widget _messageList(SypherTokens s) {
    return NotificationListener<ScrollNotification>(
      onNotification: (n) {
        // Only an actual upward drag near the top triggers pagination — jumpTo
        // and short (non-scrollable) lists must not cascade-fetch history.
        if (n is ScrollUpdateNotification &&
            (n.scrollDelta ?? 0) < 0 &&
            n.metrics.pixels < 300) {
          _loadMore();
        }
        return false;
      },
      child: ListView.builder(
        controller: _scroll,
        padding: const EdgeInsets.symmetric(vertical: 8),
        itemCount: _messages.length,
        itemBuilder: (context, i) {
          final m = _messages[i];
          return MessageItem(
            message: m as Map<String, dynamic>,
            isGroupStart: _groupStart(i),
            isAdmin: _isAdmin,
            editingId: _editingId,
            editText: _editText,
            editController: _editingId == m["id"] ? _editController : null,
            onEditText: (t) => setState(() => _editText = t),
            onSaveEdit: _saveEdit,
            onCancelEdit: () {
              _clearEditing();
              setState(() {});
            },
            onReply: _startReply,
            onEdit: _startEdit,
            onDelete: _deleteMessage,
          );
        },
      ),
    );
  }

  bool _groupStart(int i) {
    if (i == 0) return true;
    final prev = _messages[i - 1] as Map<String, dynamic>;
    final cur = _messages[i] as Map<String, dynamic>;
    if (prev["sender_id"] != cur["sender_id"]) return true;
    final t1 = DateTime.tryParse(prev["created_at"] as String? ?? "");
    final t2 = DateTime.tryParse(cur["created_at"] as String? ?? "");
    if (t1 != null && t2 != null && t2.difference(t1).inMinutes > 5) return true;
    return false;
  }
}
