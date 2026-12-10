import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';

/// Slides a new-DM notice in at the top of the screen without leaving the current view.
class DmBannerHost extends StatefulWidget {
  final AppState app;
  final GlobalKey<NavigatorState> navigatorKey;
  final Widget child;
  const DmBannerHost({super.key, required this.app, required this.navigatorKey, required this.child});

  @override
  State<DmBannerHost> createState() => _DmBannerHostState();
}

class _DmBannerHostState extends State<DmBannerHost> {
  StreamSubscription? _sub;
  Timer? _hide;
  DmNotice? _notice;
  bool _visible = false;

  @override
  void initState() {
    super.initState();
    _sub = widget.app.dmNotices.listen((n) {
      _hide?.cancel();
      _hide = Timer(const Duration(seconds: 5), _dismiss);
      setState(() {
        _notice = n;
        _visible = true;
      });
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    _hide?.cancel();
    super.dispose();
  }

  void _dismiss() {
    if (mounted) setState(() => _visible = false);
  }

  Future<void> _reply() async {
    final n = _notice;
    if (n == null) return;
    _dismiss();
    widget.navigatorKey.currentState?.popUntil((r) => r.isFirst);
    await widget.app.openDmWith(n.fromId);
  }

  @override
  Widget build(BuildContext context) {
    final n = _notice;
    return Stack(
      children: [
        widget.child,
        if (n != null)
          Positioned(
            left: 10,
            right: 10,
            top: MediaQuery.paddingOf(context).top + 6,
            child: IgnorePointer(
              ignoring: !_visible,
              child: AnimatedSlide(
                offset: _visible ? Offset.zero : const Offset(0, -2.5),
                duration: const Duration(milliseconds: 260),
                curve: Curves.easeOutCubic,
                child: AnimatedOpacity(
                  opacity: _visible ? 1 : 0,
                  duration: const Duration(milliseconds: 200),
                  child: Material(
                    color: const Color(0xF2172033),
                    borderRadius: BorderRadius.circular(18),
                    elevation: 8,
                    child: InkWell(
                      borderRadius: BorderRadius.circular(18),
                      onTap: _reply,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
                        child: Row(
                          children: [
                            CircleAvatar(
                              radius: 17,
                              backgroundColor: const Color(0xFF3B8FD4),
                              child: Text(
                                n.from.isEmpty ? '✉' : n.from[0].toUpperCase(),
                                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('@${n.from}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13)),
                                  Text(n.text, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white70, fontSize: 12.5)),
                                ],
                              ),
                            ),
                            TextButton(onPressed: _reply, child: const Text('Reply', style: TextStyle(color: Color(0xFFFFB074), fontWeight: FontWeight.w900))),
                            IconButton(onPressed: _dismiss, icon: const Icon(Icons.close_rounded, color: Colors.white54, size: 18)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
