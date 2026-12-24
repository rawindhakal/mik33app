import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Story decorations: the same effects, frames and stickers as the web (public/js/story-art.js).
/// The preview and the shared picture are painted by the same code.
const storyEffects = ['None', 'Snow', 'Confetti', 'Sparkle', 'Hearts', 'Lights', 'Fireworks'];
const storyFrames = ['None', 'Xmas lights', 'Snowy', 'New Year 2027', 'Polaroid'];
const storyEmoji = ['🎄', '🎅', '🤶', '⛄', '❄️', '🎁', '🔔', '🦌', '🕯️', '🍪', '🎆', '🎇', '🥂', '🍾', '🎉', '✨', '🌟', '❤️', '🔥', '😂', '😍', '🥳', '😎', '🙏'];
const storyLabels = <(String, Color, Color)>[
  ('Merry Christmas 🎄', Color(0xFFB91C1C), Colors.white),
  ('Happy New Year 2027 🎆', Color(0xFF111827), Color(0xFFFBBF24)),
  ('Cheers to 2027 🥂', Color(0xFF7C3AED), Colors.white),
  ('Let it snow ❄️', Color(0xFFE0F2FE), Color(0xFF075985)),
  ('Santa vibes 🎅', Color(0xFFDC2626), Colors.white),
  ('Jingle all the way 🔔', Color(0xFF166534), Color(0xFFFEF9C3)),
  ('नयाँ वर्षको शुभकामना 🎊', Color(0xFFFF2E63), Colors.white),
  ('Bye bye 2026 👋', Colors.white, Color(0xFF111827)),
];
const storyColors = [Colors.white, Color(0xFF111827), Color(0xFFFF2E63), Color(0xFFF59E0B), Color(0xFF22C55E), Color(0xFF38BDF8), Color(0xFF8B5CF6), Color(0xFFFDE047)];
const storyBackgrounds = [
  [Color(0xFFFF2E63), Color(0xFF8B5CF6)],
  [Color(0xFF0F766E), Color(0xFF0B1220)],
  [Color(0xFFB91C1C), Color(0xFF14532D)],
  [Color(0xFF1E3A8A), Color(0xFF7DD3FC)],
  [Color(0xFFF59E0B), Color(0xFFFF2E63)],
  [Color(0xFF111827), Color(0xFF374151)],
];
const _party = [Color(0xFFFF2E63), Color(0xFFFBBF24), Color(0xFF22C55E), Color(0xFF38BDF8), Color(0xFFA78BFA), Colors.white];

/// A sticker on the story. Position is a fraction of the picture; w and h are set when painted.
class StoryItem {
  final String type; // emoji | label | text | card
  String text;
  String hint;
  double x, y, scale = 1, rot = 0, w = 0, h = 0;
  Color color;
  Color? bg;
  StoryItem(this.type, this.text, {this.x = .5, this.y = .42, this.color = Colors.white, this.bg, this.hint = ''});
}

class StoryStroke {
  final Color color;
  final List<Offset> points; // fractions of the picture
  StoryStroke(this.color, this.points);
}

double _rnd(int i, int k) {
  final x = math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - x.floorToDouble();
}

TextPainter _text(String s, double size, {Color color = Colors.white, FontWeight weight = FontWeight.w800, bool shadow = false, bool italic = false}) => TextPainter(
      text: TextSpan(
        text: s,
        style: TextStyle(
          fontSize: size,
          color: color,
          fontWeight: weight,
          height: 1.3,
          fontStyle: italic ? FontStyle.italic : FontStyle.normal,
          shadows: shadow ? [Shadow(color: Colors.black54, blurRadius: size / 4)] : null,
        ),
      ),
      textAlign: TextAlign.center,
      textDirection: TextDirection.ltr,
    )..layout();

void _centre(Canvas c, TextPainter p, double x, double y) => p.paint(c, Offset(x - p.width / 2, y - p.height / 2));

void paintStoryEffect(Canvas c, String name, Size size, double t) {
  final w = size.width, h = size.height, u = w / 100;
  double fall(int i, double speed) => ((_rnd(i, 2) + t * speed * (.6 + _rnd(i, 3))) % 1) * (h + 10 * u) - 5 * u;
  final paint = Paint();
  switch (name) {
    case 'Snow':
      paint.color = Colors.white.withValues(alpha: .88);
      for (var i = 0; i < 90; i++) {
        c.drawCircle(Offset(_rnd(i, 1) * w + math.sin(t * 1.5 + i) * 2 * u, fall(i, .08)), (.35 + _rnd(i, 4) * .9) * u, paint);
      }
    case 'Confetti':
      for (var i = 0; i < 80; i++) {
        c.save();
        c.translate(_rnd(i, 1) * w, fall(i, .14));
        c.rotate(t * 3 + i);
        paint.color = _party[i % _party.length];
        c.drawRect(Rect.fromLTWH(-u, -.45 * u, 2 * u, .9 * u), paint);
        c.restore();
      }
    case 'Sparkle':
      for (var i = 0; i < 26; i++) {
        final alpha = .35 + .65 * math.sin(t * 2 + i * 1.7).abs();
        _centre(c, _text('✨', (3 + _rnd(i, 3) * 5) * u, color: Colors.white.withValues(alpha: alpha)), _rnd(i, 1) * w, _rnd(i, 2) * h);
      }
    case 'Hearts':
      for (var i = 0; i < 24; i++) {
        _centre(c, _text('❤️', (3 + _rnd(i, 3) * 5) * u), _rnd(i, 1) * w, h - fall(i, .07));
      }
    case 'Lights':
      for (var i = 0; i < 34; i++) {
        final at = Offset(_rnd(i, 1) * w, _rnd(i, 2) * h);
        final r = (4 + _rnd(i, 3) * 9) * u;
        final alpha = (.4 + .5 * math.sin(t + i).abs()) * .67;
        paint.shader = RadialGradient(colors: [_party[i % 5].withValues(alpha: alpha), _party[i % 5].withValues(alpha: 0)]).createShader(Rect.fromCircle(center: at, radius: r));
        c.drawCircle(at, r, paint);
      }
    case 'Fireworks':
      paint
        ..strokeWidth = .6 * u
        ..strokeCap = StrokeCap.round;
      for (var b = 0; b < 5; b++) {
        final life = (t * .45 + b * .21) % 1;
        final x = (.15 + _rnd(b, 1) * .7) * w, y = (.08 + _rnd(b, 2) * .4) * h, r = (6 + 16 * life) * u;
        paint.color = _party[b % 5].withValues(alpha: 1 - life * .75);
        for (var k = 0; k < 18; k++) {
          final a = k / 18 * math.pi * 2;
          c.drawLine(Offset(x + math.cos(a) * r * .6, y + math.sin(a) * r * .6), Offset(x + math.cos(a) * r, y + math.sin(a) * r), paint);
        }
      }
  }
}

void paintStoryFrame(Canvas c, String name, Size size) {
  final w = size.width, h = size.height, u = w / 100;
  final paint = Paint();
  switch (name) {
    case 'Xmas lights':
      c.drawRect(
        Rect.fromLTWH(3 * u, 3 * u, w - 6 * u, h - 6 * u),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.2 * u
          ..color = const Color(0xFF14532D),
      );
      final spots = <Offset>[];
      for (var x = 6; x <= 94; x += 8) {
        spots.addAll([Offset(x * u, 3 * u), Offset(x * u, h - 3 * u)]);
      }
      for (var y = 12 * u; y < h - 8 * u; y += 9 * u) {
        spots.addAll([Offset(3 * u, y), Offset(w - 3 * u, y)]);
      }
      for (var i = 0; i < spots.length; i++) {
        c.drawCircle(spots[i], 3 * u, Paint()..color = _party[i % 5].withValues(alpha: .6)..maskFilter = MaskFilter.blur(BlurStyle.normal, 1.5 * u));
        c.drawCircle(spots[i], 1.8 * u, paint..color = _party[i % 5]);
      }
    case 'Snowy':
      paint.color = Colors.white;
      for (var x = 0; x <= 100; x += 7) {
        c.drawCircle(Offset(x * u, 0), (4 + _rnd(x, 1) * 4) * u, paint);
        c.drawCircle(Offset(x * u, h), (7 + _rnd(x, 2) * 5) * u, paint);
      }
      _centre(c, _text('⛄', 16 * u), 12 * u, h - 15 * u);
      _centre(c, _text('🎄', 18 * u), 88 * u, h - 16 * u);
    case 'New Year 2027':
      final band = Rect.fromLTWH(0, h - 46 * u, w, 46 * u);
      paint.shader = const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x000A0A1E), Color(0xE00A0A1E)]).createShader(band);
      c.drawRect(band, paint);
      _centre(c, _text('HAPPY NEW YEAR', 6 * u), w / 2, h - 27 * u);
      _centre(c, _text('2027', 18 * u, color: const Color(0xFFFBBF24), weight: FontWeight.w900), w / 2, h - 13 * u);
      _centre(c, _text('🎆', 11 * u), 14 * u, h - 14 * u);
      _centre(c, _text('🥂', 11 * u), 86 * u, h - 14 * u);
    case 'Polaroid':
      paint.color = Colors.white;
      c.drawRect(Rect.fromLTWH(0, 0, w, 5 * u), paint);
      c.drawRect(Rect.fromLTWH(0, 0, 5 * u, h), paint);
      c.drawRect(Rect.fromLTWH(w - 5 * u, 0, 5 * u, h), paint);
      c.drawRect(Rect.fromLTWH(0, h - 24 * u, w, 24 * u), paint);
      _centre(c, _text('mig33 moments', 5.5 * u, color: const Color(0xFF111827), italic: true), w / 2, h - 12 * u);
  }
}

void paintStoryStrokes(Canvas c, List<StoryStroke> strokes, Size size) {
  for (final s in strokes) {
    final paint = Paint()
      ..color = s.color
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * .012
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final path = Path();
    for (var i = 0; i < s.points.length; i++) {
      final p = Offset(s.points[i].dx * size.width, s.points[i].dy * size.height);
      i == 0 ? path.moveTo(p.dx, p.dy) : path.lineTo(p.dx, p.dy);
    }
    if (s.points.length == 1) path.relativeLineTo(.1, 0);
    c.drawPath(path, paint);
  }
}

/// Draws one sticker and records its box for dragging.
void paintStoryItem(Canvas c, StoryItem item, Size size) {
  final u = size.width / 100;
  c.save();
  c.translate(item.x * size.width, item.y * size.height);
  c.rotate(item.rot);
  c.scale(item.scale);
  var w = 0.0, h = 0.0;
  void box(double bw, double bh, double radius, Color color, [double dy = 0]) =>
      c.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(0, dy), width: bw, height: bh), Radius.circular(radius)), Paint()..color = color);
  if (item.type == 'emoji') {
    w = h = 20 * u;
    _centre(c, _text(item.text, 17 * u), 0, 0);
  } else if (item.type == 'card') {
    w = 70 * u;
    h = 30 * u;
    box(w, h, 4 * u, Colors.white);
    final q = item.text.length > 34 ? '${item.text.substring(0, 34)}…' : item.text;
    _centre(c, _text(q, 4.6 * u, color: const Color(0xFF111827)), 0, -7 * u);
    box(60 * u, 10 * u, 5 * u, const Color(0xFFE5E7EB), 5 * u);
    _centre(c, _text(item.hint, 4 * u, color: const Color(0xFF6B7280), weight: FontWeight.w700), 0, 5 * u);
  } else {
    final p = _text(item.text, (item.type == 'label' ? 5.4 : 7) * u, color: item.color, shadow: item.bg == null);
    w = p.width + 7 * u;
    h = p.height + 3.5 * u;
    if (item.bg != null) box(w, h, math.min(h / 2, 5 * u), item.bg!);
    _centre(c, p, 0, 0);
  }
  c.restore();
  item.w = w * item.scale;
  item.h = h * item.scale;
}
