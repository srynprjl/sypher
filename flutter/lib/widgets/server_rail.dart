/// Server rail — mirrors the web ChannelSidebar: your servers on top, the
/// active server's channels below, with unread counts and owner actions.
library;

import "dart:math" as math;

import "package:flutter/material.dart";

import "../sypher_theme.dart";
import "../format.dart";

class ServerRail extends StatelessWidget {
  final List<dynamic> servers;
  final List<dynamic> channels;
  final String? activeServerId;
  final int? activeChannelId;
  final Map<int, int> unread;
  final bool isOwner;
  final bool canManage;
  final ValueChanged<String> onSelectServer;
  final ValueChanged<int> onSelectChannel;
  final VoidCallback onCreateServer;
  final VoidCallback? onManageServer;
  final VoidCallback? onInvite;

  const ServerRail({
    super.key,
    this.servers = const [],
    this.channels = const [],
    this.activeServerId,
    this.activeChannelId,
    this.unread = const {},
    this.isOwner = false,
    this.canManage = false,
    required this.onSelectServer,
    required this.onSelectChannel,
    required this.onCreateServer,
    this.onManageServer,
    this.onInvite,
  });

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    return Container(
      width: 236,
      decoration: BoxDecoration(
        color: s.surface3,
        border: Border(right: BorderSide(color: s.border.withValues(alpha: 0.6))),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // ── servers ──
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 4),
            child: Text("YOUR SERVERS",
                style: TextStyle(
                    color: s.faint, fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
          ),
          SizedBox(
            height: math.min(140, servers.length * 52 + 8).toDouble(),
            child: ListView.builder(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              itemCount: servers.length,
              itemBuilder: (context, i) {
                final sv = servers[i];
                final id = sv["id"] as String;
                final active = id == activeServerId;
                final name = sv["name"] as String? ?? "?";
                return InkWell(
                  onTap: () => onSelectServer(id),
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    margin: const EdgeInsets.symmetric(vertical: 2),
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                    decoration: BoxDecoration(
                      color: active ? s.surface2 : Colors.transparent,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: active ? s.accent.withValues(alpha: 0.6) : Colors.transparent,
                      ),
                    ),
                    child: Row(
                      children: [
                        _ServerChip(name: name, color: hashSolid(id)),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                  color: active ? s.text : s.muted,
                                  fontSize: 13,
                                  fontWeight: active ? FontWeight.w600 : FontWeight.w400)),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          Divider(height: 1, color: s.border.withValues(alpha: 0.6)),
          // ── channels ──
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 10, 14, 4),
            child: Row(
              children: [
                Text("# CHANNELS",
                    style: TextStyle(
                        color: s.faint, fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
                const Spacer(),
                InkWell(
                  onTap: onCreateServer,
                  borderRadius: BorderRadius.circular(8),
                  child: Padding(
                    padding: const EdgeInsets.all(3),
                    child: Icon(Icons.add, size: 16, color: s.faint),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              itemCount: channels.length,
              itemBuilder: (context, i) {
                final c = channels[i];
                final cid = (c["id"] as num).toInt();
                final active = cid == activeChannelId;
                final count = unread[cid] ?? 0;
                final name = c["name"] as String? ?? "?";
                final topic = c["topic"] as String? ?? "";
                return InkWell(
                  onTap: () => onSelectChannel(cid),
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    margin: const EdgeInsets.symmetric(vertical: 1),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: active ? s.surface2 : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.tag, size: 15, color: active ? s.text : s.faint),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                      color: active ? s.text : s.muted, fontSize: 13)),
                              if (topic.isNotEmpty)
                                Text(topic,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(color: s.faint, fontSize: 11)),
                            ],
                          ),
                        ),
                        if (count > 0)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                            decoration: BoxDecoration(
                              color: s.accent,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text("$count",
                                style: const TextStyle(
                                    color: Color(0xFF161117), fontSize: 10, fontWeight: FontWeight.w800)),
                          ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          // ── owner actions ──
          if (canManage)
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 4, 10, 10),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: onManageServer,
                      icon: const Icon(Icons.settings_outlined, size: 15),
                      label: const Text("Manage", style: TextStyle(fontSize: 12)),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: s.muted,
                        side: BorderSide(color: s.border),
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: onInvite,
                      icon: const Icon(Icons.link, size: 15),
                      label: const Text("Invite", style: TextStyle(fontSize: 12)),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: s.muted,
                        side: BorderSide(color: s.border),
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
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

class _ServerChip extends StatelessWidget {
  final String name;
  final Color color;
  const _ServerChip({required this.name, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 30,
      height: 30,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(9)),
      child: Text(initials(name),
          style: const TextStyle(
              color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800)),
    );
  }
}
