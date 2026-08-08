/// Top bar — mirrors the web TopBar: brand mark, server/channel breadcrumb,
/// presence pill and the account menu.
library;

import "package:flutter/material.dart";

import "../sypher_theme.dart";
import "../format.dart";

class TopBar extends StatelessWidget {
  final String serverName;
  final String channelName;
  final int presence;
  final bool connected;
  final bool loggedIn;
  final String? username;
  final bool isAdmin;
  final VoidCallback? onToggleSidebar;
  final VoidCallback onOpenSettings;
  final VoidCallback onBrowsePublic;
  final VoidCallback onLogout;
  final VoidCallback? onLogin;

  const TopBar({
    super.key,
    this.serverName = "",
    this.channelName = "",
    this.presence = 0,
    this.connected = false,
    this.loggedIn = false,
    this.username,
    this.isAdmin = false,
    this.onToggleSidebar,
    required this.onOpenSettings,
    required this.onBrowsePublic,
    required this.onLogout,
    this.onLogin,
  });

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    final statusColor = !connected ? s.danger : s.online;
    return Container(
      height: 48,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        color: s.surface.withValues(alpha: 0.85),
        border: Border(bottom: BorderSide(color: s.border.withValues(alpha: 0.6))),
      ),
      child: Row(
        children: [
          // mobile: toggle the sidebar
          IconButton(
            onPressed: onToggleSidebar,
            icon: const Icon(Icons.menu, size: 20),
            color: s.text,
            tooltip: "Channels",
            visualDensity: VisualDensity.compact,
          ),
          const SizedBox(width: 4),
          // brand
          Container(
            width: 32,
            height: 32,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: s.accent,
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Text("S",
                style: TextStyle(
                    color: Color(0xFF161117), fontWeight: FontWeight.w900, fontSize: 15)),
          ),
          const SizedBox(width: 10),
          // breadcrumb
          Flexible(
            child: Row(
              children: [
                Flexible(
                  child: Text(
                    serverName.isEmpty ? "Sypher" : serverName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                        color: s.text, fontWeight: FontWeight.w600, fontSize: 13.5),
                  ),
                ),
                if (channelName.isNotEmpty) ...[
                  Icon(Icons.chevron_right, size: 16, color: s.faint),
                  Flexible(
                    child: Text(
                      "# $channelName",
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: s.muted, fontSize: 13.5),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const Spacer(),
          // presence pill
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: s.surface3,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: s.border.withValues(alpha: 0.7)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(color: statusColor, shape: BoxShape.circle),
                ),
                const SizedBox(width: 6),
                Text("$presence",
                    style: TextStyle(color: s.muted, fontSize: 12, fontWeight: FontWeight.w600)),
              ],
            ),
          ),
          const SizedBox(width: 6),
          // browse public servers
          IconButton(
            onPressed: onBrowsePublic,
            icon: const Icon(Icons.explore_outlined, size: 20),
            color: s.muted,
            tooltip: "Browse public servers",
            visualDensity: VisualDensity.compact,
          ),
          // account menu
          PopupMenuButton<String>(
            tooltip: "Account menu",
            icon: _Avatar(username == null ? "Guest" : username!, size: 28, fontSize: 10),
            onSelected: (v) {
              switch (v) {
                case "settings":
                  onOpenSettings();
                case "logout":
                  onLogout();
                case "login":
                  onLogin?.call();
              }
            },
            itemBuilder: (context) => [
              PopupMenuItem<String>(
                enabled: false,
                child: Text(
                  loggedIn ? "@$username" : "You're a guest",
                  style: TextStyle(color: s.text, fontWeight: FontWeight.w600, fontSize: 13),
                ),
              ),
              if (isAdmin)
                const PopupMenuItem<String>(
                  value: "admin",
                  enabled: false,
                  child: Text("admin console lives on the web", style: TextStyle(fontSize: 12)),
                ),
              const PopupMenuDivider(),
              const PopupMenuItem<String>(value: "settings", child: Text("Settings (theme & badge)")),
              if (loggedIn)
                const PopupMenuItem<String>(value: "logout", child: Text("Log out"))
              else
                const PopupMenuItem<String>(value: "login", child: Text("Log in")),
            ],
          ),
        ],
      ),
    );
  }
}

/// Round avatar with initials + stable hash color — same as the web.
class _Avatar extends StatelessWidget {
  final String name;
  final double size;
  final double fontSize;
  const _Avatar(this.name, {required this.size, required this.fontSize});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: hashSolid("u:${name.toLowerCase()}"),
        borderRadius: BorderRadius.circular(size * 0.35),
      ),
      child: Text(
        initials(name),
        style: TextStyle(
            color: Colors.white, fontWeight: FontWeight.w700, fontSize: fontSize),
      ),
    );
  }
}
