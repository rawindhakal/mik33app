import 'package:flutter/material.dart';

/// Paper colours of a text post's quote card: background and ink. The names match the server's CARD_STYLES.
const kCardStyles = <String, (Color, Color)>{
  'paper': (Color(0xFFFFF7D6), Color(0xFF4A3B12)),
  'sky': (Color(0xFFE3F2FF), Color(0xFF113A5C)),
  'rose': (Color(0xFFFFE8EC), Color(0xFF5C1F2E)),
  'mint': (Color(0xFFE7F7EA), Color(0xFF17452A)),
  'lilac': (Color(0xFFEFEAFF), Color(0xFF2F2266)),
  'peach': (Color(0xFFFFEDDE), Color(0xFF5A2F0E)),
  'memo': (Color(0xFFFBFBF4), Color(0xFF33422A)),
  'night': (Color(0xFF1F2937), Color(0xFFF8FAFC)),
};

/// The colours for a post: the style its author picked, else a steady one by id.
(Color, Color) cardColors(String style, int id) => kCardStyles[style] ?? kCardStyles.values.elementAt(id % 6);

class QuoteCard extends StatelessWidget {
  final String text, style;
  final int id;
  const QuoteCard({super.key, required this.text, this.style = '', this.id = 0});

  @override
  Widget build(BuildContext context) {
    final (bg, ink) = cardColors(style, id);
    return AspectRatio(
      aspectRatio: 4 / 5,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: CustomPaint(
          painter: style == 'memo' ? const _Ruled() : null,
          child: ColoredBox(
            color: style == 'memo' ? Colors.transparent : bg,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(text, maxLines: 7, overflow: TextOverflow.ellipsis, style: TextStyle(color: ink, fontWeight: FontWeight.w700, fontSize: 16, height: 1.4)),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Lined notebook paper.
class _Ruled extends CustomPainter {
  const _Ruled();
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = kCardStyles['memo']!.$1);
    final line = Paint()..color = const Color(0xFFDFE6CF);
    for (var y = 28.0; y < size.height; y += 28) {
      canvas.drawRect(Rect.fromLTWH(0, y, size.width, 1), line);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter old) => false;
}

/// Posts the user marked "Not interested" in this run, so lists already on screen drop them.
final ValueNotifier<Set<int>> hiddenPosts = ValueNotifier(<int>{});
