import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'mig_icons.dart';
import 'mig_widgets.dart';
import 'photo_tools.dart';
import 'beam_screen.dart';

/// Horizontal rail of friends' 24-hour stories, with "Add story" first.
class StoryRail extends StatefulWidget {
  final AppState app;
  const StoryRail({super.key, required this.app});

  @override
  State<StoryRail> createState() => _StoryRailState();
}

class _StoryRailState extends State<StoryRail> {
  List<Map<String, dynamic>> _groups = const [];
  StreamSubscription? _sub;

  @override
  void initState() {
    super.initState();
    _load();
    _sub = widget.app.storyPosted.listen((_) => _load());
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/stories');
      final list = ((res['groups'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      if (mounted) setState(() => _groups = list);
    } catch (_) {}
  }

  Future<void> _compose() async {
    final posted = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: MigPalette.of(context).card,
      builder: (_) => _StoryComposer(app: widget.app),
    );
    if (posted == true) await _load();
  }

  Future<void> _view(int index) async {
    await Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(
      fullscreenDialog: true,
      builder: (_) => _StoryViewer(app: widget.app, groups: _groups, start: index),
    ));
    await _load();
  }

  Future<void> _radar() async {
    await Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => BeamScreen(app: widget.app)));
  }

  Widget _bubble(MigPalette pal, {required Widget child, required String label, required bool unseen, required VoidCallback onTap}) {
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: GestureDetector(
        onTap: onTap,
        child: SizedBox(
          width: 62,
          child: Column(
            children: [
              Container(
                width: 58,
                height: 58,
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: unseen ? const LinearGradient(colors: [Color(0xFF8B5CF6), Color(0xFF38BDF8), Color(0xFFF97316)]) : null,
                  color: unseen ? null : pal.border,
                ),
                child: Container(
                  decoration: BoxDecoration(shape: BoxShape.circle, color: pal.card),
                  alignment: Alignment.center,
                  child: child,
                ),
              ),
              const SizedBox(height: 4),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: pal.muted)),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final me = widget.app.me;
    // Two big cards lead the feed; friends' stories sit in their own row underneath.
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _HeroCard(
                title: 'Add story',
                subtitle: 'Share your moment',
                colors: const [Color(0xFF7C3AED), Color(0xFFDB2777), Color(0xFFF97316)],
                onTap: _compose,
                art: (t) => _StoryArt(t: t, avatar: MigAvatar(avatar: me?.avatar ?? const {}, name: me?.username ?? '', size: 34)),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _HeroCard(
                title: 'BuzzBeam',
                subtitle: 'Who is near you?',
                colors: const [Color(0xFF065F6E), Color(0xFF0F766E), Color(0xFF0284C7)],
                onTap: _radar,
                art: (t) => SizedBox(
                  width: 40,
                  height: 40,
                  child: CustomPaint(painter: _ScopePainter(t), child: const Center(child: MigIcon('radar', color: Colors.white, size: 17))),
                ),
              ),
            ),
          ],
        ),
        if (_groups.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: SizedBox(
              height: 80,
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: [
                  for (var i = 0; i < _groups.length; i++)
                    _bubble(
                      pal,
                      label: _groups[i]['mine'] == true ? 'Your story' : '${_groups[i]['username']}',
                      unseen: (_groups[i]['unseen'] ?? 0) > 0,
                      onTap: () => _view(i),
                      child: MigAvatar(
                        avatar: _groups[i]['avatar'] is Map ? Map<String, dynamic>.from(_groups[i]['avatar'] as Map) : const {},
                        name: '${_groups[i]['username']}',
                        size: 44,
                      ),
                    ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// A large moving gradient card. [art] is drawn with a 0..1 clock.
class _HeroCard extends StatefulWidget {
  final String title, subtitle;
  final List<Color> colors;
  final VoidCallback onTap;
  final Widget Function(double t) art;
  const _HeroCard({required this.title, required this.subtitle, required this.colors, required this.onTap, required this.art});

  @override
  State<_HeroCard> createState() => _HeroCardState();
}

class _HeroCardState extends State<_HeroCard> with SingleTickerProviderStateMixin {
  late final AnimationController _clock = AnimationController(vsync: this, duration: const Duration(milliseconds: 4800));
  bool _down = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _clock.stop();
    } else if (!_clock.isAnimating) {
      _clock.repeat();
    }
  }

  @override
  void dispose() {
    _clock.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    const shadow = [Shadow(color: Color(0x66000000), blurRadius: 4, offset: Offset(0, 1))];
    return GestureDetector(
      onTap: widget.onTap,
      onTapDown: (_) => setState(() => _down = true),
      onTapUp: (_) => setState(() => _down = false),
      onTapCancel: () => setState(() => _down = false),
      child: AnimatedScale(
        scale: _down ? 0.96 : 1,
        duration: const Duration(milliseconds: 120),
        child: RepaintBoundary(
          child: AnimatedBuilder(
            animation: _clock,
            builder: (context, _) {
              final t = _clock.value;
              final drift = math.sin(t * 2 * math.pi);
              // A streak of light crosses the card at the end of each loop.
              final shine = t < 0.65 ? -2.5 : -2.5 + (t - 0.65) / 0.35 * 5;
              return Container(
                height: 66,
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(22),
                  gradient: LinearGradient(begin: Alignment(-1 + drift * 0.6, -1), end: Alignment(1, 1 - drift * 0.6), colors: widget.colors),
                  boxShadow: [BoxShadow(color: widget.colors[1].withValues(alpha: 0.4), blurRadius: 10, offset: const Offset(0, 4))],
                ),
                foregroundDecoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(22),
                  gradient: LinearGradient(
                    begin: Alignment(shine - 0.5, -0.3),
                    end: Alignment(shine + 0.5, 0.3),
                    colors: const [Color(0x00FFFFFF), Color(0x40FFFFFF), Color(0x00FFFFFF)],
                  ),
                ),
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: Row(
                  children: [
                    widget.art(t),
                    const SizedBox(width: 10),
                    Expanded(child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(widget.title, maxLines: 1, style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w900, shadows: shadow)),
                        Text(widget.subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w700, shadows: shadow)),
                      ],
                    )),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _StoryArt extends StatelessWidget {
  final double t;
  final Widget avatar;
  const _StoryArt({required this.t, required this.avatar});

  @override
  Widget build(BuildContext context) {
    final pulse = (t * 2) % 1;
    return SizedBox(
      width: 46,
      height: 40,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Container(
            width: 40,
            height: 40,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: const Color(0x33FFFFFF),
              border: Border.all(color: Colors.white, width: 2),
              boxShadow: [BoxShadow(color: Colors.white.withValues(alpha: 0.6 * (1 - pulse)), spreadRadius: 7 * pulse)],
            ),
            child: ClipOval(child: avatar),
          ),
          Positioned(
            left: 27,
            top: 23,
            child: Container(
              width: 18,
              height: 18,
              decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.white),
              child: const Icon(Icons.add_rounded, size: 15, color: Color(0xFFDB2777)),
            ),
          ),
        ],
      ),
    );
  }
}

/// Radar: a sweeping beam and rings that ping outwards.
class _ScopePainter extends CustomPainter {
  final double t;
  const _ScopePainter(this.t);

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2;
    canvas.drawCircle(c, r, Paint()..color = const Color(0x59021423));
    canvas.drawCircle(c, r, Paint()..style = PaintingStyle.stroke..strokeWidth = 1.5..color = const Color(0x8C99F6E4));
    for (var i = 0; i < 3; i++) {
      final k = (t * 2 + i / 3) % 1;
      canvas.drawCircle(c, r * (0.4 + 1.5 * k), Paint()..style = PaintingStyle.stroke..strokeWidth = 2..color = const Color(0xFF5EEAD4).withValues(alpha: 1 - k));
    }
    final angle = t * 4 * math.pi;
    canvas.save();
    canvas.translate(c.dx, c.dy);
    canvas.rotate(angle);
    final rect = Rect.fromCircle(center: Offset.zero, radius: r);
    canvas.drawArc(rect, 0, math.pi / 2, true, Paint()..shader = const SweepGradient(endAngle: math.pi / 2, colors: [Color(0x005EEAD4), Color(0xE65EEAD4)]).createShader(rect));
    canvas.restore();
  }

  @override
  bool shouldRepaint(_ScopePainter old) => old.t != t;
}

class _StoryComposer extends StatefulWidget {
  final AppState app;
  const _StoryComposer({required this.app});

  @override
  State<_StoryComposer> createState() => _StoryComposerState();
}

class _StoryComposerState extends State<_StoryComposer> {
  final _ctrl = TextEditingController();
  String _photo = '';
  String _error = '';
  bool _busy = false;
  bool _locating = false;
  (double, double)? _spot;
  final _place = TextEditingController();

  @override
  void dispose() {
    _ctrl.dispose();
    _place.dispose();
    super.dispose();
  }

  Future<void> _share() async {
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await widget.app.api.post('/stories', {
        'text': _ctrl.text.trim(),
        'imageUrl': _photo,
        if (_spot != null) ...{'lat': _spot!.$1, 'lng': _spot!.$2, 'place': _place.text.trim()},
      });
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.toString();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, MediaQuery.viewInsetsOf(context).bottom + 16),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('New story · friends see it for 24 hours', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              if (_photo.isNotEmpty) MigPhoto(app: widget.app, url: _photo, maxHeight: 180),
              TextField(controller: _ctrl, maxLength: 200, maxLines: 3, minLines: 1, decoration: const InputDecoration(hintText: 'Say something…')),
              TextButton.icon(
                onPressed: _locating
                    ? null
                    : () async {
                        if (_spot != null) return setState(() => _spot = null);
                        setState(() => _locating = true);
                        final spot = await myPosition();
                        if (!mounted) return;
                        setState(() {
                          _locating = false;
                          _spot = spot;
                          _error = spot == null ? 'Could not get your location' : '';
                        });
                      },
                icon: const MigIcon('pin', size: 18),
                label: Text(_locating ? 'Finding you…' : _spot == null ? 'Add my location' : 'Location added (about 1 km) · remove'),
              ),
              if (_spot != null) TextField(controller: _place, maxLength: 40, decoration: const InputDecoration(hintText: 'Name this place (optional)')),
              if (_error.isNotEmpty) Text(_error, style: const TextStyle(color: Color(0xFFEF4444), fontSize: 12.5)),
              Row(
                children: [
                  TextButton.icon(
                    onPressed: () async {
                      final url = await snapAndUploadPhoto(context, widget.app);
                      if (url != null && mounted) setState(() => _photo = url);
                    },
                    icon: const MigIcon('camera', size: 18),
                    label: const Text('Camera'),
                  ),
                  const Spacer(),
                  FilledButton(onPressed: _busy ? null : _share, child: Text(_busy ? '…' : 'Share story')),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StoryViewer extends StatefulWidget {
  final AppState app;
  final List<Map<String, dynamic>> groups;
  final int start;
  const _StoryViewer({required this.app, required this.groups, required this.start});

  @override
  State<_StoryViewer> createState() => _StoryViewerState();
}

class _StoryViewerState extends State<_StoryViewer> with SingleTickerProviderStateMixin {
  late final AnimationController _timer = AnimationController(vsync: this, duration: const Duration(seconds: 6))
    ..addStatusListener((s) {
      if (s == AnimationStatus.completed) _step(1);
    });
  late int _g = widget.start;
  late int _i;

  List get _stories => widget.groups[_g]['stories'] as List;
  Map get _story => _stories[_i] as Map;

  @override
  void initState() {
    super.initState();
    final first = _stories.indexWhere((s) => (s as Map)['viewed'] != true);
    _i = first < 0 ? 0 : first;
    _show();
  }

  @override
  void dispose() {
    _timer.dispose();
    super.dispose();
  }

  void _show() {
    _timer.forward(from: 0);
    if (_story['viewed'] != true) {
      _story['viewed'] = true;
      widget.app.api.post('/stories/${_story['id']}/view').catchError((_) => <String, dynamic>{});
    }
  }

  void _step(int d) {
    var g = _g;
    var i = _i + d;
    if (i >= _stories.length) {
      g++;
      i = 0;
    }
    if (i < 0) {
      if (g > 0) g--;
      i = 0;
    }
    if (g >= widget.groups.length) {
      Navigator.pop(context);
      return;
    }
    setState(() {
      _g = g;
      _i = i;
    });
    _show();
  }

  Future<void> _delete() async {
    _timer.stop();
    try {
      await widget.app.api.delete('/stories/${_story['id']}');
      if (mounted) Navigator.pop(context);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
      _timer.forward();
    }
  }

  @override
  Widget build(BuildContext context) {
    final group = widget.groups[_g];
    final image = (_story['imageUrl'] ?? '').toString();
    final text = (_story['text'] ?? '').toString();
    return Scaffold(
      backgroundColor: const Color(0xFF070B14),
      body: SafeArea(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapUp: (d) => _step(d.globalPosition.dx < MediaQuery.sizeOf(context).width / 3 ? -1 : 1),
          onLongPressStart: (_) => _timer.stop(),
          onLongPressEnd: (_) => _timer.forward(),
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Column(
              children: [
                Row(
                  children: [
                    for (var n = 0; n < _stories.length; n++)
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 2),
                          child: AnimatedBuilder(
                            animation: _timer,
                            builder: (_, _) => LinearProgressIndicator(
                              value: n < _i ? 1 : (n == _i ? _timer.value : 0),
                              minHeight: 3,
                              color: Colors.white,
                              backgroundColor: Colors.white24,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
                Row(
                  children: [
                    Expanded(child: Text('${group['username']}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800))),
                    IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.close_rounded, color: Colors.white)),
                  ],
                ),
                if (_story['lat'] != null || '${_story['place'] ?? ''}'.isNotEmpty)
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const MigIcon('pin', size: 15, color: Colors.white70),
                      const SizedBox(width: 5),
                      Text('${_story['place'] ?? ''}'.isEmpty ? 'Shared a location' : '${_story['place']}', style: const TextStyle(color: Colors.white70, fontSize: 12)),
                    ],
                  ),
                Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (image.isNotEmpty) Flexible(child: Image.network(photoUrl(widget.app, image), fit: BoxFit.contain)),
                      if (text.isNotEmpty)
                        Container(
                          width: double.infinity,
                          margin: const EdgeInsets.only(top: 12),
                          padding: EdgeInsets.symmetric(horizontal: 20, vertical: image.isEmpty ? 44 : 8),
                          decoration: image.isEmpty
                              ? BoxDecoration(borderRadius: BorderRadius.circular(22), gradient: const LinearGradient(colors: [Color(0xFF6D28D9), Color(0xFF0369A1)]))
                              : null,
                          child: Text(text, textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: image.isEmpty ? 23 : 15)),
                        ),
                    ],
                  ),
                ),
                if (group['mine'] == true)
                  Row(
                    children: [
                      const MigIcon('eye', size: 16, color: Colors.white70),
                      const SizedBox(width: 5),
                      Text('${_story['views'] ?? 0}', style: const TextStyle(color: Colors.white70)),
                      const Spacer(),
                      TextButton(onPressed: _delete, child: const Text('Delete', style: TextStyle(color: Color(0xFFFCA5A5)))),
                    ],
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
