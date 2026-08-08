/// Message item — a faithful port of the web MessageItem: hash-colored avatar
/// and name (keyed on sender id), identity badge chip, reply quote, attachment,
/// "(edited)" marker, and Reply/Edit/Delete actions on long-press (or
/// right-click on desktop).
library;

import "package:flutter/material.dart";

import "../sypher_theme.dart";
import "../format.dart";
import "../api/api_client.dart";

Color _badgeColor(String badge, SypherTokens s) {
  switch (badge) {
    case "OWNER":
      return s.warn;
    case "ADMIN":
      return s.accent;
    case "USER":
      return s.muted;
    case "GUEST":
      return s.faint;
    case "ANON":
      return s.muted;
    default:
      return s.accent; // custom self-set badge
  }
}

class MessageItem extends StatelessWidget {
  final Map<String, dynamic> message;
  final bool isGroupStart;
  final bool isAdmin;
  final int? editingId;
  final String editText;
  final TextEditingController? editController;
  final ValueChanged<String> onEditText;
  final VoidCallback onSaveEdit;
  final VoidCallback onCancelEdit;
  final ValueChanged<Map<String, dynamic>> onReply;
  final ValueChanged<Map<String, dynamic>> onEdit;
  final ValueChanged<Map<String, dynamic>> onDelete;

  const MessageItem({
    super.key,
    required this.message,
    required this.isGroupStart,
    this.isAdmin = false,
    this.editingId,
    this.editText = "",
    this.editController,
    required this.onEditText,
    required this.onSaveEdit,
    required this.onCancelEdit,
    required this.onReply,
    required this.onEdit,
    required this.onDelete,
  });

  bool get _editing => editingId == message["id"];

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    final m = message;
    final senderId = m["sender_id"] as String? ?? "anon";
    final name = m["display_name"] as String? ?? "Anon";
    final isAnon = m["is_anon"] == true;
    final badge = m["badge"] as String?;

    if (_editing) {
      return Container(
        margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: s.surface2,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: s.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: editController ?? TextEditingController(text: editText),
              minLines: 2,
              maxLines: 4,
              maxLength: 4000,
              style: TextStyle(color: s.text, fontSize: 13),
              onChanged: onEditText,
              decoration: const InputDecoration(hintText: "Edit message"),
            ),
            Row(
              children: [
                _FlatButton(
                    label: "Save", onTap: onSaveEdit, filled: true, accent: s.accent),
                const SizedBox(width: 8),
                _FlatButton(label: "Cancel", onTap: onCancelEdit, filled: false),
              ],
            ),
          ],
        ),
      );
    }

    final reply = m["reply"] as Map<String, dynamic>?;
    final content = m["content"] as String? ?? "";
    final edited = m["edited_at"] as String?;

    return InkWell(
      onLongPress: () => _showActions(context),
      onSecondaryTap: () => _showActions(context),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 1),
        margin: EdgeInsets.only(top: isGroupStart ? 10 : 0),
        color: Colors.transparent,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // avatar (or spacer for continuation)
            isGroupStart
                ? _Avatar(color: hashSolid(senderId), name: name, size: 32, fontSize: 11)
                : const SizedBox(width: 32),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (isGroupStart)
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.baseline,
                      textBaseline: TextBaseline.alphabetic,
                      children: [
                        Flexible(
                          child: Text(
                            name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: hashColor(senderId),
                              fontSize: 13.5,
                              fontWeight: FontWeight.w500,
                              fontStyle: isAnon ? FontStyle.italic : FontStyle.normal,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(discordTime(m["created_at"] as String? ?? ""),
                            style: TextStyle(color: s.faint, fontSize: 10)),
                        if (badge != null && badge.isNotEmpty) ...[
                          const SizedBox(width: 6),
                          _BadgeChip(badge: badge, color: _badgeColor(badge, s)),
                        ],
                      ],
                    ),
                  // reply quote
                  if (reply != null) _ReplyQuote(reply: reply),
                  if (m["reply_to"] != null && reply == null)
                    Padding(
                      padding: const EdgeInsets.only(left: 6, top: 2),
                      child: Text("↩ reply to a deleted message",
                          style: TextStyle(color: s.faint, fontSize: 11, fontStyle: FontStyle.italic)),
                    ),
                  // content
                  if (content.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 1),
                      child: Text.rich(
                        TextSpan(
                          text: content,
                          style: TextStyle(color: s.text, fontSize: 13.5, height: 1.35),
                          children: [
                            if (edited != null)
                              TextSpan(
                                text: "  (edited)",
                                style: TextStyle(color: s.faint, fontSize: 9.5),
                              ),
                          ],
                        ),
                      ),
                    ),
                  // attachment
                  if (m["attachment"] is Map)
                    _AttachmentView(att: m["attachment"] as Map<String, dynamic>),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showActions(BuildContext context) {
    final s = context.sypher;
    final m = message;
    final mine = m["mine"] == true;
    showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _ActionRow(
                icon: Icons.reply,
                label: "Reply",
                onTap: () {
                  Navigator.pop(ctx);
                  onReply(m);
                },
              ),
              if (mine || isAdmin)
                _ActionRow(
                  icon: Icons.edit_outlined,
                  label: "Edit message",
                  onTap: () {
                    Navigator.pop(ctx);
                    onEdit(m);
                  },
                ),
              if (mine || isAdmin)
                _ActionRow(
                  icon: Icons.delete_outline,
                  label: mine ? "Delete message" : "Delete message (admin)",
                  color: s.danger,
                  onTap: () {
                    Navigator.pop(ctx);
                    onDelete(m);
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FlatButton extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  final bool filled;
  final Color? accent;
  const _FlatButton({required this.label, required this.onTap, this.filled = false, this.accent});

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    return Material(
      color: filled ? (accent ?? s.accent) : Colors.transparent,
      borderRadius: BorderRadius.circular(9),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(9),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          child: Text(label,
              style: TextStyle(
                  color: filled ? const Color(0xFF161117) : s.muted,
                  fontSize: 12,
                  fontWeight: FontWeight.w700)),
        ),
      ),
    );
  }
}

class _BadgeChip extends StatelessWidget {
  final String badge;
  final Color color;
  const _BadgeChip({required this.badge, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(badge,
          style: TextStyle(
              color: color, fontSize: 8, fontWeight: FontWeight.w800, letterSpacing: 0.8)),
    );
  }
}

class _Avatar extends StatelessWidget {
  final Color color;
  final String name;
  final double size;
  final double fontSize;
  const _Avatar({required this.color, required this.name, required this.size, required this.fontSize});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(12)),
      child: Text(initials(name),
          style: TextStyle(
              color: Colors.white, fontSize: fontSize, fontWeight: FontWeight.w800)),
    );
  }
}

class _ReplyQuote extends StatelessWidget {
  final Map<String, dynamic> reply;
  const _ReplyQuote({required this.reply});

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    final rid = reply["sender_id"] as String? ?? "anon";
    final rname = reply["display_name"] as String? ?? "Anon";
    final rcontent = reply["content"] as String? ?? "";
    return Container(
      margin: const EdgeInsets.only(top: 2),
      padding: const EdgeInsets.only(left: 8),
      decoration: BoxDecoration(border: Border(left: BorderSide(color: s.accent.withValues(alpha: 0.5), width: 2))),
      child: Row(
        children: [
          _Avatar(color: hashSolid(rid), name: rname, size: 14, fontSize: 5.5),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              "$rname  $rcontent",
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: s.dim, fontSize: 11.5),
            ),
          ),
        ],
      ),
    );
  }
}

extension on SypherTokens {
  Color get dim => muted.withValues(alpha: 0.9);
}

class _ActionRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color? color;
  const _ActionRow({required this.icon, required this.label, required this.onTap, this.color});

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    return ListTile(
      dense: true,
      leading: Icon(icon, size: 20, color: color ?? s.muted),
      title: Text(label, style: TextStyle(color: color ?? s.text, fontSize: 13.5)),
      onTap: onTap,
    );
  }
}

class _AttachmentView extends StatelessWidget {
  final Map<String, dynamic> att;
  const _AttachmentView({required this.att});

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    final kind = att["kind"] as String? ?? "file";
    final url = att["url"] as String? ?? "";
    final name = att["name"] as String? ?? "file";
    final size = (att["size"] as num?)?.toDouble() ?? 0;

    if (kind == "image") {
      return Padding(
        padding: const EdgeInsets.only(top: 6),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Image.network(
            api.absoluteUrl(url),
            height: 240,
            fit: BoxFit.cover,
            errorBuilder: (_, __, ___) => _fileChip(s, name, size),
          ),
        ),
      );
    }
    return Padding(padding: const EdgeInsets.only(top: 6), child: _fileChip(s, name, size));
  }

  Widget _fileChip(SypherTokens s, String name, double size) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: s.surface3,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: s.border.withValues(alpha: 0.6)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.insert_drive_file_outlined, size: 18, color: s.accent),
          const SizedBox(width: 8),
          Flexible(
            child: Text(name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: s.muted, fontSize: 12.5)),
          ),
          const SizedBox(width: 8),
          Text(formatBytes(size), style: TextStyle(color: s.faint, fontSize: 10.5)),
        ],
      ),
    );
  }
}
