import 'package:flutter/material.dart';

/// Level mascots: an egg that hatches and a little creature that evolves from level 1 to 1000.
/// Shown beside the level in profiles, lists and the sidebar (never inside chatrooms).
const _starts = [1, 5, 10, 25, 50, 100, 200, 350, 500, 700, 900, 1000];
const _names = ['Egg', 'Hatching', 'Sunny', 'Ember', 'Ruby', 'Leafy', 'Skyler', 'Violet', 'Blossom', 'Golden', 'Shadow', 'Legend'];

int mascotTier(int level) {
  final lv = level.clamp(1, 1000);
  var t = 0;
  for (var i = 0; i < _starts.length; i++) {
    if (lv >= _starts[i]) t = i;
  }
  return t;
}

String mascotName(int level) => _names[mascotTier(level)];

class LevelMascot extends StatelessWidget {
  final int level;
  final double size;
  const LevelMascot({super.key, required this.level, this.size = 28});

  @override
  Widget build(BuildContext context) {
    final lv = level.clamp(1, 1000);
    final t = mascotTier(lv);
    final fs = (size * (lv >= 100 ? 0.2 : 0.26)).clamp(8.0, 40.0);
    return Tooltip(
      message: 'Level $lv · ${mascotName(lv)}',
      child: SizedBox(
        width: size,
        height: size,
        child: Stack(
          clipBehavior: Clip.none,
          alignment: Alignment.topCenter,
          children: [
            Positioned.fill(child: Image.asset('assets/levels/m$t.png', fit: BoxFit.contain, filterQuality: FilterQuality.medium)),
            if (t >= 2)
              Positioned(
                top: -size * 0.04,
                child: Container(
                  padding: EdgeInsets.symmetric(horizontal: size * 0.1, vertical: 0),
                  constraints: BoxConstraints(minWidth: size * 0.34),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF97316),
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: Colors.white, width: 1.4),
                  ),
                  child: Text('$lv', textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontSize: fs, fontWeight: FontWeight.w800, height: 1.35)),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
