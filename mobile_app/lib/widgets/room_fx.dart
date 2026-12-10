import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';

/// Quick reactions for a room: tap one and it floats up on everyone's screen.
class HypeBar extends StatefulWidget {
  final AppState app;
  final int roomId;
  final VoidCallback onPoll;
  const HypeBar({super.key, required this.app, required this.roomId, required this.onPoll});

  @override
  State<HypeBar> createState() => _HypeBarState();
}

class _HypeBarState extends State<HypeBar> {
  static const _emojis = ['🔥', '❤️', '😂', '👏', '🎉', '💯'];
  StreamSubscription? _sub;
  final _random = Random();

  @override
  void initState() {
    super.initState();
    _sub = widget.app.hypes.listen((h) {
      if (h.roomId == widget.roomId) _float(h.emoji);
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  void _float(String emoji) {
    if (!mounted || MediaQuery.disableAnimationsOf(context)) return;
    final box = context.findRenderObject() as RenderBox?;
    final overlay = Overlay.of(context, rootOverlay: true);
    if (box == null || !box.attached) return;
    final origin = box.localToGlobal(Offset.zero);
    // Rooms kept alive off screen must not paint over the one in view.
    final screenWidth = MediaQuery.sizeOf(context).width;
    if (origin.dx < 0 || origin.dx >= screenWidth) return;
    final left = origin.dx + 20 + _random.nextDouble() * (box.size.width - 80).clamp(1, double.infinity);
    late final OverlayEntry entry;
    entry = OverlayEntry(
      builder: (_) => TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: const Duration(milliseconds: 1500),
        curve: Curves.easeOut,
        onEnd: () => entry.remove(),
        builder: (_, t, _) => Positioned(
          left: left,
          top: origin.dy - 20 - t * 190,
          child: IgnorePointer(
            child: Opacity(
              opacity: (1 - t).clamp(0, 1),
              child: Text(emoji, style: TextStyle(fontSize: 22 + 12 * t, decoration: TextDecoration.none)),
            ),
          ),
        ),
      ),
    );
    overlay.insert(entry);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    Widget pill(Widget child, VoidCallback onTap) => Padding(
          padding: const EdgeInsets.only(left: 6),
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(999),
            child: Container(
              height: 30,
              padding: const EdgeInsets.symmetric(horizontal: 9),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: pal.capsule, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
              child: child,
            ),
          ),
        );
    return Padding(
      padding: const EdgeInsets.only(bottom: 5),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        reverse: true,
        child: Row(
          children: [
            pill(Text('📊 Poll', style: TextStyle(color: pal.ink, fontSize: 12, fontWeight: FontWeight.w800)), widget.onPoll),
            for (final e in _emojis) pill(Text(e, style: const TextStyle(fontSize: 15)), () => widget.app.sendHype(widget.roomId, e)),
          ],
        ),
      ),
    );
  }
}
