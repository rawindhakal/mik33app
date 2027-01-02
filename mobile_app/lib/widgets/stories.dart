import 'safety_sheets.dart';
import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../screens/live_screen.dart';
import '../screens/story_studio.dart';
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
  StreamSubscription? _liveSub;
  List<Map<String, dynamic>> _lives = const [];

  @override
  void initState() {
    super.initState();
    _load();
    _sub = widget.app.storyPosted.listen((_) => _load());
    _liveSub = widget.app.liveChanged.listen((_) => _loadLives());
    _loadLives();
  }

  @override
  void dispose() {
    _sub?.cancel();
    _liveSub?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/stories');
      final list = ((res['groups'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      if (mounted) setState(() => _groups = list);
    } catch (_) {}
  }

  Future<void> _loadLives() async {
    final r = await widget.app.liveEmit('live:list');
    final list = r['lives'];
    if (list is List && mounted) setState(() => _lives = list.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList());
  }

  Future<void> _compose() async {
    if (await StoryStudio.open(context, widget.app) == true) await _load();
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
    Widget avatarOf(Map<String, dynamic> g) => MigAvatar(avatar: g['avatar'] is Map ? Map<String, dynamic>.from(g['avatar'] as Map) : const {}, name: '${g['username']}', size: 44);
    // One slim row: add yours, BuzzBeam, then friends' stories.
    return SizedBox(
      height: 80,
      child: ListView(
        scrollDirection: Axis.horizontal,
        children: [
          if (widget.app.isOn('stories')) _bubble(
            pal,
            label: 'Add story',
            unseen: false,
            onTap: _compose,
            child: Stack(clipBehavior: Clip.none, children: [
              MigAvatar(avatar: me?.avatar ?? const {}, name: me?.username ?? '', size: 44),
              const Positioned(right: -4, bottom: -4, child: CircleAvatar(radius: 9, backgroundColor: Color(0xFFFF2E63), child: Icon(Icons.add, size: 14, color: Colors.white))),
            ]),
          ),
          if (widget.app.isOn('buzzbeam')) _bubble(
            pal,
            label: 'BuzzBeam',
            unseen: false,
            onTap: _radar,
            child: const CircleAvatar(radius: 22, backgroundColor: Color(0xFF0F766E), child: MigIcon('radar', color: Colors.white, size: 20)),
          ),
          if (widget.app.isOn('live')) _bubble(
            pal,
            label: 'Go live',
            unseen: false,
            onTap: () => startLive(context, widget.app),
            child: const CircleAvatar(radius: 22, backgroundColor: Color(0xFFFF2E63), child: Icon(Icons.videocam_rounded, color: Colors.white, size: 22)),
          ),
          for (final l in _lives)
            _bubble(
              pal,
              label: '${(l['host'] as Map)['username']}',
              unseen: true,
              onTap: () => watchLive(context, widget.app, l),
              child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
                avatarOf(Map<String, dynamic>.from(l['host'] as Map)),
                Positioned(
                  bottom: -6,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                    decoration: BoxDecoration(color: const Color(0xFFFF2E63), borderRadius: BorderRadius.circular(5)),
                    child: Text('LIVE ${l['viewers'] ?? 0}', style: const TextStyle(color: Colors.white, fontSize: 8.5, fontWeight: FontWeight.w900)),
                  ),
                ),
              ]),
            ),
          for (var i = 0; i < _groups.length; i++)
            _bubble(pal, label: _groups[i]['mine'] == true ? 'Your story' : '${_groups[i]['username']}', unseen: (_groups[i]['unseen'] ?? 0) > 0, onTap: () => _view(i), child: avatarOf(_groups[i])),
        ],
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
                    Expanded(child: Text('${group['username']}', style: TextStyle(color: MigColors.usernameColor(username: '${group['username']}'), fontWeight: FontWeight.w800))),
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
                if (_story['sticker'] is Map)
                  _StickerAnswer(
                    key: ValueKey(_story['id']),
                    app: widget.app,
                    story: _story,
                    mine: group['mine'] == true,
                    onBusy: _timer.stop,
                    onDone: () {
                      if (mounted) _timer.forward();
                    },
                  ),
                if (group['mine'] != true)
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed: () async {
                        _timer.stop();
                        await reportThing(context, widget.app, 'story', (_story['id'] as num).toInt(), 'Report this story');
                        if (mounted) _timer.forward();
                      },
                      child: const Text('Report', style: TextStyle(color: Colors.white70)),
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

/// The poll, question or slider on a story.
class _StickerAnswer extends StatefulWidget {
  final AppState app;
  final Map story;
  final bool mine;
  final VoidCallback onBusy;
  final VoidCallback onDone;
  const _StickerAnswer({super.key, required this.app, required this.story, required this.mine, required this.onBusy, required this.onDone});

  @override
  State<_StickerAnswer> createState() => _StickerAnswerState();
}

class _StickerAnswerState extends State<_StickerAnswer> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  double _slide = 50;

  Map get _k => widget.story['sticker'] as Map;

  @override
  void initState() {
    super.initState();
    // The story waits while an answer is being typed.
    _focus.addListener(() => _focus.hasFocus ? widget.onBusy() : widget.onDone());
  }

  @override
  void dispose() {
    _focus.dispose();
    _text.dispose();
    super.dispose();
  }

  Future<void> _send(String value) async {
    if (value.isEmpty) return;
    try {
      final res = await widget.app.api.post('/stories/${widget.story['id']}/sticker', {'value': value});
      if (!mounted) return;
      _focus.unfocus();
      setState(() => widget.story['sticker'] = res['sticker']);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    widget.onDone();
  }

  Widget _body() {
    final k = _k;
    final answered = k['mine'] != null;
    if (k['t'] == 'poll') {
      final a = (k['a_n'] as num?)?.toInt() ?? 0, b = (k['b_n'] as num?)?.toInt() ?? 0;
      Widget option(String key, String label, int n) => Expanded(
            child: Padding(
              padding: const EdgeInsets.all(4),
              child: FilledButton.tonal(
                onPressed: widget.mine || answered ? null : () => _send(key),
                child: Text(widget.mine || answered ? '$label · ${a + b == 0 ? 0 : (n * 100 / (a + b)).round()}%' : label),
              ),
            ),
          );
      return Row(children: [option('a', '${k['a']}', a), option('b', '${k['b']}', b)]);
    }
    if (k['t'] == 'slider') {
      if (widget.mine || answered) return Text('${k['e']}  Average ${k['avg'] ?? 0}% · ${k['count'] ?? 0} answered');
      return Row(children: [
        Text('${k['e']}', style: const TextStyle(fontSize: 24)),
        Expanded(
          child: Slider(
            value: _slide,
            max: 100,
            onChangeStart: (_) => widget.onBusy(),
            onChanged: (v) => setState(() => _slide = v),
            onChangeEnd: (v) => _send('${v.round()}'),
          ),
        ),
      ]);
    }
    if (widget.mine) return Text('${k['count'] ?? 0} answers (in your notifications)');
    if (answered) return const Text('Answer sent ✓');
    return Row(children: [
      Expanded(child: TextField(controller: _text, focusNode: _focus, maxLength: 200, decoration: const InputDecoration(hintText: 'Type your answer…', counterText: ''))),
      IconButton(onPressed: () => _send(_text.text.trim()), icon: const Icon(Icons.send_rounded)),
    ]);
  }

  @override
  Widget build(BuildContext context) => GestureDetector(
        // Taps here answer the sticker; they must not move to the next story.
        onTap: () {},
        child: Theme(
          data: ThemeData.light(useMaterial3: true),
          child: Material(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text('${_k['q']}', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                _body(),
              ]),
            ),
          ),
        ),
      );
}
