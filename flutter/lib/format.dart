/// Formatting + identity-color helpers — a direct port of the web app's
/// src/lib/format.ts, so every person gets the SAME color on web and Flutter.
library;

import "dart:math" as math;
import "dart:ui";

// Murmur-style finalizer: spreads tiny input differences (e.g. "u:1" vs
// "u:2") across the whole output range so consecutive ids get very different
// colors instead of near-identical hues.
int _mix32(int h) {
  h ^= h >>> 16;
  h = (h * 0x85ebca6b) & 0xFFFFFFFF;
  h ^= h >>> 13;
  h = (h * 0xc2b2ae35) & 0xFFFFFFFF;
  h ^= h >>> 16;
  return h & 0xFFFFFFFF;
}

int _seed(String s) {
  var h = 0;
  for (final c in s.codeUnits) {
    h = (h * 31 + c) & 0xFFFFFFFF;
  }
  return h;
}

// HSL -> RGB (matches the web's `hsl(hue 58% 62%)` names).
Color _hsl(double h, double s, double l) {
  final c = (1 - (2 * l - 1).abs()) * s;
  final x = c * (1 - (((h / 60) % 2) - 1).abs());
  final m = l - c / 2;
  double r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return Color.fromARGB(255, ((r + m) * 255).round(), ((g + m) * 255).round(), ((b + m) * 255).round());
}

/// Stable per-identity name color. Keyed on the SENDER ID (guest uuid or
/// "u:<id>"), not the display name — every anon is named "Anon".
Color hashColor(String seed) {
  final hue = _mix32(_seed(seed)) % 360;
  return _hsl(hue.toDouble(), 0.58, 0.62);
}

// Flat avatar palette — solid fills, no gradients (same 12 colors as the web).
const List<String> _avatarColors = [
  "#f97316", "#f59e0b", "#fb7185", "#e879f9", "#8b5cf6", "#6366f1",
  "#22d3ee", "#34d399", "#facc15", "#fb923c", "#f43f5e", "#14b8a6",
];

Color _hex(String s) => Color(int.parse(s.substring(1), radix: 16) | 0xFF000000);

/// Stable avatar fill per sender id (see hashColor).
Color hashSolid(String seed) => _hex(_avatarColors[_mix32(_seed(seed)) % _avatarColors.length]);

/// "AD" / "An" style initials — same rules as the web.
String initials(String name) {
  final parts = name.trim().split(RegExp(r"\s+")).where((p) => p.isNotEmpty).toList();
  if (parts.isEmpty) return "?";
  if (parts.length == 1) return parts.first.substring(0, math.min(2, parts.first.length)).toUpperCase();
  return (parts.first[0] + parts.last[0]).toUpperCase();
}

/// "Today at 3:04 PM" / "Yesterday at 9:12 AM" / "Aug 4 at 5:00 PM".
String discordTime(String iso) {
  final d = DateTime.tryParse(iso)?.toLocal();
  if (d == null) return "";
  final now = DateTime.now();
  final time = _time12(d);
  bool same(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;
  if (same(d, now)) return "Today at $time";
  if (same(d, now.subtract(const Duration(days: 1)))) return "Yesterday at $time";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  final date = "${months[d.month - 1]} ${d.day}";
  final withYear = d.year != now.year ? ", ${d.year}" : "";
  return "$date$withYear at $time";
}

String _time12(DateTime d) {
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  final m = d.minute.toString().padLeft(2, "0");
  final ap = d.hour < 12 ? "AM" : "PM";
  return "$h:$m $ap";
}

/// Parse a cooldown-seconds value; "0" stays 0 (no cooldown), only empty or
/// non-numeric falls back to [dflt] — same as the web clampCooldown.
int clampCooldown(dynamic v, [int dflt = 5]) {
  final s = v == null ? "" : v.toString().trim();
  if (s.isEmpty) return dflt;
  final n = int.tryParse(s);
  if (n == null) return dflt;
  return n.clamp(0, 120);
}

String formatBytes(num n) {
  if (n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  var i = 0;
  var v = n.toDouble();
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  final text = (v >= 100 || i == 0) ? v.round().toString() : v.toStringAsFixed(1);
  return "$text ${units[i]}";
}
