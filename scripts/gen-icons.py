#!/usr/bin/env python3
"""mig33's own icon set. Edit here, run `python3 scripts/gen-icons.py`.

Writes public/js/icons.js and mobile_app/lib/widgets/mig_icons.dart. Paths use only
absolute M L H V C Q Z so the Android painter can read them. Each icon is a stroked
line drawing with an optional soft "tint" shape behind it.
"""
import pathlib

K = 0.5523


def circle(x, y, r):
    k = r * K
    n = lambda v: f"{v:.2f}".rstrip('0').rstrip('.')
    return (f"M{n(x+r)} {n(y)}C{n(x+r)} {n(y+k)} {n(x+k)} {n(y+r)} {n(x)} {n(y+r)}"
            f"C{n(x-k)} {n(y+r)} {n(x-r)} {n(y+k)} {n(x-r)} {n(y)}"
            f"C{n(x-r)} {n(y-k)} {n(x-k)} {n(y-r)} {n(x)} {n(y-r)}"
            f"C{n(x+k)} {n(y-r)} {n(x+r)} {n(y-k)} {n(x+r)} {n(y)}Z")


def box(x, y, w, h, r):
    return (f"M{x+r} {y}H{x+w-r}Q{x+w} {y} {x+w} {y+r}V{y+h-r}Q{x+w} {y+h} {x+w-r} {y+h}"
            f"H{x+r}Q{x} {y+h} {x} {y+h-r}V{y+r}Q{x} {y} {x+r} {y}Z")


def dot(x, y):
    return circle(x, y, .55)


STAR = "M12 3.5L14.6 9L20.5 9.8L16.2 13.9L17.3 19.8L12 17L6.7 19.8L7.8 13.9L3.5 9.8L9.4 9Z"
HEART = "M12 20C6 16 3 12.5 3 9C3 6.4 5 4.5 7.5 4.5C9.4 4.5 11 5.6 12 7.2C13 5.6 14.6 4.5 16.5 4.5C19 4.5 21 6.4 21 9C21 12.5 18 16 12 20Z"
BUBBLE = "M4 10Q4 4.5 11 4.5H13Q20.5 4.5 20.5 11Q20.5 17.5 13 17.5H9L4.5 20.5L5.2 16.2Q4 14.2 4 10Z"
SHIELD = "M12 3L19.5 6V11C19.5 16 16.5 19.3 12 21C7.5 19.3 4.5 16 4.5 11V6Z"
BOLT = "M13.5 2.8L5.5 13.5H11L10.2 21.2L18.5 10.2H12.8Z"
PIN = "M12 21.2C8 16.8 5.5 13.5 5.5 10C5.5 6.2 8.4 3.3 12 3.3C15.6 3.3 18.5 6.2 18.5 10C18.5 13.5 16 16.8 12 21.2Z"

# name: (stroke, tint)
ICONS = {
    'home': ("M4 11L12 4L20 11V19Q20 20.5 18.5 20.5H5.5Q4 20.5 4 19ZM9.5 20.5V15.5Q9.5 13.5 12 13.5Q14.5 13.5 14.5 15.5V20.5", "M4 11L12 4L20 11V20.5H4Z"),
    'friends': (circle(9, 8.5, 3.5) + "M2.8 19.5C3.2 15.8 5.8 14 9 14C12.2 14 14.8 15.8 15.2 19.5" + "M16 5.5C18 6 19 7.3 19 8.8C19 10.3 18 11.6 16 12M17.5 14.5C19.8 15.3 21 17 21.2 19.5", circle(9, 8.5, 3.5)),
    'rooms': ("M3.5 8.5Q3.5 4 8 4H11Q15.5 4 15.5 8.5Q15.5 13 11 13H8L4.5 15.5L5 12Q3.5 10.8 3.5 8.5Z" + "M17.5 9Q20.5 9.8 20.5 13.5Q20.5 15.8 19 17L19.5 20.5L16 18H13Q10.5 18 9.5 16", "M3.5 8.5Q3.5 4 8 4H11Q15.5 4 15.5 8.5Q15.5 13 11 13H8L4.5 15.5L5 12Q3.5 10.8 3.5 8.5Z"),
    'chats': (BUBBLE + dot(8.5, 11) + dot(12, 11) + dot(15.5, 11), BUBBLE),
    'bell': ("M6 16V10.5C6 7 8.5 4.5 12 4.5C15.5 4.5 18 7 18 10.5V16L19.5 18H4.5ZM10 20.5Q12 22 14 20.5M12 2.8V4.5", "M6 16V10.5C6 7 8.5 4.5 12 4.5C15.5 4.5 18 7 18 10.5V16Z"),
    'menu': ("M4 7H20M4 12H14M4 17H18", ""),
    'search': (circle(10.5, 10.5, 6) + "M15 15L20 20", circle(10.5, 10.5, 6)),
    'gift': (box(4, 10, 16, 10, 2) + box(3, 7, 18, 3, 1) + "M12 7V20M12 7C9 7 7 6 7.5 4.5C8.2 2.8 11 3.5 12 7C13 3.5 15.8 2.8 16.5 4.5C17 6 15 7 12 7", box(4, 10, 16, 10, 2)),
    'smile': (circle(12, 12, 8.8) + "M8.2 14Q12 18 15.8 14" + dot(9, 9.8) + dot(15, 9.8), circle(12, 12, 8.8)),
    'camera': ("M3.5 9Q3.5 7 5.5 7H7.5L9 4.8H15L16.5 7H18.5Q20.5 7 20.5 9V17.5Q20.5 19.5 18.5 19.5H5.5Q3.5 19.5 3.5 17.5Z" + circle(12, 13, 3.6), circle(12, 13, 3.6)),
    'image': (box(3.5, 4.5, 17, 15, 3) + circle(9, 9.5, 1.6) + "M4 17L9.5 12.5L13 15.5L16 13L20.5 17", box(3.5, 4.5, 17, 15, 3)),
    'flip': ("M4.5 10C5.5 6.5 8.5 4.5 12 4.5C15 4.5 17.5 6 19 8.5M19.5 4.5V8.8H15.2M19.5 14C18.5 17.5 15.5 19.5 12 19.5C9 19.5 6.5 18 5 15.5M4.5 19.5V15.2H8.8", ""),
    'send': ("M3.5 11.5L20.5 4L14 20.5L11 13.5ZM11 13.5L20.5 4", "M3.5 11.5L20.5 4L14 20.5L11 13.5Z"),
    'pin': (PIN + circle(12, 10, 2.4), PIN),
    'radar': (circle(12, 12, 8.8) + circle(12, 12, 4.5) + "M12 12L18 6" + dot(15, 15), circle(12, 12, 4.5)),
    'globe': (circle(12, 12, 8.8) + "M3.2 12H20.8M12 3.2C9.5 6 8.5 9 8.5 12C8.5 15 9.5 18 12 20.8C14.5 18 15.5 15 15.5 12C15.5 9 14.5 6 12 3.2", circle(12, 12, 8.8)),
    'buzz': (BOLT, BOLT),
    'store': ("M4 9L5.5 4.5H18.5L20 9C20 12 16 12 16 9C16 12 12 12 12 9C12 12 8 12 8 9C8 12 4 12 4 9ZM5.5 12V19.5H18.5V12M10 19.5V15H14V19.5", "M4 9L5.5 4.5H18.5L20 9Z"),
    'palette': ("M12 3.5C7 3.5 3.5 7.2 3.5 12C3.5 16.8 7.3 20.5 12 20.5C14 20.5 13.8 19 13.3 18C12.8 16.8 13.6 15.5 15 15.5H17.5C19.5 15.5 20.5 14 20.5 12C20.5 7.2 17 3.5 12 3.5Z" + dot(8, 10) + dot(12, 7.5) + dot(16, 10) + dot(8, 14.5), circle(12, 12, 6)),
    'trophy': ("M7 4H17V9C17 12.5 15 14.5 12 14.5C9 14.5 7 12.5 7 9ZM7 6H4V7.5C4 9.5 5.5 11 7.5 11M17 6H20V7.5C20 9.5 18.5 11 16.5 11M12 14.5V18M8 20.5H16M9.5 18H14.5", "M7 4H17V9C17 12.5 15 14.5 12 14.5C9 14.5 7 12.5 7 9Z"),
    'megaphone': ("M4 10V14H7.5L17.5 19V5L7.5 10ZM7.5 14L9 20H11.5L10.5 15M20 9.5Q21.5 12 20 14.5", "M7.5 10L17.5 5V19L7.5 14Z"),
    'user': (circle(12, 8.2, 4) + "M4.5 20C5 15.8 8 14 12 14C16 14 19 15.8 19.5 20", circle(12, 8.2, 4)),
    'wallet': (box(3.5, 6, 17, 13.5, 3) + "M6 6L15.5 3.5L17 6M15 11H20.5V15H15Q13 15 13 13Q13 11 15 11Z", box(3.5, 6, 17, 13.5, 3)),
    'coin': (circle(12, 12, 8.8) + "M15 9.2C14 8 12.5 7.8 11.3 8.2C9.8 8.7 9.8 10.8 11.3 11.4L13.2 12.2C15 13 14.8 15.2 13.1 15.8C11.6 16.3 10 15.9 9 14.7M12 6.2V8M12 16V17.8", circle(12, 12, 8.8)),
    'shield': (SHIELD + "M8.8 12L11 14.2L15.5 9.5", SHIELD),
    'settings': (circle(12, 12, 3) + "M10.5 3.5H13.5L14 6L16.2 7.2L18.7 6.4L20.2 9L18.2 10.8V13.2L20.2 15L18.7 17.6L16.2 16.8L14 18L13.5 20.5H10.5L10 18L7.8 16.8L5.3 17.6L3.8 15L5.8 13.2V10.8L3.8 9L5.3 6.4L7.8 7.2L10 6Z", circle(12, 12, 3)),
    'help': (circle(12, 12, 8.8) + "M9.5 9.5C9.8 6.5 14.7 6.6 14.5 9.6C14.4 11.5 12 11.5 12 14" + dot(12, 17), circle(12, 12, 8.8)),
    'phone': (box(6.5, 3, 11, 18, 3) + "M10.5 17.8H13.5", box(6.5, 3, 11, 18, 3)),
    'link': ("M10 14C8.5 12.5 8.5 10.5 10 9L13 6C14.5 4.5 17 4.5 18.5 6C20 7.5 20 10 18.5 11.5L16.8 13.2M14 10C15.5 11.5 15.5 13.5 14 15L11 18C9.5 19.5 7 19.5 5.5 18C4 16.5 4 14 5.5 12.5L7.2 10.8", ""),
    'star': (STAR, STAR),
    'heart': (HEART, HEART),
    'comment': (BUBBLE, BUBBLE),
    'lock': (box(5, 10.5, 14, 10, 2.5) + "M8 10.5V8C8 5.5 9.8 3.8 12 3.8C14.2 3.8 16 5.5 16 8V10.5M12 14.5V16.5", box(5, 10.5, 14, 10, 2.5)),
    'close': ("M6 6L18 18M18 6L6 18", ""),
    'plus': ("M12 5V19M5 12H19", ""),
    'check': ("M5 12.5L10 17.5L19 7", ""),
    'edit': ("M4.5 19.5L5.5 15L15.8 4.7Q17 3.5 18.5 5L19 5.5Q20.5 7 19.3 8.2L9 18.5ZM13.5 7L17 10.5", ""),
    'trash': ("M4.5 6.5H19.5M9 6.5V4H15V6.5M6.5 6.5L7.5 20H16.5L17.5 6.5M10 10.5V16M14 10.5V16", "M6.5 6.5H17.5L16.5 20H7.5Z"),
    'eye': ("M2.8 12C5 7.8 8.2 5.8 12 5.8C15.8 5.8 19 7.8 21.2 12C19 16.2 15.8 18.2 12 18.2C8.2 18.2 5 16.2 2.8 12Z" + circle(12, 12, 2.8), circle(12, 12, 2.8)),
    'sun': (circle(12, 12, 4) + "M12 2.8V5M12 19V21.2M2.8 12H5M19 12H21.2M5.5 5.5L7 7M17 17L18.5 18.5M18.5 5.5L17 7M7 17L5.5 18.5", circle(12, 12, 4)),
    'moon': ("M19.5 14.5C18.5 15 17.3 15.2 16 15.2C11.8 15.2 8.8 12.2 8.8 8C8.8 6.7 9 5.5 9.5 4.5C6 5.8 3.5 8.8 3.5 12.5C3.5 17 7.2 20.5 11.8 20.5C15.4 20.5 18.4 18 19.5 14.5Z", ""),
    'flame': ("M12 21C8 21 5.5 18.3 5.5 14.8C5.5 11.5 8 9.8 9 7C10.5 8 11 9.5 11 11C13 9.5 13.8 6.5 13 3.2C16.5 5.5 18.5 9.8 18.5 14.2C18.5 18.3 16 21 12 21Z", "M12 21C10 21 9 19.5 9 17.8C9 16 11 15 12 13C13.5 14.5 15 15.8 15 17.8C15 19.5 14 21 12 21Z"),
    'game': ("M7.5 7H16.5C19.5 7 21 10.5 21 14C21 17 20 18.5 18.5 18.5C16.5 18.5 16 16 14.5 16H9.5C8 16 7.5 18.5 5.5 18.5C4 18.5 3 17 3 14C3 10.5 4.5 7 7.5 7ZM8 10V13.5M6.2 11.8H9.8" + dot(15, 10.8) + dot(17, 13), "M7.5 7H16.5C19.5 7 21 10.5 21 14H3C3 10.5 4.5 7 7.5 7Z"),
    'dice': (box(4, 4, 16, 16, 4) + dot(8.5, 8.5) + dot(12, 12) + dot(15.5, 15.5) + dot(15.5, 8.5) + dot(8.5, 15.5), box(4, 4, 16, 16, 4)),
    'cards': (box(4, 6.5, 10, 14, 2) + "M10 6.5L11 4Q11.5 3 12.8 3.4L19 5.7Q20.2 6.2 19.8 7.5L16 17.5L14 16.8", box(4, 6.5, 10, 14, 2)),
    'crown': ("M4 18L3 7.5L8.5 11.5L12 4.5L15.5 11.5L21 7.5L20 18ZM4.5 21H19.5", "M4 18L3 7.5L8.5 11.5L12 4.5L15.5 11.5L21 7.5L20 18Z"),
    'swords': ("M4 4H8L18 14M4 4V8L14 18M20 4H16L13 7M20 4V8L17 11M11 13L6 18M12 19L16.5 14.5M4.5 16.5L7.5 19.5M16.5 16.5L19.5 19.5M14.5 17.5L18 21", ""),
    'bat': ("M14.5 3.5L20.5 9.5L10 19L5 14ZM6.5 16.5L3.5 20.5" + circle(18, 18, 2.2), "M14.5 3.5L20.5 9.5L10 19L5 14Z"),
    'chart': ("M4 4V20H20M8 16V11M12.5 16V7M17 16V13", box(10.8, 7, 3.4, 9, 1)),
    'target': (circle(12, 12, 8.8) + circle(12, 12, 5) + circle(12, 12, 1.4), circle(12, 12, 5)),
    'bot': (box(5, 8, 14, 11, 3.5) + "M12 8V4.5M2.8 12.5V15M21.2 12.5V15M9.5 16H14.5" + circle(12, 3.8, 1) + dot(9, 12.5) + dot(15, 12.5), box(5, 8, 14, 11, 3.5)),
    'ledger': (box(5, 3.5, 14, 17, 2.5) + "M9 3.5V20.5M12 8H16M12 12H16M12 16H14", box(5, 3.5, 4, 17, 1)),
    'key': (circle(8, 15, 4.5) + "M11.2 11.8L20 3.5M16 7.5L19 10.5M13.8 9.5L16 11.7", circle(8, 15, 4.5)),
    'scroll': (box(5, 3.5, 14, 17, 3) + "M9 8H15M9 12H15M9 16H12.5", box(5, 3.5, 14, 17, 3)),
    'box': ("M12 3L20 7V16.5L12 21L4 16.5V7ZM4 7L12 11.5L20 7M12 11.5V21M8 5L16 9.2", "M12 3L20 7L12 11.5L4 7Z"),
    'server': (box(4, 4, 16, 7, 2) + box(4, 13, 16, 7, 2) + dot(8, 7.5) + dot(8, 16.5) + "M12 7.5H16M12 16.5H16", box(4, 4, 16, 7, 2)),
    'refresh': ("M19.5 12C19.5 16.2 16.2 19.5 12 19.5C7.8 19.5 4.5 16.2 4.5 12C4.5 7.8 7.8 4.5 12 4.5C14.8 4.5 17 6 18.5 8M19.5 3.8V8.5H14.8", ""),
    'logout': ("M10 4H6.5Q4.5 4 4.5 6V18Q4.5 20 6.5 20H10M14.5 8L19 12L14.5 16M19 12H9", ""),
    'external': ("M13 4.5H19.5V11M19.5 4.5L11 13M17 14V17.5Q17 19.5 15 19.5H6.5Q4.5 19.5 4.5 17.5V9Q4.5 7 6.5 7H10", ""),
    'down': ("M12 4V17M6 11.5L12 17.5L18 11.5M5 20.5H19", ""),
}

ROOT = pathlib.Path(__file__).resolve().parent.parent
head = '// Generated by scripts/gen-icons.py — edit that file, not this one.\n'

js = head + "const ICONS = {\n" + ''.join(f"  {k}: ['{s}', '{t}'],\n" for k, (s, t) in ICONS.items()) + r"""};

export function icon(name, size = 20) {
  const [line, tint] = ICONS[name] || ICONS.star;
  return `<svg class="mi mi-${name}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${tint ? `<path class="mi-tint" d="${tint}"/>` : ''}<path class="mi-line" d="${line}"/></svg>`;
}

// Static pages mark icon slots with data-icon="name".
export function hydrateIcons(root = document) {
  for (const n of root.querySelectorAll('[data-icon]')) {
    n.innerHTML = icon(n.dataset.icon, Number(n.dataset.size) || 20);
    n.removeAttribute('data-icon');
  }
}
"""
(ROOT / 'public/js/icons.js').write_text(js)

dart = head + """import 'dart:math' as math;
import 'package:flutter/material.dart';

const _icons = <String, List<String>>{
""" + ''.join(f"  '{k}': ['{s}', '{t}'],\n" for k, (s, t) in ICONS.items()) + r"""};

final _cache = <String, Path>{};

Path _parse(String d) => _cache.putIfAbsent(d, () {
      final path = Path();
      var x = 0.0, y = 0.0, startX = 0.0, startY = 0.0;
      for (final m in RegExp(r'([MLHVCQZ])([^MLHVCQZ]*)').allMatches(d)) {
        final c = m[1]!;
        final n = RegExp(r'-?\d*\.?\d+').allMatches(m[2]!).map((e) => double.parse(e[0]!)).toList();
        if (c == 'Z') {
          path.close();
          x = startX;
          y = startY;
          continue;
        }
        final step = c == 'C' ? 6 : c == 'Q' ? 4 : (c == 'H' || c == 'V') ? 1 : 2;
        for (var i = 0; i + step <= n.length; i += step) {
          if (c == 'C') {
            path.cubicTo(n[i], n[i + 1], n[i + 2], n[i + 3], x = n[i + 4], y = n[i + 5]);
          } else if (c == 'Q') {
            path.quadraticBezierTo(n[i], n[i + 1], x = n[i + 2], y = n[i + 3]);
          } else if (c == 'M' && i == 0) {
            path.moveTo(x = startX = n[i], y = startY = n[i + 1]);
          } else {
            if (c == 'H') {
              x = n[i];
            } else if (c == 'V') {
              y = n[i];
            } else {
              x = n[i];
              y = n[i + 1];
            }
            path.lineTo(x, y);
          }
        }
      }
      return path;
    });

/// One of mig33's own icons; takes its size and colour from [IconTheme] by default.
class MigIcon extends StatelessWidget {
  final String name;
  final double? size;
  final Color? color;
  const MigIcon(this.name, {super.key, this.size, this.color});

  @override
  Widget build(BuildContext context) {
    final theme = IconTheme.of(context);
    final s = size ?? theme.size ?? 22;
    return SizedBox(
      width: s,
      height: s,
      child: CustomPaint(painter: _MigIconPainter(name, color ?? theme.color ?? const Color(0xFF0B5D84))),
    );
  }
}

class _MigIconPainter extends CustomPainter {
  final String name;
  final Color color;
  _MigIconPainter(this.name, this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final data = _icons[name] ?? _icons['star']!;
    canvas.scale(math.min(size.width, size.height) / 24);
    if (data[1].isNotEmpty) {
      canvas.drawPath(_parse(data[1]), Paint()..color = color.withValues(alpha: color.a * .22));
    }
    canvas.drawPath(
      _parse(data[0]),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.8
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_MigIconPainter old) => old.name != name || old.color != color;
}
"""
(ROOT / 'mobile_app/lib/widgets/mig_icons.dart').write_text(dart)
print(len(ICONS), 'icons')
