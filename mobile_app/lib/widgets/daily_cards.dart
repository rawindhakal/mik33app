import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../screens/tournament_screen.dart';
import '../screens/lounge_screen.dart';

/// Streak and tournament summaries on the Home tab.
class DailyCards extends StatefulWidget {
  final AppState app;
  final VoidCallback onOpenRewards;
  const DailyCards({super.key, required this.app, required this.onOpenRewards});

  @override
  State<DailyCards> createState() => _DailyCardsState();
}

class _DailyCardsState extends State<DailyCards> {
  String _streakTitle = 'Daily streak';
  String _streakSub = 'Loading…';
  String _tourSub = 'Loading…';
  String _tourMeta = '';
  double _progress = 0;
  int _ready = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/store/rewards');
      final missions = (r['missions'] as List?) ?? [];
      final done = missions.where((m) => (m as Map)['claimed'] == true || m['ready'] == true).length;
      final ready = (r['readyCount'] ?? 0) as num;
      if (mounted) {
        setState(() {
          _streakTitle = '${(r['streak'] as Map?)?['days'] ?? 1}-day streak';
          _streakSub = '$done of ${missions.length} missions done';
          _progress = missions.isEmpty ? 0 : done / missions.length;
          _ready = ready.toInt();
        });
      }
    } catch (_) {}
    try {
      final t = await widget.app.api.get('/community/tournament');
      final rooms = (t['rooms'] as List?) ?? [];
      final top = rooms.isEmpty ? null : rooms.first as Map;
      if (mounted) {
        setState(() {
          _tourSub = top == null ? 'No leader yet' : '🥇 ${top['name']}';
          _tourMeta = '${top == null ? '' : '${top['points']} pts · '}${tournamentTimeLeft(t['endsAt']?.toString())}';
        });
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    Widget badge(IconData icon, List<Color> colors) => Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight)),
          child: Icon(icon, color: Colors.white, size: 22),
        );
    Widget lines(String title, List<String> subs) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 14)),
            for (final s in subs) ...[
              const SizedBox(height: 2),
              Text(s, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 11.5)),
            ],
          ],
        );
    Widget card(Widget child, VoidCallback onTap) => Material(
          color: pal.card,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: pal.border)),
          child: InkWell(borderRadius: BorderRadius.circular(16), onTap: onTap, child: Padding(padding: const EdgeInsets.all(12), child: child)),
        );
    // Narrow phones: the icon sits above the text so the two tiles stay readable.
    final narrow = MediaQuery.sizeOf(context).width < 380;
    Widget tile(IconData icon, List<Color> colors, String title, List<String> subs, Widget Function() screen) => Expanded(
          child: card(
            narrow
                ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [badge(icon, colors), const SizedBox(height: 8), lines(title, subs)])
                : Row(children: [badge(icon, colors), const SizedBox(width: 10), Expanded(child: lines(title, subs))]),
            () async {
              await Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen()));
              _load();
            },
          ),
        );

    return Column(children: [
      card(
        Column(children: [
          Row(children: [
            badge(Icons.local_fire_department_rounded, const [Color(0xFFFB923C), Color(0xFFEF4444)]),
            const SizedBox(width: 10),
            Expanded(child: lines(_streakTitle, [_streakSub])),
            if (_ready > 0)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                decoration: BoxDecoration(color: const Color(0xFFF97316), borderRadius: BorderRadius.circular(999)),
                child: Text('Claim $_ready', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
              )
            else
              Icon(Icons.chevron_right_rounded, color: pal.muted),
          ]),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(value: _progress, minHeight: 6, color: const Color(0xFFF97316), backgroundColor: pal.border),
          ),
        ]),
        widget.onOpenRewards,
      ),
      const SizedBox(height: 8),
      IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          tile(Icons.emoji_events_rounded, const [Color(0xFFFBBF24), Color(0xFFD97706)], 'Room vs Room', [_tourSub, if (_tourMeta.isNotEmpty) _tourMeta],
              () => TournamentScreen(app: widget.app)),
          const SizedBox(width: 8),
          tile(Icons.sports_esports_rounded, const [Color(0xFFA78BFA), Color(0xFF6D28D9)], 'Game Lounge', const ['Crash · Duels', 'Season Pass · Clans'],
              () => LoungeScreen(app: widget.app)),
        ]),
      ),
    ]);
  }
}
