import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import 'how_to.dart';

/// 1-v-1 duels from a player's profile — same games, stakes and look as the web Challenge flow.
class _DuelGame {
  final String key, icon, name, desc;
  final Color a, b;
  const _DuelGame(this.key, this.icon, this.name, this.desc, this.a, this.b);
}

const _games = <_DuelGame>[
  _DuelGame('ttt', '❌⭕', 'Tic-Tac-Toe', 'Classic 3 in a row', Color(0xFF6366F1), Color(0xFF06B6D4)),
  _DuelGame('c4', '🔴🟡', 'Connect 4', 'Drop discs, link four', Color(0xFFEF4444), Color(0xFFF59E0B)),
  _DuelGame('dice', '🎲', 'Dice Duel', 'Highest roll wins', Color(0xFF10B981), Color(0xFF06B6D4)),
  _DuelGame('rps', '✊✋✌️', 'Rock Paper Scissors', 'Read your rival', Color(0xFFEC4899), Color(0xFF8B5CF6)),
  _DuelGame('ludo', '🎲♟️', 'Ludo', 'Race your tokens home', Color(0xFF3B82F6), Color(0xFF22C55E)),
  _DuelGame('bagh', '🐯🐐', 'Bagh-Chal', 'Tigers vs goats', Color(0xFFF97316), Color(0xFFEAB308)),
];
_DuelGame _gameOf(String? k) => _games.firstWhere((g) => g.key == k, orElse: () => _games.first);

String _fmt(num n) => n.toInt().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',');

// ─────────────────────────── Challenge sheet ───────────────────────────

void showChallengeSheet(BuildContext context, AppState app, {required int userId, required String name}) {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: const Color(0xFF0B1020),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: _ChallengeSheet(app: app, userId: userId, name: name),
    ),
  );
}

class _ChallengeSheet extends StatefulWidget {
  final AppState app;
  final int userId;
  final String name;
  const _ChallengeSheet({required this.app, required this.userId, required this.name});
  @override
  State<_ChallengeSheet> createState() => _ChallengeSheetState();
}

class _ChallengeSheetState extends State<_ChallengeSheet> {
  String _game = 'ttt';
  final _stake = TextEditingController(text: '0');
  String _err = '';
  bool _busy = false;

  @override
  void dispose() {
    _stake.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() { _busy = true; _err = ''; });
    final r = await widget.app.baccaratEmit('duel:challenge', {'toUserId': widget.userId, 'game': _game, 'stake': int.tryParse(_stake.text.trim()) ?? 0});
    if (!mounted) return;
    if (r['error'] != null) {
      setState(() { _busy = false; _err = '${r['error']}'; });
    } else {
      if (r['duel'] is Map) widget.app.duel.value = Map<String, dynamic>.from(r['duel'] as Map);
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(4)))),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: Text('⚔️ Challenge ${widget.name}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900))),
            TextButton.icon(
              onPressed: () => showHowTo(context, widget.app.api.baseUrl, id: _game == 'dice' ? 'duel-dice' : _game),
              icon: const Icon(Icons.help_outline_rounded, size: 18),
              label: const Text('How to play'),
            ),
          ]),
          const SizedBox(height: 12),
          GridView.count(
            crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: 2.1,
            children: [
              for (final g in _games)
                GestureDetector(
                  onTap: () => setState(() => _game = g.key),
                  child: AnimatedOpacity(
                    duration: const Duration(milliseconds: 150),
                    opacity: _game == g.key ? 1 : .6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(colors: [g.a, g.b]),
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: _game == g.key ? Colors.white : Colors.transparent, width: 3),
                        boxShadow: _game == g.key ? const [BoxShadow(color: Colors.black38, blurRadius: 12, offset: Offset(0, 5))] : null,
                      ),
                      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Text(g.icon, style: const TextStyle(fontSize: 22)),
                        Text(g.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12.5)),
                        Text(g.desc, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white70, fontSize: 10)),
                      ]),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 14),
          Row(children: [
            const Text('Stake each', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
            const SizedBox(width: 10),
            SizedBox(
              width: 92,
              child: TextField(
                controller: _stake,
                keyboardType: TextInputType.number,
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800),
                decoration: InputDecoration(
                  isDense: true, filled: true, fillColor: Colors.white12,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                ),
              ),
            ),
          ]),
          const SizedBox(height: 8),
          Wrap(spacing: 8, children: [
            for (final n in const [0, 100, 500, 1000])
              GestureDetector(
                onTap: () => setState(() => _stake.text = '$n'),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
                  decoration: BoxDecoration(color: Colors.white12, borderRadius: BorderRadius.circular(99)),
                  child: Text(n == 0 ? 'Free' : '$n', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                ),
              ),
          ]),
          if (_err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_err, style: const TextStyle(color: Color(0xFFFCA5A5), fontWeight: FontWeight.w700))),
          const SizedBox(height: 14),
          Row(children: [
            Expanded(child: OutlinedButton(style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white24), padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))), onPressed: () => Navigator.pop(context), child: const Text('Cancel'))),
            const SizedBox(width: 10),
            Expanded(child: FilledButton(style: FilledButton.styleFrom(backgroundColor: const Color(0xFFEA580C), padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))), onPressed: _busy ? null : _send, child: const Text('Send challenge', style: TextStyle(fontWeight: FontWeight.w800)))),
          ]),
        ]),
      ),
    );
  }
}

// ─────────────────────────── Duel overlay ───────────────────────────

/// Sits above the whole app and paints the live duel, wherever the player is.
class DuelHost extends StatelessWidget {
  final AppState app;
  final Widget child;
  const DuelHost({super.key, required this.app, required this.child});

  @override
  Widget build(BuildContext context) {
    return Stack(children: [
      child,
      ValueListenableBuilder<Map<String, dynamic>?>(
        valueListenable: app.duel,
        builder: (_, d, _) {
          if (d == null) return const SizedBox.shrink();
          return Positioned.fill(
            child: Material(
              color: const Color(0xB8050A14),
              child: SafeArea(child: Center(child: SingleChildScrollView(padding: const EdgeInsets.all(14), child: _DuelCard(key: ValueKey(d['id']), app: app, d: d)))),
            ),
          );
        },
      ),
    ]);
  }
}

class _DuelCard extends StatefulWidget {
  final AppState app;
  final Map<String, dynamic> d;
  const _DuelCard({super.key, required this.app, required this.d});
  @override
  State<_DuelCard> createState() => _DuelCardState();
}

class _DuelCardState extends State<_DuelCard> {
  String _err = '';
  int? _baghSel;

  Map<String, dynamic> get d => widget.d;
  int get you => (d['you'] as num?)?.toInt() ?? 0;
  String get status => '${d['status']}';
  List get players => (d['players'] as List?) ?? const [];
  String _pname(int i) => i >= 0 && i < players.length ? '${(players[i] as Map)['name']}' : '?';

  Future<void> _send(String ev, [Map<String, dynamic> extra = const {}]) async {
    final r = await widget.app.baccaratEmit(ev, {'id': d['id'], ...extra});
    if (mounted) setState(() => _err = r['error'] == null ? '' : '${r['error']}');
  }

  void _close() => widget.app.duel.value = null;

  @override
  Widget build(BuildContext context) {
    final g = _gameOf('${d['game']}');
    final live = status == 'live';
    final done = status == 'done';
    final turn = (d['turn'] as num?)?.toInt();
    final stake = (d['stake'] as num?)?.toInt() ?? 0;

    Widget who(int i) {
      final me = i == you;
      final act = live && turn == i;
      final won = done && (d['winner'] as num?)?.toInt() == i;
      return Expanded(
        child: Column(children: [
          AnimatedContainer(
            duration: const Duration(milliseconds: 250),
            width: 46, height: 46, alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle, color: Colors.black26,
              border: Border.all(color: won ? const Color(0xFFFDE047) : act ? Colors.white : Colors.white38, width: act || won ? 4 : 3),
              boxShadow: act ? const [BoxShadow(color: Colors.white54, blurRadius: 14)] : null,
            ),
            child: Text(_pname(i).isEmpty ? '?' : _pname(i).substring(0, 1).toUpperCase(), style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w900)),
          ),
          const SizedBox(height: 3),
          Text(_pname(i), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12)),
          Text(me ? 'you' : ' ', style: const TextStyle(color: Colors.white70, fontSize: 10)),
        ]),
      );
    }

    final opp = _pname(1 - (you < 0 ? 0 : you));
    Widget body;
    if (status == 'invite') {
      body = you == 1
          ? Column(children: [
              Text.rich(TextSpan(style: const TextStyle(color: Colors.white, fontSize: 14), children: [
                TextSpan(text: _pname(0), style: const TextStyle(fontWeight: FontWeight.w900)),
                const TextSpan(text: ' challenges you to '),
                TextSpan(text: '${d['title']}', style: const TextStyle(fontWeight: FontWeight.w900)),
                if (stake > 0) TextSpan(text: ' for ${_fmt(stake)} each'),
              ]), textAlign: TextAlign.center),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: _ghost('Decline', () => _send('duel:decline'))),
                const SizedBox(width: 10),
                Expanded(child: _primary('Accept', () => _send('duel:accept'))),
              ]),
            ])
          : Column(children: [
              Text('Waiting for $opp to accept…', style: const TextStyle(color: Colors.white, fontSize: 14)),
              const SizedBox(height: 10),
              _ghost('Cancel', () => _send('duel:decline')),
            ]);
    } else {
      switch ('${d['game']}') {
        case 'ttt': body = _ttt(); break;
        case 'c4': body = _c4(); break;
        case 'dice': body = _dice(); break;
        case 'rps': body = _rps(); break;
        case 'ludo': body = _ludo(); break;
        case 'bagh': body = _bagh(); break;
        default: body = const SizedBox.shrink();
      }
    }

    Widget foot = const SizedBox.shrink();
    if (done) {
      final w = (d['winner'] as num?)?.toInt() ?? -1;
      final payout = (d['payout'] as num?)?.toInt() ?? 0;
      foot = Container(
        margin: const EdgeInsets.only(top: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Colors.white10, borderRadius: BorderRadius.circular(16)),
        child: Column(children: [
          Text(w == -1 ? '🤝 ${d['reason'] ?? 'Draw'}' : w == you ? '🏆 You won! ${payout > 0 ? '+${_fmt(payout)}' : ''}' : '😞 You lost', style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900)),
          if ('${d['reason'] ?? ''}'.isNotEmpty && w != -1) Text('${d['reason']}', style: const TextStyle(color: Colors.white60, fontSize: 12)),
          const SizedBox(height: 8),
          SizedBox(width: double.infinity, child: _primary('Close', _close)),
        ]),
      );
    }

    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 380),
      child: Container(
        decoration: BoxDecoration(
          color: const Color(0xFF0B1020), borderRadius: BorderRadius.circular(20),
          border: Border.all(color: Colors.white12),
          boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 40, offset: Offset(0, 20))],
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [g.a, g.b])),
            child: Column(children: [
              Row(children: [
                Expanded(child: Text('${g.icon} ${d['title'] ?? g.name}', style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w900))),
                if (live)
                  TextButton(
                    style: TextButton.styleFrom(backgroundColor: Colors.black26, foregroundColor: Colors.white, minimumSize: const Size(0, 30), padding: const EdgeInsets.symmetric(horizontal: 12)),
                    onPressed: () => _send('duel:resign'), child: const Text('Resign', style: TextStyle(fontSize: 12)),
                  ),
              ]),
              const SizedBox(height: 10),
              Row(children: [
                who(0),
                Column(children: [
                  const Text('VS', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 18, shadows: [Shadow(color: Colors.black38, blurRadius: 8)])),
                  if (stake > 0)
                    Container(
                      margin: const EdgeInsets.only(top: 4), padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: Colors.black38, borderRadius: BorderRadius.circular(99)),
                      child: Text('🏆 ${_fmt(stake * 2)}', style: const TextStyle(color: Color(0xFFFDE68A), fontSize: 11, fontWeight: FontWeight.w800)),
                    ),
                ]),
                who(1),
              ]),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (live && turn != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(turn == you ? 'Your turn' : '$opp’s turn', textAlign: TextAlign.center, style: TextStyle(color: turn == you ? const Color(0xFFFDE047) : Colors.white60, fontWeight: FontWeight.w800, fontSize: 12)),
                ),
              if (live && '${d['reason'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('${d['reason']}', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white60, fontSize: 12))),
              body,
              foot,
              if (_err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_err, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFFCA5A5), fontSize: 12, fontWeight: FontWeight.w700))),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _primary(String t, VoidCallback f) => FilledButton(
        style: FilledButton.styleFrom(backgroundColor: const Color(0xFFEA580C), foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 12), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
        onPressed: f, child: Text(t, style: const TextStyle(fontWeight: FontWeight.w800)),
      );
  Widget _ghost(String t, VoidCallback f) => OutlinedButton(
        style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white24), padding: const EdgeInsets.symmetric(vertical: 12), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
        onPressed: f, child: Text(t),
      );

  bool get _canPlay => status == 'live';

  // Tic-Tac-Toe
  Widget _ttt() {
    final b = (d['board'] as List?) ?? const [];
    if (b.length < 9) return const SizedBox.shrink();
    return GridView.count(
      crossAxisCount: 3, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 8, crossAxisSpacing: 8,
      children: [
        for (var i = 0; i < 9; i++)
          GestureDetector(
            onTap: _canPlay && b[i] == null ? () => _send('duel:move', {'move': i}) : null,
            child: Container(
              alignment: Alignment.center,
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: .07), borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.white12)),
              child: b[i] == null ? null : Text(b[i] == 0 ? '✕' : '◯', style: TextStyle(fontSize: 44, fontWeight: FontWeight.w900, color: b[i] == 0 ? const Color(0xFF38BDF8) : const Color(0xFFF472B6), shadows: [Shadow(color: b[i] == 0 ? const Color(0xFF38BDF8) : const Color(0xFFF472B6), blurRadius: 16)])),
            ),
          ),
      ],
    );
  }

  // Connect 4
  Widget _c4() {
    final b = (d['board'] as List?) ?? const [];
    if (b.length < 42) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(gradient: const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0xFF1E40AF), Color(0xFF1E3A8A)]), borderRadius: BorderRadius.circular(16)),
      child: Column(children: [
        Row(children: [
          for (var c = 0; c < 7; c++)
            Expanded(child: InkWell(onTap: _canPlay ? () => _send('duel:move', {'move': c}) : null, child: const Padding(padding: EdgeInsets.symmetric(vertical: 4), child: Text('▼', textAlign: TextAlign.center, style: TextStyle(color: Color(0xFFBFDBFE), fontSize: 14))))),
        ]),
        for (var r = 0; r < 6; r++)
          Row(children: [
            for (var c = 0; c < 7; c++)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(2.5),
                  child: AspectRatio(
                    aspectRatio: 1,
                    child: Container(
                      decoration: BoxDecoration(shape: BoxShape.circle, color: const Color(0xFF0B1020), boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 4, offset: Offset(0, 2))]),
                      child: b[r * 7 + c] == null ? null : Padding(
                        padding: const EdgeInsets.all(2),
                        child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(center: const Alignment(-.4, -.4), colors: b[r * 7 + c] == 0 ? const [Color(0xFFFCA5A5), Color(0xFFDC2626)] : const [Color(0xFFFEF08A), Color(0xFFEAB308)]))),
                      ),
                    ),
                  ),
                ),
              ),
          ]),
      ]),
    );
  }

  Widget _die(int n, {double size = 44}) {
    const pips = {1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]};
    final on = pips[n] ?? const <int>[];
    return Container(
      width: size, height: size, padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(11), boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 8, offset: Offset(0, 4))]),
      child: GridView.count(crossAxisCount: 3, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 2, crossAxisSpacing: 2, children: [
        for (var i = 0; i < 9; i++) DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, color: on.contains(i) ? const Color(0xFF111827) : Colors.transparent)),
      ]),
    );
  }

  // Dice Duel
  Widget _dice() {
    final rolls = (d['rolls'] as List?) ?? const [null, null];
    if (rolls.length < 2) return const SizedBox.shrink();
    final w = (d['winner'] as num?)?.toInt();
    return Column(children: [
      Row(children: [
        for (var i = 0; i < 2; i++)
          Expanded(
            child: Container(
              margin: EdgeInsets.only(left: i == 1 ? 10 : 0),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: .06), borderRadius: BorderRadius.circular(16), border: Border.all(color: status == 'done' && w == i ? const Color(0xFFFDE047) : Colors.white12, width: status == 'done' && w == i ? 2 : 1)),
              child: Column(children: [
                Text(_pname(i), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12)),
                const SizedBox(height: 8),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  _die(rolls[i] == null ? 0 : (rolls[i] as List)[0] as int, size: 40),
                  const SizedBox(width: 6),
                  _die(rolls[i] == null ? 0 : (rolls[i] as List)[1] as int, size: 40),
                ]),
                const SizedBox(height: 6),
                Text(rolls[i] == null ? '…' : '${(rolls[i] as List)[0] + (rolls[i] as List)[1]}', style: const TextStyle(color: Color(0xFFFDE68A), fontSize: 26, fontWeight: FontWeight.w900)),
              ]),
            ),
          ),
      ]),
      if (_canPlay && rolls[you] == null) Padding(padding: const EdgeInsets.only(top: 12), child: SizedBox(width: double.infinity, child: _primary('🎲 Roll', () => _send('duel:move', {'move': 0})))),
    ]);
  }

  // Rock Paper Scissors
  Widget _rps() {
    const em = {'rock': '✊', 'paper': '✋', 'scissors': '✌️'};
    final picks = (d['picks'] as List?) ?? const [null, null];
    if (picks.length < 2) return const SizedBox.shrink();
    return Column(children: [
      Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        for (final m in const ['rock', 'paper', 'scissors'])
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 5),
            child: Opacity(
              opacity: picks[you] == m || (_canPlay && picks[you] == null) ? 1 : .4,
              child: GestureDetector(
                onTap: _canPlay && picks[you] == null ? () => _send('duel:move', {'move': m}) : null,
                child: Container(
                  width: 92, height: 100,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF6D28D9), Color(0xFFBE185D)]),
                    borderRadius: BorderRadius.circular(20),
                    border: picks[you] == m ? Border.all(color: const Color(0xFFFDE047), width: 3) : null,
                    boxShadow: const [BoxShadow(color: Color(0xFF3B0764), offset: Offset(0, 5))],
                  ),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text(em[m]!, style: const TextStyle(fontSize: 40)),
                    Text(m.toUpperCase(), style: const TextStyle(color: Colors.white70, fontSize: 10, letterSpacing: 1)),
                  ]),
                ),
              ),
            ),
          ),
      ]),
      const SizedBox(height: 10),
      Text(
        [for (var i = 0; i < 2; i++) '${_pname(i)}: ${picks[i] == 'locked' ? '🔒' : picks[i] != null ? em[picks[i]] : '…'}'].join('  ·  '),
        textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70, fontSize: 13),
      ),
    ]);
  }

  // Ludo: 52 ring cells on a circle, each player's home column runs toward the centre.
  Widget _ludo() {
    if (d['ludo'] is! Map) return const SizedBox.shrink();
    final L = Map<String, dynamic>.from(d['ludo'] as Map);
    const S = 300.0, C = S / 2, R = 124.0;
    double ang(num i) => ((i / 52) * 360 - 90) * math.pi / 180;
    const safe = {0, 8, 13, 21, 26, 34, 39, 47};
    final pos = (L['pos'] as List).map((e) => (e as List).map((x) => (x as num).toInt()).toList()).toList();
    final movable = ((L['movable'] as List?) ?? const []).map((e) => (e as num).toInt()).toList();
    Offset pt(int p, int ps, int tk) {
      if (ps == -1) { final b = p == 0 ? 46.0 : S - 46; return Offset(b + (tk % 2) * 22 - 11, b + (tk ~/ 2) * 22 - 11); }
      if (ps <= 50) { final a = ang((p * 26 + ps) % 52); return Offset(C + R * math.cos(a), C + R * math.sin(a)); }
      final a = ang((p * 26 + 50) % 52), k = (ps - 50) / 6;
      return Offset(C + R * (1 - k) * math.cos(a), C + R * (1 - k) * math.sin(a));
    }
    Widget dot(Offset o, double sz, Color c) => Positioned(left: o.dx - sz / 2, top: o.dy - sz / 2, child: Container(width: sz, height: sz, decoration: BoxDecoration(shape: BoxShape.circle, color: c)));
    final kids = <Widget>[
      for (var i = 0; i < 52; i++) dot(Offset(C + R * math.cos(ang(i)), C + R * math.sin(ang(i))), 11, safe.contains(i) ? const Color(0xFFFBBF24) : Colors.white24),
      for (var p = 0; p < 2; p++)
        for (var k = 1; k <= 5; k++) dot(Offset(C + R * (1 - k / 6) * math.cos(ang((p * 26 + 50) % 52)), C + R * (1 - k / 6) * math.sin(ang((p * 26 + 50) % 52))), 11, p == 0 ? const Color(0xFF60A5FA) : const Color(0xFFF87171)),
    ];
    final home = [0, 1].map((p) => pos[p].where((x) => x == 56).length).toList();
    kids.add(Positioned.fill(child: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text('${home[0]}–${home[1]}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 16)), const Text('home', style: TextStyle(color: Colors.white54, fontSize: 10))]))));
    for (var p = 0; p < 2; p++) {
      for (var tk = 0; tk < pos[p].length; tk++) {
        final o = pt(p, pos[p][tk], tk);
        final can = status == 'live' && (d['turn'] as num?)?.toInt() == you && p == you && movable.contains(tk);
        kids.add(AnimatedPositioned(
          duration: const Duration(milliseconds: 250),
          left: o.dx - 14, top: o.dy - 14,
          child: GestureDetector(
            onTap: can ? () => _send('duel:move', {'move': tk}) : null,
            child: Container(
              width: 28, height: 28, alignment: Alignment.center,
              decoration: BoxDecoration(shape: BoxShape.circle, color: p == 0 ? const Color(0xFF2563EB) : const Color(0xFFDC2626), border: Border.all(color: can ? const Color(0xFFFDE047) : Colors.white, width: can ? 3 : 2), boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 4)]),
              child: pos[p][tk] == 56 ? const Text('✓', style: TextStyle(color: Colors.white, fontSize: 12)) : null,
            ),
          ),
        ));
      }
    }
    final die = (L['die'] as num?)?.toInt() ?? 0;
    return Column(children: [
      Center(child: Container(width: S, height: S, decoration: BoxDecoration(shape: BoxShape.circle, gradient: const RadialGradient(colors: [Color(0x406366F1), Color(0x990F172A)], stops: [.3, .72]), border: Border.all(color: Colors.white12, width: 2)), child: Stack(children: kids))),
      const SizedBox(height: 10),
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Expanded(child: Text('${you == 0 ? '🔵 You' : '🔴 You'} · ${die > 0 ? '🎲 $die ' : ''}${L['note'] ?? ''}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13))),
        if (status == 'live' && (d['turn'] as num?)?.toInt() == you && die == 0) _primary('🎲 Roll', () => _send('duel:move', {'move': 'roll'})),
      ]),
    ]);
  }

  // Bagh-Chal: 5x5 points, diagonals only through even points.
  Widget _bagh() {
    final b = (d['board'] as List?) ?? const [];
    if (d['bagh'] is! Map || b.length < 25) return const SizedBox.shrink();
    final G = Map<String, dynamic>.from(d['bagh'] as Map);
    const S = 280.0, P = S / 4, pad = 20.0;
    final myTurn = status == 'live' && (d['turn'] as num?)?.toInt() == you;
    void tap(int i) {
      if (you == 0 && (G['goatsLeft'] as num) > 0) { _send('duel:move', {'move': 'p$i'}); return; }
      if (_baghSel == null) {
        if (b[i] == (you == 0 ? 'G' : 'T')) setState(() => _baghSel = i);
        return;
      }
      final from = _baghSel!;
      setState(() => _baghSel = null);
      if (from != i) _send('duel:move', {'move': '$from-$i'});
    }
    return Column(children: [
      SizedBox(
        width: S + pad * 2, height: S + pad * 2,
        child: Stack(children: [
          Positioned(left: pad, top: pad, child: CustomPaint(size: const Size(S, S), painter: _BaghLines())),
          for (var i = 0; i < 25; i++)
            Positioned(
              left: pad + (i % 5) * P - 17, top: pad + (i ~/ 5) * P - 17,
              child: GestureDetector(
                onTap: myTurn ? () => tap(i) : null,
                child: Container(
                  width: 34, height: 34, alignment: Alignment.center,
                  decoration: BoxDecoration(shape: BoxShape.circle, color: const Color(0xFF1E293B), border: Border.all(color: _baghSel == i ? const Color(0xFFFBBF24) : Colors.white30, width: _baghSel == i ? 3 : 2)),
                  child: Text(b[i] == 'T' ? '🐯' : b[i] == 'G' ? '🐐' : '', style: const TextStyle(fontSize: 18)),
                ),
              ),
            ),
        ]),
      ),
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Text(you == 0 ? '🐐 You are the goats' : '🐯 You are the tigers', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12)),
        Text('🐐 left ${G['goatsLeft']} · captured ${G['captured']}/5', style: const TextStyle(color: Colors.white70, fontSize: 12)),
      ]),
    ]);
  }
}

class _BaghLines extends CustomPainter {
  @override
  void paint(Canvas c, Size s) {
    final p = Paint()..color = const Color(0x80FDE68A)..strokeWidth = 1.5;
    final S = s.width;
    for (var i = 0; i < 5; i++) {
      c.drawLine(Offset(0, i * S / 4), Offset(S, i * S / 4), p);
      c.drawLine(Offset(i * S / 4, 0), Offset(i * S / 4, S), p);
    }
    c.drawLine(const Offset(0, 0), Offset(S, S), p);
    c.drawLine(Offset(S, 0), Offset(0, S), p);
    c.drawLine(Offset(S / 2, 0), Offset(S, S / 2), p);
    c.drawLine(Offset(S, S / 2), Offset(S / 2, S), p);
    c.drawLine(Offset(S / 2, S), Offset(0, S / 2), p);
    c.drawLine(Offset(0, S / 2), Offset(S / 2, 0), p);
  }

  @override
  bool shouldRepaint(covariant CustomPainter old) => false;
}
