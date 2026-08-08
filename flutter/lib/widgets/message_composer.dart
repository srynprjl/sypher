/// Message composer — mirrors the web MessageInput: "sending as" toggle, reply
/// chip, emoji picker, cooldown countdown and the accent send button.
library;

import "package:flutter/material.dart";
import "package:emoji_picker_flutter/emoji_picker_flutter.dart";

import "../sypher_theme.dart";

class MessageComposer extends StatefulWidget {
  final int channelId;
  final int cooldown; // seconds between sends
  final bool enabled;
  final String displayName; // account username or self-set name
  final bool anon;
  final ValueChanged<bool> onAnonChanged;
  final ValueChanged<String> onSetName;
  final Map<String, dynamic>? replyTo;
  final VoidCallback onClearReply;
  final Future<void> Function(String content) onSend;
  final String? error;

  const MessageComposer({
    super.key,
    required this.channelId,
    this.cooldown = 5,
    this.enabled = true,
    this.displayName = "",
    this.anon = true,
    required this.onAnonChanged,
    required this.onSetName,
    this.replyTo,
    required this.onClearReply,
    required this.onSend,
    this.error,
  });

  @override
  State<MessageComposer> createState() => _MessageComposerState();
}

class _MessageComposerState extends State<MessageComposer> {
  final _text = TextEditingController();
  int _wait = 0; // cooldown seconds remaining
  bool _sending = false;

  @override
  void didUpdateWidget(MessageComposer old) {
    super.didUpdateWidget(old);
    // cooldown resets when the channel changes
    if (old.channelId != widget.channelId) _wait = 0;
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final content = _text.text.trim();
    if (content.isEmpty || _sending || _wait > 0 || !widget.enabled) return;
    if (!widget.anon && widget.displayName.trim().isEmpty) {
      _promptName();
      return;
    }
    setState(() => _sending = true);
    try {
      await widget.onSend(content);
      _text.clear();
      _startCooldown();
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _startCooldown() {
    setState(() => _wait = widget.cooldown);
    if (_wait <= 0) return;
    Future.doWhile(() async {
      await Future.delayed(const Duration(seconds: 1));
      if (!mounted) return false;
      setState(() => _wait = _wait - 1);
      return _wait > 0;
    });
  }

  Future<void> _promptName() async {
    final s = context.sypher;
    final controller = TextEditingController(text: widget.displayName);
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text("What should people call you?"),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 32,
          decoration: const InputDecoration(hintText: "Your name"),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, ""),
            child: Text("Stay Anon", style: TextStyle(color: s.muted)),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, controller.text.trim()),
            child: const Text("Use this name"),
          ),
        ],
      ),
    );
    if (name == null || name.isEmpty) {
      widget.onAnonChanged(true);
    } else {
      widget.onSetName(name);
      widget.onAnonChanged(false);
    }
  }

  void _openEmojiPicker() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: SizedBox(
          height: 320,
          child: EmojiPicker(
            onEmojiSelected: (_, emoji) {
              _text.text += emoji.emoji;
              _text.selection = TextSelection.collapsed(offset: _text.text.length);
            },
            config: const Config(
              height: 280,
              checkPlatformCompatibility: true,
              skinToneConfig: SkinToneConfig(enabled: false),
              emojiViewConfig: EmojiViewConfig(
                columns: 8,
                recentsLimit: 16,
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = context.sypher;
    final reply = widget.replyTo;
    final disabled = !widget.enabled || _wait > 0;

    return Container(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 12),
      color: s.bg,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // ── compose settings row ──
          Row(
            children: [
              InkWell(
                onTap: () => widget.onAnonChanged(!widget.anon),
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: widget.anon ? s.surface2 : s.accent.withValues(alpha: 0.18),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(widget.anon ? Icons.person_off_outlined : Icons.person_outline,
                          size: 14, color: widget.anon ? s.text : s.accent),
                      const SizedBox(width: 5),
                      Text(
                        widget.anon ? "Sending as Anon" : "As ${widget.displayName.isEmpty ? "?" : widget.displayName}",
                        style: TextStyle(
                            color: widget.anon ? s.muted : s.accent,
                            fontSize: 11.5,
                            fontWeight: FontWeight.w500),
                      ),
                    ],
                  ),
                ),
              ),
              if (!widget.anon && widget.displayName.isEmpty) ...[
                const SizedBox(width: 6),
                InkWell(
                  onTap: _promptName,
                  child: Text("set name",
                      style: TextStyle(color: s.muted, fontSize: 11.5, decoration: TextDecoration.underline)),
                ),
              ],
              const Spacer(),
              Text("${_text.text.length}/4000",
                  style: TextStyle(
                      color: _text.text.length > 3800 ? s.warn : s.faint, fontSize: 10.5)),
              if (_wait > 0) ...[
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: s.warn.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text("⏳ ${_wait}s",
                      style: TextStyle(color: s.warn, fontSize: 11, fontWeight: FontWeight.w700)),
                ),
              ],
              if (widget.error != null) ...[
                const SizedBox(width: 8),
                Flexible(
                  child: Text(widget.error!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: s.danger, fontSize: 11, fontWeight: FontWeight.w600)),
                ),
              ],
            ],
          ),

          // ── reply chip ──
          if (reply != null)
            Container(
              margin: const EdgeInsets.only(bottom: 4),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: s.surface2,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: s.border.withValues(alpha: 0.6)),
              ),
              child: Row(
                children: [
                  Icon(Icons.reply, size: 13, color: s.accent),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      "Replying to ${reply["display_name"] ?? "someone"}: ${reply["content"] ?? ""}",
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: s.muted, fontSize: 11.5),
                    ),
                  ),
                  IconButton(
                    onPressed: widget.onClearReply,
                    icon: const Icon(Icons.close, size: 14),
                    color: s.faint,
                    visualDensity: VisualDensity.compact,
                    tooltip: "Clear reply",
                  ),
                ],
              ),
            ),

          // ── input box ──
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(
              color: s.surface3,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                  color: disabled ? s.border : s.accent.withValues(alpha: 0.5), width: 1),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                // attach (image/files — follow-up)
                IconButton(
                  onPressed: () => _comingSoon("Image & file uploads"),
                  icon: const Icon(Icons.image_outlined, size: 20),
                  color: s.faint,
                  tooltip: "Attach a file or image",
                  visualDensity: VisualDensity.compact,
                ),
                Expanded(
                  child: TextField(
                    controller: _text,
                    minLines: 1,
                    maxLines: 5,
                    maxLength: 4000,
                    enabled: !disabled,
                    style: TextStyle(color: s.text, fontSize: 13.5),
                    decoration: InputDecoration(
                      hintText: widget.channelId == 0 ? "Pick a channel…" : "Message…",
                      counterText: "",
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      filled: false,
                    ),
                    onChanged: (_) => setState(() {}),
                    onSubmitted: (_) => _send(),
                  ),
                ),
                // voice (follow-up)
                IconButton(
                  onPressed: () => _comingSoon("Voice notes"),
                  icon: const Icon(Icons.mic_none, size: 20),
                  color: s.faint,
                  tooltip: "Record a voice note",
                  visualDensity: VisualDensity.compact,
                ),
                // emoji
                IconButton(
                  onPressed: _openEmojiPicker,
                  icon: const Icon(Icons.emoji_emotions_outlined, size: 20),
                  color: s.faint,
                  tooltip: "Emoji",
                  visualDensity: VisualDensity.compact,
                ),
                // send
                InkWell(
                  onTap: _send,
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    width: 32,
                    height: 32,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: _text.text.trim().isEmpty ? s.accent.withValues(alpha: 0.35) : s.accent,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: _sending
                        ? const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(
                                strokeWidth: 2, color: Color(0xFF161117)),
                          )
                        : const Icon(Icons.send, size: 15, color: Color(0xFF161117)),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _comingSoon(String what) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text("$what land in a follow-up — the API is already ready.")),
    );
  }
}
