import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../core/theme.dart';
import '../core/app_state.dart';
import 'mig_widgets.dart';

/// Current position, asking for permission only when the user taps a location feature.
Future<(double, double)?> myPosition({bool exact = false}) async {
  try {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) return null;
    // A recent fix is quicker and easier on the battery than asking the GPS again (BuzzBeam wants a fresh one).
    if (!exact) {
      final last = await Geolocator.getLastKnownPosition();
      if (last != null && DateTime.now().difference(last.timestamp).inMinutes < 10) return (last.latitude, last.longitude);
    }
    final p = await Geolocator.getCurrentPosition(
      locationSettings: LocationSettings(accuracy: exact ? LocationAccuracy.high : LocationAccuracy.low, timeLimit: const Duration(seconds: 12)),
    );
    return (p.latitude, p.longitude);
  } catch (e) {
    debugPrint('myPosition failed: $e');
    return null;
  }
}

const _teal = Color(0xFF2DD4BF);
const _ink = Color(0xFF04202A);

/// BuzzBeam: a live radar of people around you. Buzz someone; once they accept, chat.
class BeamScreen extends StatefulWidget {
  final AppState app;
  const BeamScreen({super.key, required this.app});

  @override
  State<BeamScreen> createState() => _BeamScreenState();
}

class _BeamScreenState extends State<BeamScreen> with SingleTickerProviderStateMixin {
  static const _ranges = [1, 5, 25, 100];
  late final AnimationController _sweep = AnimationController(vsync: this, duration: const Duration(seconds: 4))..repeat();
  Timer? _timer;
  bool _live = false;
  bool _starting = false;
  int _range = 5;
  List<Map<String, dynamic>> _people = [];
  List<Map<String, dynamic>> _incoming = [];

  @override
  void initState() {
    super.initState();
    _loadIncoming();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _sweep.dispose();
    super.dispose();
  }

  void _say(Object e) => widget.app.showToast(e.toString().replaceFirst('Exception: ', ''), isError: true);

  List<Map<String, dynamic>> _maps(dynamic v) => ((v as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  Future<void> _loadIncoming() async {
    try {
      final r = await widget.app.api.get('/beam/buzzes');
      if (mounted) setState(() => _incoming = _maps(r['incoming']));
    } catch (_) {}
  }

  Future<bool> _scan() async {
    final me = await myPosition(exact: true);
    if (!mounted) return false;
    if (me == null) {
      _say('Allow location access to use BuzzBeam');
      return false;
    }
    try {
      final r = await widget.app.api.post('/beam/scan', {'lat': me.$1, 'lng': me.$2, 'radiusKm': _range});
      if (!mounted) return false;
      setState(() {
        _people = _maps(r['people']);
        _incoming = _maps(r['incoming']);
      });
      return true;
    } catch (e) {
      _say(e);
      return false;
    }
  }

  Future<void> _start() async {
    setState(() => _starting = true);
    final ok = await _scan();
    if (!mounted) return;
    setState(() {
      _starting = false;
      _live = ok;
    });
    if (ok) _timer ??= Timer.periodic(const Duration(seconds: 15), (_) => _scan());
  }

  Future<void> _goInvisible() async {
    _timer?.cancel();
    try {
      await widget.app.api.post('/beam/off', {});
      widget.app.showToast('You are invisible now');
    } catch (_) {}
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _chat(int userId) async {
    final app = widget.app;
    Navigator.of(context).popUntil((r) => r.isFirst);
    await app.openDmWith(userId);
  }

  Future<void> _respond(int buzzId, int fromId, bool accept) async {
    try {
      await widget.app.api.post('/beam/buzz/$buzzId/respond', {'accept': accept});
      if (!mounted) return;
      if (accept) return await _chat(fromId);
      await _loadIncoming();
    } catch (e) {
      _say(e);
    }
  }

  Widget _avatar(Map<String, dynamic> p, double size) => MigAvatar(
        avatar: p['avatar'] is Map ? Map<String, dynamic>.from(p['avatar'] as Map) : const {},
        name: '${p['username']}',
        activeFrame: '${p['activeFrame'] ?? ''}',
        size: size,
      );

  void _show(Map<String, dynamic> p) {
    final state = '${p['state']}';
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF111C2E),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      builder: (sheet) {
        void close() => Navigator.of(sheet).pop();
        Widget main(String label, VoidCallback? onTap) => SizedBox(
              width: double.infinity,
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: _teal, foregroundColor: _ink, padding: const EdgeInsets.symmetric(vertical: 14)),
                onPressed: onTap,
                child: Text(label, style: const TextStyle(fontWeight: FontWeight.w900)),
              ),
            );
        final id = (p['id'] as num).toInt();
        final age = p['age'] == null ? '' : ' · ${p['age']}';
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              _avatar(p, 76),
              const SizedBox(height: 10),
              Text('${p['displayName']}', style: TextStyle(color: MigColors.usernameColor(username: '${p['username']}'), fontSize: 20, fontWeight: FontWeight.w900)),
              Text('@${p['username']}$age · Level ${p['level']}', style: const TextStyle(color: Colors.white60, fontSize: 13)),
              const SizedBox(height: 6),
              Text('📍 ${p['distance']}', style: const TextStyle(color: _teal, fontWeight: FontWeight.w800)),
              if ('${p['statusMessage'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('“${p['statusMessage']}”', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70, fontStyle: FontStyle.italic))),
              const SizedBox(height: 16),
              if (state == 'none')
                main('⚡ Buzz them', () async {
                  close();
                  try {
                    await widget.app.api.post('/beam/buzz', {'userId': id});
                    widget.app.showToast('⚡ Buzz sent to @${p['username']}');
                    await _scan();
                  } catch (e) {
                    _say(e);
                  }
                })
              else if (state == 'sent')
                main('Buzz sent · waiting', null)
              else if (state == 'accepted')
                main('Chat now', () {
                  close();
                  _chat(id);
                })
              else
                Row(children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () {
                        close();
                        _respond((p['buzzId'] as num).toInt(), id, false);
                      },
                      child: const Text('Ignore', style: TextStyle(color: Colors.white)),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(child: main('Accept Buzz', () {
                    close();
                    _respond((p['buzzId'] as num).toInt(), id, true);
                  })),
                ]),
            ]),
          ),
        );
      },
    );
  }

  Widget _request(Map<String, dynamic> it) {
    final from = Map<String, dynamic>.from(it['from'] as Map);
    final buzzId = (it['buzzId'] as num).toInt();
    final fromId = (from['id'] as num).toInt();
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: _teal.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(18), border: Border.all(color: _teal.withValues(alpha: 0.4))),
      child: Row(children: [
        _avatar(from, 40),
        const SizedBox(width: 10),
        Expanded(child: Text('@${from['username']}\n⚡ buzzed you', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13))),
        IconButton(tooltip: 'Ignore', icon: const Icon(Icons.close_rounded, color: Colors.white70), onPressed: () => _respond(buzzId, fromId, false)),
        FilledButton(style: FilledButton.styleFrom(backgroundColor: _teal, foregroundColor: _ink), onPressed: () => _respond(buzzId, fromId, true), child: const Text('Accept')),
      ]),
    );
  }

  Widget _scope() => AspectRatio(
        aspectRatio: 1,
        child: LayoutBuilder(builder: (context, box) {
          final side = box.maxWidth;
          return Stack(children: [
            Positioned.fill(child: AnimatedBuilder(animation: _sweep, builder: (_, _) => CustomPaint(painter: _ScopePainter(_sweep.value)))),
            Positioned(left: side / 2 - 24, top: side / 2 - 24, child: const CircleAvatar(radius: 24, backgroundColor: Color(0xFF38BDF8), child: Text('You', style: TextStyle(color: _ink, fontWeight: FontWeight.w900, fontSize: 12)))),
            for (final p in _people)
              () {
                final km = (p['distanceKm'] as num).toDouble();
                final d = (.14 + .30 * math.min(1, math.log(1 + km) / math.log(1 + _range))) * side;
                final a = (p['bearing'] as num).toDouble() * math.pi / 180;
                return Positioned(
                  left: side / 2 + d * math.sin(a) - 22,
                  top: side / 2 - d * math.cos(a) - 22,
                  child: GestureDetector(
                    onTap: () => _show(p),
                    child: Container(
                      padding: const EdgeInsets.all(2),
                      decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(width: 2, color: p['state'] == 'incoming' ? const Color(0xFFFBBF24) : _teal)),
                      child: _avatar(p, 36),
                    ),
                  ),
                );
              }(),
          ]);
        }),
      );

  Widget _intro() => Column(children: [
        const SizedBox(height: 24),
        const CircleAvatar(radius: 56, backgroundColor: _teal, child: Icon(Icons.radar_rounded, size: 58, color: _ink)),
        const SizedBox(height: 18),
        const Text('Find Nearby Friends', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        const Text('See who is around you, send a ⚡ Buzz, and chat when they accept.', textAlign: TextAlign.center, style: TextStyle(color: Colors.white70)),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.07), borderRadius: BorderRadius.circular(16)),
          child: const Text('📍 Uses your exact location, only while you are here\n\n🙈 Others see a rough distance, never your spot\n\n⏱️ You disappear 10 minutes after you leave. 18+ only', style: TextStyle(color: Colors.white, fontSize: 13)),
        ),
        const SizedBox(height: 18),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            style: FilledButton.styleFrom(backgroundColor: _teal, foregroundColor: _ink, padding: const EdgeInsets.symmetric(vertical: 15)),
            onPressed: _starting ? null : _start,
            child: Text(_starting ? 'Finding you…' : 'Allow location & start', style: const TextStyle(fontWeight: FontWeight.w900)),
          ),
        ),
      ]);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF071521),
      appBar: AppBar(
        backgroundColor: const Color(0xFF071521),
        foregroundColor: Colors.white,
        title: const Text('⚡ BuzzBeam'),
        actions: [if (_live) TextButton(onPressed: _goInvisible, child: const Text('Go invisible', style: TextStyle(color: _teal, fontWeight: FontWeight.w800)))],
      ),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 28), children: [
        for (final it in _incoming) _request(it),
        if (!_live)
          _intro()
        else ...[
          Wrap(alignment: WrapAlignment.center, spacing: 6, children: [
            for (final r in _ranges)
              ChoiceChip(
                label: Text('$r km'),
                selected: r == _range,
                showCheckmark: false,
                selectedColor: _teal,
                backgroundColor: const Color(0xFF0F2436),
                labelStyle: TextStyle(color: r == _range ? _ink : Colors.white, fontWeight: FontWeight.w800),
                onSelected: (_) {
                  setState(() => _range = r);
                  _scan();
                },
              ),
          ]),
          const SizedBox(height: 8),
          Text(_people.isEmpty ? 'No one in range yet. Try a wider circle.' : '${_people.length} nearby', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white60, fontSize: 12.5)),
          const SizedBox(height: 8),
          _scope(),
          const SizedBox(height: 8),
          for (final p in _people)
            Card(
              color: Colors.white.withValues(alpha: 0.08),
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                onTap: () => _show(p),
                leading: _avatar(p, 40),
                title: Text('${p['displayName']}', style: TextStyle(color: MigColors.usernameColor(username: '${p['username']}'), fontWeight: FontWeight.w800)),
                subtitle: Text('${p['distance']} · Lv ${p['level']}', style: const TextStyle(color: Colors.white60)),
                trailing: Text(
                  const {'none': '⚡ Buzz', 'sent': 'Sent', 'incoming': 'Accept', 'accepted': 'Chat'}['${p['state']}'] ?? '',
                  style: const TextStyle(color: _teal, fontWeight: FontWeight.w900),
                ),
              ),
            ),
        ],
      ]),
    );
  }
}

class _ScopePainter extends CustomPainter {
  final double turn;
  _ScopePainter(this.turn);

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2;
    final ring = Paint()
      ..style = PaintingStyle.stroke
      ..color = _teal.withValues(alpha: 0.28);
    for (var i = 1; i <= 3; i++) {
      canvas.drawCircle(c, r * i / 3, ring);
    }
    final sweep = Paint()
      ..shader = SweepGradient(
        colors: [_teal.withValues(alpha: 0.3), Colors.transparent],
        stops: const [0, .22],
        transform: GradientRotation(turn * 2 * math.pi),
      ).createShader(Rect.fromCircle(center: c, radius: r));
    canvas.drawCircle(c, r, sweep);
  }

  @override
  bool shouldRepaint(_ScopePainter old) => old.turn != turn;
}
