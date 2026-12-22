import 'dart:async';
import 'package:flutter/material.dart';
import '../core/theme.dart';

/// Rose-red of the main action buttons (follow, repost, send gift, share).
const kActionColor = Color(0xFFFF2D55);

/// The big "it worked" card: pops in over the page and closes itself.
Future<void> showDoneCard(BuildContext context, {required Widget icon, required String title, String sub = ''}) {
  return showDialog<void>(
    context: context,
    useRootNavigator: true,
    barrierColor: Colors.black26,
    builder: (_) => _DoneCard(icon: icon, title: title, sub: sub),
  );
}

class _DoneCard extends StatefulWidget {
  final Widget icon;
  final String title, sub;
  const _DoneCard({required this.icon, required this.title, required this.sub});

  @override
  State<_DoneCard> createState() => _DoneCardState();
}

class _DoneCardState extends State<_DoneCard> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(milliseconds: 1500), () {
      if (mounted && (ModalRoute.of(context)?.isCurrent ?? false)) Navigator.of(context).pop();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Center(
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0.6, end: 1),
        duration: const Duration(milliseconds: 450),
        curve: Curves.elasticOut,
        builder: (_, v, child) => Transform.scale(scale: v, child: child),
        child: Material(
          color: pal.card,
          borderRadius: BorderRadius.circular(26),
          elevation: 12,
          child: SizedBox(
            width: 230,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(18, 24, 18, 22),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  width: 92,
                  height: 92,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(shape: BoxShape.circle, color: kActionColor.withValues(alpha: 0.12)),
                  child: widget.icon,
                ),
                const SizedBox(height: 14),
                Text(widget.title, textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontSize: 18, fontWeight: FontWeight.w900)),
                if (widget.sub.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(widget.sub, textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 13)),
                ],
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
