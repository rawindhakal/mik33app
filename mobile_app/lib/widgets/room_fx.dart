import 'dart:math' as math;

import 'package:flutter/material.dart';

/// A big moment in a room: a Super Admin arriving, a Double Run or Tirel.
class Celebration {
  final int roomId;
  final String kind;
  final String title;
  final String subtitle;
  Celebration(this.roomId, this.kind, this.title, this.subtitle);
}

/// Falling confetti and a banner. Touches pass through to the chat underneath.
class CelebrationOverlay extends StatelessWidget {
  final Celebration party;
  CelebrationOverlay(this.party) : super(key: ObjectKey(party));

  @override
  Widget build(BuildContext context) {
    final royal = party.kind == 'royal';
    return IgnorePointer(
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: const Duration(milliseconds: 3800),
        builder: (_, t, _) => Opacity(
          opacity: t < 0.82 ? 1 : ((1 - t) / 0.18).clamp(0.0, 1.0),
          child: Stack(
            fit: StackFit.expand,
            children: [
              CustomPaint(painter: _Confetti(t, royal)),
              Center(
                child: Transform.scale(
                  scale: Curves.elasticOut.transform((t * 4).clamp(0.0, 1.0)),
                  child: Container(
                    margin: const EdgeInsets.symmetric(horizontal: 24),
                    padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 16),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(22),
                      gradient: LinearGradient(
                        colors: royal
                            ? const [Color(0xFF052E16), Color(0xFF14532D)]
                            : const [Color(0xFF4C1D95), Color(0xFFBE185D), Color(0xFFF59E0B)],
                      ),
                      border: royal ? Border.all(color: const Color(0xFF2FF924), width: 2) : null,
                      boxShadow: [BoxShadow(color: royal ? const Color(0x992FF924) : const Color(0x73000000), blurRadius: 36)],
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          party.title,
                          textAlign: TextAlign.center,
                          style: TextStyle(color: royal ? const Color(0xFF2FF924) : Colors.white, fontSize: 24, fontWeight: FontWeight.w900),
                        ),
                        const SizedBox(height: 4),
                        Text(party.subtitle, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w700)),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Confetti extends CustomPainter {
  final double t;
  final bool royal;
  _Confetti(this.t, this.royal);

  @override
  void paint(Canvas canvas, Size size) {
    final colors = royal
        ? const [Color(0xFF2FF924), Color(0xFFFACC15), Colors.white, Color(0xFF16A34A)]
        : const [Color(0xFFF43F5E), Color(0xFFFACC15), Color(0xFF38BDF8), Color(0xFFA855F7), Color(0xFF22C55E)];
    final random = math.Random(7);
    for (var i = 0; i < 70; i++) {
      final x = random.nextDouble() * size.width;
      final delay = random.nextDouble() * 0.25;
      final speed = 1.3 + random.nextDouble();
      final spin = random.nextDouble() * 12;
      final y = -20 + (t - delay) * speed * size.height;
      if (y < -20 || y > size.height) continue;
      canvas.save();
      canvas.translate(x, y);
      canvas.rotate(t * spin);
      canvas.drawRect(const Rect.fromLTWH(-4, -7, 8, 14), Paint()..color = colors[i % colors.length]);
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(_Confetti old) => old.t != t;
}
