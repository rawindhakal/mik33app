import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Visual prize wheel for the Free Daily Lucky Spin. Call `key.currentState!.spinTo(i)` to land prize i.
class SpinWheel extends StatefulWidget {
  final List<String> labels;
  final int hitIndex; // prize already won today, or -1
  const SpinWheel({super.key, required this.labels, this.hitIndex = -1});

  @override
  State<SpinWheel> createState() => SpinWheelState();
}

class SpinWheelState extends State<SpinWheel> with SingleTickerProviderStateMixin {
  static const _colors = [
    Color(0xFFF59E0B), Color(0xFFEF4444), Color(0xFF22C55E), Color(0xFF3B82F6),
    Color(0xFFA855F7), Color(0xFFEC4899), Color(0xFF14B8A6), Color(0xFFF97316),
  ];
  late final AnimationController _ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 4200));
  double _from = 0, _to = 0;

  double _angleFor(int idx) => -((idx + 0.5) * 2 * math.pi / math.max(1, widget.labels.length));

  @override
  void initState() {
    super.initState();
    if (widget.hitIndex >= 0) _from = _to = _angleFor(widget.hitIndex);
  }

  Future<void> spinTo(int idx) async {
    final n = math.max(1, widget.labels.length);
    final seg = 2 * math.pi / n;
    final jitter = (math.Random().nextDouble() - 0.5) * seg * 0.6;
    _from = _to;
    final delta = ((_angleFor(idx) + jitter) - _from) % (2 * math.pi);
    _to = _from + 2 * math.pi * 6 + delta;
    _ctrl.reset();
    await _ctrl.forward();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 230,
      height: 238,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Positioned(
            top: 8,
            child: AnimatedBuilder(
              animation: _ctrl,
              builder: (_, _) {
                final t = Curves.easeOutQuart.transform(_ctrl.value);
                final a = _ctrl.isAnimating || _ctrl.value > 0 ? _from + (_to - _from) * t : _to;
                return Transform.rotate(angle: a, child: CustomPaint(size: const Size(220, 220), painter: _WheelPainter(widget.labels, _colors, widget.hitIndex)));
              },
            ),
          ),
          Positioned(
            top: 0,
            child: CustomPaint(size: const Size(22, 22), painter: _PointerPainter(Theme.of(context).brightness == Brightness.dark ? Colors.white : const Color(0xFF111827))),
          ),
          Positioned(
            top: 8 + 110 - 22,
            child: Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: Theme.of(context).cardColor, shape: BoxShape.circle, boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 6)]),
              child: const Text('🎡', style: TextStyle(fontSize: 22)),
            ),
          ),
        ],
      ),
    );
  }
}

class _WheelPainter extends CustomPainter {
  final List<String> labels;
  final List<Color> colors;
  final int hit;
  _WheelPainter(this.labels, this.colors, this.hit);

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2 - 3;
    final n = math.max(1, labels.length);
    final seg = 2 * math.pi / n;
    final rect = Rect.fromCircle(center: c, radius: r);
    for (var i = 0; i < n; i++) {
      canvas.drawArc(rect, -math.pi / 2 + i * seg, seg, true, Paint()..color = colors[i % colors.length]);
    }
    canvas.drawCircle(c, r, Paint()..style = PaintingStyle.stroke..strokeWidth = 4..color = Colors.white);
    for (var i = 0; i < n; i++) {
      final ang = -math.pi / 2 + (i + 0.5) * seg;
      final tp = TextPainter(
        text: TextSpan(
          text: labels[i],
          style: TextStyle(color: Colors.white, fontSize: i == hit ? 14 : 12, fontWeight: FontWeight.w800, shadows: const [Shadow(color: Colors.black54, blurRadius: 3)]),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      canvas.save();
      canvas.translate(c.dx + math.cos(ang) * r * 0.66, c.dy + math.sin(ang) * r * 0.66);
      canvas.rotate(ang + math.pi / 2);
      tp.paint(canvas, Offset(-tp.width / 2, -tp.height / 2));
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(covariant _WheelPainter old) => old.labels != labels || old.hit != hit;
}

class _PointerPainter extends CustomPainter {
  final Color color;
  _PointerPainter(this.color);
  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..moveTo(0, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width / 2, size.height)
      ..close();
    canvas.drawPath(path, Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant _PointerPainter old) => old.color != color;
}
