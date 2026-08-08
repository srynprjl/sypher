/// App dialogs + sheets — create server, manage server (owner), settings
/// (theme + badge) and the public server directory, styled like the web modals.
library;

import "package:flutter/material.dart";

import "../sypher_theme.dart";
import "../format.dart";

const List<(String, String, String)> _visibilityOptions = [
  ("link", "Link only", "Anyone with the invite link can join."),
  ("public", "Public", "Shown in the public directory."),
  ("all", "Broadcast", "Added to every guest's sidebar."),
];

/// 3-way visibility chip row — same choice as the web VisibilityPicker.
class VisibilityPicker extends StatelessWidget {
  final String value;
  final ValueChanged<String> onChanged;
  const VisibilityPicker({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        for (final v in _visibilityOptions)
          InkWell(
            onTap: () => onChanged(v.$1),
            borderRadius: BorderRadius.circular(10),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: value == v.$1 ? s.accent.withValues(alpha: 0.15) : s.surface3,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                    color: value == v.$1 ? s.accent.withValues(alpha: 0.5) : s.border),
              ),
              child: Text(v.$2,
                  style: TextStyle(color: value == v.$1 ? s.accent : s.muted, fontSize: 12)),
            ),
          ),
      ],
    );
  }
}

// ── create server ─────────────────────────────────────────────────────

class ServerFields {
  final String name;
  final String description;
  final String visibility; // link | public | all
  const ServerFields({required this.name, required this.description, required this.visibility});
}

Future<ServerFields?> showCreateServerDialog(BuildContext context) {
  final s = context.sypher;
  final name = TextEditingController();
  final desc = TextEditingController();
  String visibility = "link";
  return showDialog<ServerFields>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setLocal) => AlertDialog(
        title: const Text("Create a server"),
        content: SizedBox(
          width: 360,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: name,
                autofocus: true,
                maxLength: 60,
                decoration: const InputDecoration(labelText: "Server name"),
              ),
              const SizedBox(height: 4),
              TextField(
                controller: desc,
                maxLines: 2,
                maxLength: 240,
                decoration: const InputDecoration(labelText: "Description (optional)"),
              ),
              const SizedBox(height: 12),
              VisibilityPicker(value: visibility, onChanged: (v) => setLocal(() => visibility = v)),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text("Cancel", style: TextStyle(color: s.muted)),
          ),
          FilledButton(
            onPressed: () {
              final n = name.text.trim();
              if (n.isEmpty) return;
              Navigator.pop(
                  ctx, ServerFields(name: n, description: desc.text.trim(), visibility: visibility));
            },
            style: FilledButton.styleFrom(backgroundColor: s.accent),
            child: const Text("Create",
                style: TextStyle(color: Color(0xFF161117), fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    ),
  );
}

// ── manage server (owner) ─────────────────────────────────────────────

class ManageResult {
  final String? name;
  final String? description;
  final String? welcomeText;
  final String? visibility;
  final int? cooldown;
  final String? slug; // custom /c/<slug> invite link (null = leave unchanged)
  final bool delete;
  const ManageResult({
    this.name,
    this.description,
    this.welcomeText,
    this.visibility,
    this.cooldown,
    this.slug,
    this.delete = false,
  });
}

Future<ManageResult?> showManageServerDialog(BuildContext context,
    {required Map<String, dynamic> server}) {
  final s = context.sypher;
  final name = TextEditingController(text: server["name"] as String? ?? "");
  final desc = TextEditingController(text: server["description"] as String? ?? "");
  final welcome = TextEditingController(text: server["welcome_text"] as String? ?? "");
  final cool = TextEditingController(text: (server["cooldown_seconds"] ?? 5).toString());
  final slug = TextEditingController(text: server["slug"] as String? ?? "");
  String visibility = server["visibility"] as String? ?? "link";

  return showDialog<ManageResult>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setLocal) => AlertDialog(
        title: Text("Manage ${server["name"]}"),
        content: SizedBox(
          width: 380,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: name,
                  maxLength: 60,
                  decoration: const InputDecoration(labelText: "Server name"),
                ),
                const SizedBox(height: 4),
                TextField(
                  controller: desc,
                  maxLines: 2,
                  maxLength: 240,
                  decoration: const InputDecoration(labelText: "Description"),
                ),
                const SizedBox(height: 4),
                TextField(
                  controller: welcome,
                  maxLines: 2,
                  maxLength: 400,
                  decoration: const InputDecoration(labelText: "Welcome message (join screen)"),
                ),
                const SizedBox(height: 4),
                TextField(
                  controller: cool,
                  keyboardType: TextInputType.number,
                  maxLength: 3,
                  decoration: const InputDecoration(labelText: "Cooldown (seconds, 0 = off)"),
                ),
                const SizedBox(height: 10),
                VisibilityPicker(value: visibility, onChanged: (v) => setLocal(() => visibility = v)),
                const SizedBox(height: 12),
                TextField(
                  controller: slug,
                  maxLength: 32,
                  decoration: const InputDecoration(
                    labelText: "Custom invite link",
                    prefixText: "/c/",
                    hintText: "my-room — letters, numbers, dashes",
                  ),
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(ctx, const ManageResult(delete: true));
            },
            style: TextButton.styleFrom(foregroundColor: s.danger),
            child: const Text("Delete server"),
          ),
          const Spacer(),
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text("Cancel", style: TextStyle(color: s.muted)),
          ),
          FilledButton(
            onPressed: () {
              final n = name.text.trim();
              if (n.isEmpty) return;
              final cleanSlug = slug.text.trim().toLowerCase().replaceAll(RegExp(r"[^a-z0-9-]"), "");
              Navigator.pop(ctx, ManageResult(
                name: n != server["name"] ? n : null,
                description: desc.text.trim() != server["description"] ? desc.text.trim() : null,
                welcomeText: welcome.text.trim() != server["welcome_text"] ? welcome.text.trim() : null,
                visibility: visibility != server["visibility"] ? visibility : null,
                cooldown: int.tryParse(cool.text.trim()) != server["cooldown_seconds"]
                    ? clampCooldown(cool.text.trim())
                    : null,
                slug: cleanSlug != (server["slug"] as String? ?? "") ? cleanSlug : null,
              ));
            },
            style: FilledButton.styleFrom(backgroundColor: s.accent),
            child: const Text("Save",
                style: TextStyle(color: Color(0xFF161117), fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    ),
  );
}

// ── settings: theme + badge ───────────────────────────────────────────

class SettingsResult {
  final String? themeId;
  final String? badge;
  const SettingsResult({this.themeId, this.badge});
}

Future<SettingsResult?> showSettingsDialog(
  BuildContext context, {
  required String currentTheme,
  required bool loggedIn,
  required String currentBadge,
}) {
  final s = context.sypher;
  final badgeCtl = TextEditingController(text: currentBadge);
  String themeId = currentTheme;
  return showDialog<SettingsResult>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setLocal) => AlertDialog(
        title: const Text("Settings"),
        content: SizedBox(
          width: 380,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text("THEME",
                    style: TextStyle(
                        color: s.faint, fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final e in sypherThemes.entries)
                      InkWell(
                        onTap: () => setLocal(() => themeId = e.key),
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          width: 110,
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: themeId == e.key
                                ? e.value.accent.withValues(alpha: 0.15)
                                : s.surface3,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: themeId == e.key ? e.value.accent : s.border),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  for (final c in [e.value.bg, e.value.surface, e.value.accent])
                                    Container(
                                      width: 14,
                                      height: 14,
                                      margin: const EdgeInsets.only(right: 3),
                                      decoration: BoxDecoration(
                                        color: c,
                                        shape: BoxShape.circle,
                                        border: Border.all(color: e.value.border.withValues(alpha: 0.8)),
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Text(_themeName(e.key),
                                  style: TextStyle(
                                      color: themeId == e.key ? e.value.accent : s.muted,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600)),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
                if (loggedIn) ...[
                  const SizedBox(height: 18),
                  Text("YOUR BADGE",
                      style: TextStyle(
                          color: s.faint, fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
                  const SizedBox(height: 8),
                  TextField(
                    controller: badgeCtl,
                    maxLength: 24,
                    decoration: const InputDecoration(hintText: "e.g. DEV, Founder, OG"),
                  ),
                ],
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text("Cancel", style: TextStyle(color: s.muted)),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(ctx,
                  SettingsResult(themeId: themeId, badge: loggedIn ? badgeCtl.text.trim() : null));
            },
            style: FilledButton.styleFrom(backgroundColor: s.accent),
            child: const Text("Apply",
                style: TextStyle(color: Color(0xFF161117), fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    ),
  );
}

String _themeName(String id) {
  switch (id) {
    case "ocean": return "Ocean";
    case "mint": return "Mint";
    case "sakura": return "Sakura";
    case "amoled": return "AMOLED";
    case "paper": return "Paper";
    default: return "Ember";
  }
}

// ── browse public servers ─────────────────────────────────────────────

Future<void> showBrowseServersSheet(
  BuildContext context, {
  required List<dynamic> servers,
  required bool Function(String id) isJoined,
  required Future<void> Function(Map<String, dynamic> server) onOpen,
}) {
  final s = context.sypher;
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.7,
      maxChildSize: 0.92,
      builder: (ctx, scroll) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 10),
            child: Text("Public servers",
                style: TextStyle(color: s.text, fontSize: 17, fontWeight: FontWeight.w700)),
          ),
          if (servers.isEmpty)
            Padding(
              padding: const EdgeInsets.all(32),
              child: Text("No public servers yet — create one and pick 'Public'.",
                  textAlign: TextAlign.center, style: TextStyle(color: s.faint, fontSize: 13)),
            )
          else
            Expanded(
              child: ListView.builder(
                controller: scroll,
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                itemCount: servers.length,
                itemBuilder: (ctx, i) {
                  final sv = servers[i];
                  final id = sv["id"] as String;
                  final joined = isJoined(id);
                  return Card(
                    child: ListTile(
                      leading: Container(
                        width: 36,
                        height: 36,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: hashSolid(id),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(initials(sv["name"] as String? ?? "?"),
                            style:
                                const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
                      ),
                      title: Text(sv["name"] as String? ?? "?",
                          style: TextStyle(color: s.text, fontWeight: FontWeight.w600, fontSize: 14)),
                      subtitle: Text(sv["description"] as String? ?? "",
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: s.muted, fontSize: 12)),
                      trailing: joined
                          ? Text("Joined",
                              style: TextStyle(
                                  color: s.online, fontSize: 12, fontWeight: FontWeight.w600))
                          : FilledButton(
                              onPressed: () {
                                Navigator.pop(ctx);
                                onOpen(sv);
                              },
                              style: FilledButton.styleFrom(backgroundColor: s.accent),
                              child: const Text("Open",
                                  style: TextStyle(
                                      color: Color(0xFF161117), fontSize: 12, fontWeight: FontWeight.w700)),
                            ),
                      onTap: joined
                          ? null
                          : () {
                              Navigator.pop(ctx);
                              onOpen(sv);
                            },
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    ),
  );
}
