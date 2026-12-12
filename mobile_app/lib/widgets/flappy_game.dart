// Flappy Run — the playable course (Android twin of public/js/flappy-game.js).
// Every flyer in a room gets the same seed from the server, so the pipes are identical on
// every device; the simulation is tied to the wall clock (start time). Keep the constants
// and the generator in step with the web copy.
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';

import '../core/fx.dart';

class Flappy {
  static const double w = 360, h = 480, ground = 56;
  static const double birdX = 96, birdR = 13, hit = 11;
  static const double gravity = 1500, flapV = -430, maxFall = 620;
  static const double pipeW = 58, gap = 150, speed = 150, spacing = 210, firstX = 456;
  static const double gapMin = 105, gapStep = 140;
  static const double tick = 1 / 120;
  static const double playH = h - ground;

  static int _imul(int a, int b) => (a * b) & 0xFFFFFFFF;

  /// Gap centres for the first [n] pipes of [seed] (mulberry32, identical to the web).
  static List<double> course(int seed, int n) {
    int a = seed & 0xFFFFFFFF;
    double next() {
      a = (a + 0x6D2B79F5) & 0xFFFFFFFF;
      int t = _imul(a ^ (a >> 15), 1 | a);
      t = ((t + _imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t;
      return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0;
    }

    final out = <double>[];
    double y = playH / 2;
    for (int k = 0; k < n; k++) {
      y += (next() - 0.5) * 2 * gapStep;
      y = math.min(playH - gapMin, math.max(gapMin, y));
      out.add(y);
    }
    return out;
  }
}

class FlappyRunView extends StatefulWidget {
  final int seed;
  final int startAtMs; // local epoch ms of take-off
  final bool startDead; // joined too late: already crashed out
  final int initialScore;
  final ValueChanged<int> onScore;
  final ValueChanged<int> onDead;

  const FlappyRunView({
    super.key,
    required this.seed,
    required this.startAtMs,
    required this.onScore,
    required this.onDead,
    this.startDead = false,
    this.initialScore = 0,
  });

  @override
  State<FlappyRunView> createState() => _FlappyRunViewState();
}

class _Particle {
  double x, y, vx, vy, life = 1;
  _Particle(this.x, this.y, this.vx, this.vy);
}

class _FlappyRunViewState extends State<FlappyRunView> with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  late final List<double> course;
  late final List<_Cloud> clouds;
  double y = Flappy.playH / 2;
  double vy = 0;
  int tickN = 0;
  int score = 0;
  bool dead = false;
  double flapAt = -1;
  int lastCount = 4;
  bool _went = false;
  final particles = <_Particle>[];
  double t = -4;
  int nowMs = 0;

  @override
  void initState() {
    super.initState();
    course = Flappy.course(widget.seed, 200);
    final r = math.Random(widget.seed);
    clouds = List.generate(6, (_) => _Cloud(r.nextDouble() * 520, 30 + r.nextDouble() * 170, 0.6 + r.nextDouble() * 0.9, 8 + r.nextDouble() * 14));
    dead = widget.startDead;
    score = widget.initialScore;
    _ticker = createTicker(_onTick)..start();
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  void flap() {
    if (dead || widget.startDead || t < 0) return;
    vy = Flappy.flapV;
    flapAt = t;
    HapticFeedback.selectionClick();
  }

  void _onTick(Duration _) {
    nowMs = DateTime.now().millisecondsSinceEpoch;
    t = (nowMs - widget.startAtMs) / 1000;
    if (!dead && t >= 0) {
      final target = (t / Flappy.tick).floor();
      int guard = 0;
      while (tickN < target && !dead && guard++ < 4000) {
        _step();
      }
    } else if (t < 0) {
      y = Flappy.playH / 2 + math.sin(nowMs / 180) * 7;
      final n = (-t).ceil();
      if (n != lastCount && n <= 3) {
        lastCount = n;
        HapticFeedback.selectionClick();
      }
    }
    if (t >= 0 && !_went) {
      _went = true;
      lastCount = 0;
      HapticFeedback.mediumImpact();
    }
    for (final p in particles) {
      p.x += p.vx / 60;
      p.y += p.vy / 60;
      p.vy += 12;
      p.life -= 0.02;
    }
    particles.removeWhere((p) => p.life <= 0);
    if (mounted) setState(() {});
  }

  void _step() {
    const dt = Flappy.tick;
    vy = math.min(Flappy.maxFall, vy + Flappy.gravity * dt);
    y += vy * dt;
    tickN++;
    final tt = tickN * dt;
    if (y < Flappy.birdR) {
      y = Flappy.birdR;
      if (vy < 0) vy = 0;
    }
    final passed = math.max(0, ((Flappy.birdX - Flappy.firstX + Flappy.speed * tt) / Flappy.spacing).floor() + 1);
    if (passed > score) {
      score = passed;
      HapticFeedback.lightImpact();
      widget.onScore(score);
    }
    if (y + Flappy.birdR >= Flappy.playH) {
      y = Flappy.playH - Flappy.birdR;
      _crash();
      return;
    }
    final k0 = math.max(0, ((Flappy.birdX - Flappy.firstX + Flappy.speed * tt) / Flappy.spacing).floor() - 1);
    for (int k = k0; k <= k0 + 2; k++) {
      final cx = Flappy.firstX + k * Flappy.spacing - Flappy.speed * tt;
      if ((cx - Flappy.birdX).abs() < Flappy.pipeW / 2 + Flappy.hit) {
        final gy = course[k];
        if (y - Flappy.hit < gy - Flappy.gap / 2 || y + Flappy.hit > gy + Flappy.gap / 2) {
          _crash();
          return;
        }
      }
    }
  }

  void _crash() {
    if (dead) return;
    dead = true;
    HapticFeedback.heavyImpact();
    Fx.play('lose');
    final r = math.Random();
    for (int i = 0; i < 14; i++) {
      particles.add(_Particle(Flappy.birdX, y, (r.nextDouble() - 0.5) * 260, -80 - r.nextDouble() * 200));
    }
    widget.onDead(score);
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (_) => flap(),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: CustomPaint(
          painter: _FlappyPainter(this),
          size: Size.infinite,
        ),
      ),
    );
  }
}

class _Cloud {
  final double x, y, s, v;
  _Cloud(this.x, this.y, this.s, this.v);
}

class _FlappyPainter extends CustomPainter {
  final _FlappyRunViewState st;
  _FlappyPainter(this.st);

  void _text(Canvas c, String text, double cx, double cy, double size, Color fill, {Color? stroke, double strokeW = 6}) {
    TextPainter tp(Paint? p) => TextPainter(
          text: TextSpan(
            text: text,
            style: TextStyle(
              fontSize: size,
              fontWeight: FontWeight.w900,
              foreground: p,
              color: p == null ? fill : null,
            ),
          ),
          textDirection: TextDirection.ltr,
        )..layout();
    if (stroke != null) {
      final s = tp(Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = strokeW
        ..color = stroke);
      s.paint(c, Offset(cx - s.width / 2, cy - s.height / 2));
    }
    final f = tp(null);
    f.paint(c, Offset(cx - f.width / 2, cy - f.height / 2));
  }

  void _pipe(Canvas c, double x, double y, double h, bool top) {
    if (h <= 0) return;
    final body = Rect.fromLTWH(x + 4, y, Flappy.pipeW - 8, h);
    final shader = ui.Gradient.linear(
      Offset(x, 0),
      Offset(x + Flappy.pipeW, 0),
      const [Color(0xFF5AA01F), Color(0xFF9BE34D), Color(0xFF4B8A18)],
      const [0, 0.35, 1],
    );
    final fill = Paint()..shader = shader;
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = const Color(0xFF2F5D0C);
    c.drawRect(body, fill);
    c.drawRect(body, line);
    const capH = 22.0;
    final capY = top ? y + h - capH : y;
    final cap = Rect.fromLTWH(x, capY, Flappy.pipeW, capH);
    c.drawRect(cap, fill);
    c.drawRect(cap, line);
  }

  void _bird(Canvas c) {
    c.save();
    c.translate(Flappy.birdX, st.y);
    final tilt = st.dead ? 1.2 : math.max(-0.45, math.min(1.1, st.vy / 520));
    c.rotate(tilt);
    final fl = st.dead
        ? 0.0
        : math.sin((st.t - (st.flapAt > 0 ? st.flapAt : 0)) * 28) * (st.flapAt >= 0 && st.t - st.flapAt < 0.3 ? 1 : 0.35);
    final fill = Paint()..color = const Color(0xFFFCD34D);
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = const Color(0xFF92400E);
    c.drawOval(Rect.fromCenter(center: Offset.zero, width: 34, height: 26), fill);
    c.drawOval(Rect.fromCenter(center: Offset.zero, width: 34, height: 26), line);
    c.drawCircle(const Offset(7, -5), 6, Paint()..color = Colors.white);
    c.drawCircle(const Offset(7, -5), 6, line);
    c.drawCircle(const Offset(9, -5), 2.4, Paint()..color = const Color(0xFF111111));
    final beak = Path()
      ..moveTo(13, 0)
      ..lineTo(25, 3)
      ..lineTo(13, 8)
      ..close();
    c.drawPath(beak, Paint()..color = const Color(0xFFFB923C));
    c.drawPath(beak, line);
    c.save();
    c.translate(-5, 3 + fl * 5);
    c.rotate(-0.3 + fl * 0.5);
    c.drawOval(Rect.fromCenter(center: Offset.zero, width: 18, height: 12), Paint()..color = const Color(0xFFFBBF24));
    c.drawOval(Rect.fromCenter(center: Offset.zero, width: 18, height: 12), line);
    c.restore();
    c.restore();
  }

  @override
  void paint(Canvas canvas, Size size) {
    final sc = math.min(size.width / Flappy.w, size.height / Flappy.h);
    canvas.save();
    canvas.translate((size.width - Flappy.w * sc) / 2, (size.height - Flappy.h * sc) / 2);
    canvas.scale(sc);
    canvas.clipRect(const Rect.fromLTWH(0, 0, Flappy.w, Flappy.h));

    final t = st.t;
    final tt = math.max(0.0, t);
    // Sky
    canvas.drawRect(
      const Rect.fromLTWH(0, 0, Flappy.w, Flappy.h),
      Paint()..shader = ui.Gradient.linear(const Offset(0, 0), const Offset(0, Flappy.playH), const [Color(0xFF4CC3E8), Color(0xFFBDEAF5)]),
    );
    final cloud = Paint()..color = const Color(0xBFFFFFFF);
    for (final cl in st.clouds) {
      final x = ((cl.x - cl.v * tt) % 520 + 520) % 520 - 80;
      canvas.drawOval(Rect.fromCenter(center: Offset(x, cl.y), width: 68 * cl.s, height: 28 * cl.s), cloud);
      canvas.drawOval(Rect.fromCenter(center: Offset(x + 22 * cl.s, cl.y - 8 * cl.s), width: 44 * cl.s, height: 26 * cl.s), cloud);
      canvas.drawOval(Rect.fromCenter(center: Offset(x - 22 * cl.s, cl.y - 4 * cl.s), width: 40 * cl.s, height: 22 * cl.s), cloud);
    }
    // Pipes
    final first = math.max(0, ((Flappy.birdX - Flappy.firstX + Flappy.speed * tt - Flappy.w) / Flappy.spacing).floor());
    for (int k = first; k < first + 4 && k < st.course.length; k++) {
      final cx = Flappy.firstX + k * Flappy.spacing - Flappy.speed * tt;
      if (cx < -60 || cx > Flappy.w + 60) continue;
      final gy = st.course[k];
      _pipe(canvas, cx - Flappy.pipeW / 2, 0, gy - Flappy.gap / 2, true);
      _pipe(canvas, cx - Flappy.pipeW / 2, gy + Flappy.gap / 2, Flappy.playH - (gy + Flappy.gap / 2), false);
    }
    // Ground
    canvas.drawRect(const Rect.fromLTWH(0, Flappy.playH, Flappy.w, Flappy.ground), Paint()..color = const Color(0xFFDED895));
    canvas.drawRect(const Rect.fromLTWH(0, Flappy.playH, Flappy.w, 12), Paint()..color = const Color(0xFF73BF2E));
    final stripe = Paint()..color = const Color(0xFF5AA01F);
    final off = (Flappy.speed * tt) % 24;
    for (double x = -24; x < Flappy.w + 24; x += 24) {
      final p = Path()
        ..moveTo(x - off, Flappy.playH)
        ..lineTo(x - off + 12, Flappy.playH)
        ..lineTo(x - off + 4, Flappy.playH + 12)
        ..lineTo(x - off - 8, Flappy.playH + 12)
        ..close();
      canvas.drawPath(p, stripe);
    }
    _bird(canvas);
    for (final p in st.particles) {
      canvas.drawRect(Rect.fromCenter(center: Offset(p.x, p.y), width: 6, height: 6), Paint()..color = Color.fromRGBO(255, 214, 64, p.life.clamp(0.0, 1.0)));
    }
    // Score + overlays
    const shadow = Color(0x73000000);
    if (t >= 0 && !st.dead) {
      _text(canvas, '${st.score}', Flappy.w / 2, 70, 54, Colors.white, stroke: shadow);
    }
    if (t < 0) {
      _text(canvas, '${(-t).ceil()}', Flappy.w / 2, 205, 84, Colors.white, stroke: shadow, strokeW: 8);
      _text(canvas, 'Get ready — tap to flap', Flappy.w / 2, 250, 17, Colors.white, stroke: shadow);
    } else if (st.dead) {
      canvas.drawRect(const Rect.fromLTWH(0, 0, Flappy.w, Flappy.h), Paint()..color = const Color(0x610F172A));
      _text(canvas, '💥 Crashed', Flappy.w / 2, 190, 38, Colors.white);
      _text(canvas, '${st.score}', Flappy.w / 2, 258, 64, const Color(0xFFFDE047));
      _text(canvas, 'Waiting for the other flyers…', Flappy.w / 2, 296, 15, const Color(0xFFE2E8F0));
    } else if (t < 0.7) {
      _text(canvas, 'GO!', Flappy.w / 2, 205, 40, Colors.white, stroke: shadow);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _FlappyPainter old) => true;
}
