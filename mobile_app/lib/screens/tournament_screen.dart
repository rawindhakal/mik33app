import '../widgets/chat_strip.dart';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'me_screen.dart';

String tournamentTimeLeft(String? iso) {
  final end = DateTime.tryParse(iso ?? '');
  if (end == null) return '';
  final d = end.difference(DateTime.now());
  if (d.isNegative) return 'ending';
  return d.inDays > 0 ? '${d.inDays}d ${d.inHours % 24}h left' : '${d.inHours}h ${d.inMinutes % 60}m left';
}

/// Weekly room-vs-room standings.
class TournamentScreen extends StatefulWidget {
  final AppState app;
  const TournamentScreen({super.key, required this.app});

  @override
  State<TournamentScreen> createState() => _TournamentScreenState();
}

class _TournamentScreenState extends State<TournamentScreen> {
  Map<String, dynamic>? _data;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/community/tournament');
      if (mounted) setState(() => _data = res);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  List<Map> _maps(String key) => ((_data?[key] as List?) ?? []).whereType<Map>().toList();

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final data = _data;
    final rooms = _maps('rooms');
    final mine = {for (final m in _maps('mine')) m['roomId']: m['points']};
    String medal(int i) => i < 3 ? const ['🥇', '🥈', '🥉'][i] : '${i + 1}.';
    Widget card(Widget child, {Color? border, VoidCallback? onTap}) => Container(
          margin: const EdgeInsets.only(bottom: 9),
          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: border ?? pal.border)),
          child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(16), child: Padding(padding: const EdgeInsets.all(13), child: child)),
        );
    return Scaffold(
      backgroundColor: pal.bg,
      appBar: AppBar(title: const Text('Room vs Room'), actions: shellActions(context, widget.app)),
      body: withChatStrip(widget.app, data == null
          ? Center(child: _error.isEmpty ? const CircularProgressIndicator() : Text(_error, style: TextStyle(color: pal.muted)))
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(12),
                children: [
                  card(Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(tournamentTimeLeft(data['endsAt']?.toString()), style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900)),
                      const SizedBox(height: 4),
                      Text(
                        'Play games in a room to score for it: 1 point a round, 2 more for a win (up to 60 a day per room). '
                        'Each player with ${data['minPoints']}+ points in a top-3 room gets ${(data['prizes'] as List).join(' / ')} 💳.',
                        style: TextStyle(color: pal.muted, fontSize: 12.5),
                      ),
                    ],
                  )),
                  if (rooms.isEmpty) card(Text('No points yet this week. Start a game in any public room.', style: TextStyle(color: pal.muted))),
                  for (var i = 0; i < rooms.length; i++)
                    card(
                      Row(
                        children: [
                          SizedBox(width: 34, child: Text(medal(i), style: TextStyle(fontSize: 18, color: pal.ink))),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('${rooms[i]['icon'] ?? '💬'} ${rooms[i]['name']}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                                Text(
                                  '${rooms[i]['players']} players · ${((rooms[i]['top'] as List?) ?? []).map((p) => (p as Map)['username']).join(', ')}'
                                  '${mine[rooms[i]['roomId']] != null ? ' · you: ${mine[rooms[i]['roomId']]}' : ''}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(color: pal.muted, fontSize: 12),
                                ),
                              ],
                            ),
                          ),
                          Text('${rooms[i]['points']}', style: const TextStyle(color: MigColors.orange, fontWeight: FontWeight.w900, fontSize: 18)),
                        ],
                      ),
                      border: mine[rooms[i]['roomId']] != null ? MigColors.brand : null,
                      onTap: () {
                        final id = (rooms[i]['roomId'] as num).toInt();
                        Navigator.of(context).popUntil((r) => r.isFirst);
                        widget.app.openRoomById(id);
                      },
                    ),
                  if (_maps('lastWeek').isNotEmpty)
                    card(Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Last week', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900)),
                        for (var i = 0; i < _maps('lastWeek').length; i++)
                          Text('${medal(i)} ${_maps('lastWeek')[i]['name']} · ${_maps('lastWeek')[i]['points']} pts', style: TextStyle(color: pal.muted)),
                      ],
                    )),
                ],
              ),
            )),
    );
  }
}
