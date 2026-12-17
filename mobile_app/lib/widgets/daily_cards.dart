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
          _streakTitle = '🔥 ${(r['streak'] as Map?)?['days'] ?? 1}-day streak';
          _streakSub = '$done/${missions.length} missions${ready > 0 ? ' · $ready to claim' : ''}';
        });
      }
    } catch (_) {}
    try {
      final t = await widget.app.api.get('/community/tournament');
      final rooms = (t['rooms'] as List?) ?? [];
      final top = rooms.isEmpty ? null : rooms.first as Map;
      if (mounted) {
        setState(() => _tourSub = '${top == null ? 'No leader yet' : '🥇 ${top['name']} · ${top['points']} pts'} · ${tournamentTimeLeft(t['endsAt']?.toString())}');
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    Widget card(String title, String sub, VoidCallback onTap) => Expanded(
          child: Material(
            color: pal.card,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: pal.border)),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.all(11),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 13.5)),
                    const SizedBox(height: 3),
                    Text(sub, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 11.5)),
                  ],
                ),
              ),
            ),
          ),
        );
    return Column(children: [
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          card(_streakTitle, _streakSub, widget.onOpenRewards),
          const SizedBox(width: 8),
          card('Room vs Room', _tourSub, () async {
            await Navigator.of(context).push(MaterialPageRoute(builder: (_) => TournamentScreen(app: widget.app)));
            _load();
          }),
        ],
      ),
      const SizedBox(height: 8),
      Row(children: [
        card('🎮 Game Lounge', 'Crash · Duels · Season Pass · Clans · Trivia', () async {
          await Navigator.of(context).push(MaterialPageRoute(builder: (_) => LoungeScreen(app: widget.app)));
          _load();
        }),
      ]),
    ]);
  }
}
