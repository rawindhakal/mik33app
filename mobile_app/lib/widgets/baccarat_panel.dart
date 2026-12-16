import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/fx.dart';
import '../core/theme.dart';
import 'room_game_panel.dart';

/// Speed Baccarat: solo, instant-deal Baccarat. Nothing is shared with the room: each player deals
/// their own hands (from their own shoe) and keeps their own roadmap on the server.
///
/// The state lives outside the widget because the game panel is unmounted whenever the keyboard
/// opens, and a hand that is being dealt (or the chip and bets you picked) must survive that.
class _BacData {
  int roomId = 0;
  int chip = 1000;
  Map<String, int> bets = {};
  List<(String, int)> stack = [];
  Map<String, int> last = {};
  Map<String, int> sent = {};
  String phase = 'idle'; // idle | dealing | result
  Map<String, dynamic>? result;
  List<Map<String, dynamic>>? hist;
  int? balance;
  String msg = '';
  int dealEndsAt = 0;
  Map<String, int> delays = {};
  bool fetching = false;
}

final _bac = _BacData();

const _red = Color(0xFFDC2626);
const _blue = Color(0xFF2563EB);
const _green = Color(0xFF16A34A);

const _tiles = [
  ('tie', 'Tie', '8:1'),
  ('ppair', 'P. Pair', '11:1'),
  ('bpair', 'B. Pair', '11:1'),
  ('perfect', 'Perfect', '25:1'),
  ('small', 'Small', '1.5:1'),
  ('big', 'Big', '0.54:1'),
];

class BaccaratPanel extends StatefulWidget {
  final AppState? app;
  final Map<String, dynamic> game;
  final VoidCallback? onCollapse;
  const BaccaratPanel({super.key, required this.app, required this.game, this.onCollapse});

  @override
  State<BaccaratPanel> createState() => _BaccaratPanelState();
}

class _BaccaratPanelState extends State<BaccaratPanel> {
  Timer? _timer;

  int get _roomId => (widget.game['roomId'] as num?)?.toInt() ?? 0;
  int get _maxTotal => (widget.game['maxTotal'] as num?)?.toInt() ?? 500000;
  int get _minBet => (widget.game['minBet'] as num?)?.toInt() ?? 100;
  List<int> get _chips => ((widget.game['chips'] as List?) ?? const [100, 500, 1000, 5000, 10000, 50000]).map((e) => (e as num).toInt()).toList();

  @override
  void initState() {
    super.initState();
    if (_bac.roomId != _roomId) {
      _bac
        ..roomId = _roomId
        ..bets = {}
        ..stack = []
        ..last = {}
        ..phase = 'idle'
        ..result = null
        ..hist = null
        ..msg = '';
    }
    if (_bac.hist == null) _fetch();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _fetch() async {
    if (_bac.fetching) return;
    _bac.fetching = true;
    final rid = _roomId;
    final res = await (widget.app?.baccaratEmit('baccarat:state', {'roomId': rid}) ?? Future.value({'error': 'offline'}));
    _bac.fetching = false;
    if (_bac.roomId != rid) return;
    if (res['ok'] == true) {
      _bac.hist = ((res['history'] as List?) ?? const []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _bac.balance = (res['balance'] as num?)?.toInt();
    } else {
      _bac.hist = [];
      _bac.msg = (res['error'] ?? '').toString();
    }
    if (mounted) setState(() {});
  }

  int get _total => _bac.bets.values.fold(0, (a, b) => a + b);
  int get _lastTotal => _bac.last.values.fold(0, (a, b) => a + b);

  String _fmtK(num n) {
    if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1).replaceAll('.0', '')}m';
    if (n >= 1000) return '${(n / 1000).toStringAsFixed(1).replaceAll('.0', '')}k';
    return n.toInt().toString();
  }

  String _commas(num n) {
    final s = n.abs().toInt().toString();
    final b = StringBuffer();
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 == 0) b.write(',');
      b.write(s[i]);
    }
    return b.toString();
  }

  void _addBet(String key) {
    if (_bac.phase == 'dealing') return;
    if (_total + _bac.chip > _maxTotal) {
      setState(() => _bac.msg = 'Maximum ${_commas(_maxTotal)} per hand.');
      return;
    }
    const rival = {'player': 'banker', 'banker': 'player', 'big': 'small', 'small': 'big'};
    final r = rival[key];
    setState(() {
      if (r != null && _bac.bets.containsKey(r)) {
        _bac.stack.removeWhere((s) => s.$1 == r);
        _bac.bets.remove(r);
      }
      _bac.bets[key] = (_bac.bets[key] ?? 0) + _bac.chip;
      _bac.stack.add((key, _bac.chip));
      _bac.msg = '';
      if (_bac.phase == 'result') _bac.phase = 'idle';
    });
    Fx.play('bet');
  }

  void _undo() {
    if (_bac.phase == 'dealing' || _bac.stack.isEmpty) return;
    setState(() {
      final (key, amt) = _bac.stack.removeLast();
      final left = (_bac.bets[key] ?? 0) - amt;
      if (left <= 0) {
        _bac.bets.remove(key);
      } else {
        _bac.bets[key] = left;
      }
      _bac.msg = '';
    });
  }

  void _clear() {
    if (_bac.phase == 'dealing') return;
    setState(() {
      _bac.bets = {};
      _bac.stack = [];
      _bac.msg = '';
    });
  }

  Future<void> _deal() async {
    if (_bac.phase == 'dealing') return;
    if (_bac.bets.isEmpty && _bac.last.isNotEmpty) {
      _bac.bets = Map.of(_bac.last); // Rebet & Deal
      _bac.stack = _bac.last.entries.map((e) => (e.key, e.value)).toList();
    }
    if (_bac.bets.isEmpty) return;
    final bets = Map<String, int>.of(_bac.bets);
    setState(() {
      _bac.phase = 'dealing';
      _bac.msg = '';
      _bac.result = null;
      _bac.dealEndsAt = 1 << 52; // until the server answers
    });
    final res = await (widget.app?.baccaratEmit('baccarat:deal', {'roomId': _roomId, 'bets': bets}) ?? Future.value({'error': 'Not connected'}));
    if (res['ok'] != true || res['result'] is! Map) {
      _bac.phase = 'idle';
      _bac.msg = (res['error'] ?? 'Could not deal.').toString();
      if (mounted) setState(() {});
      return;
    }
    final r = Map<String, dynamic>.from(res['result'] as Map);
    final pc = (r['player']['cards'] as List);
    final bc = (r['banker']['cards'] as List);
    final order = <(String, int)>[('p', 0), ('b', 0), ('p', 1), ('b', 1)];
    if (pc.length > 2) order.add(('p', 2));
    if (bc.length > 2) order.add(('b', 2));
    final delays = <String, int>{};
    for (var n = 0; n < order.length; n++) {
      delays['${order[n].$1}${order[n].$2}'] = 150 + n * 420 + (n >= 4 ? 350 : 0);
    }
    final lastDelay = 150 + (order.length - 1) * 420 + (order.length > 4 ? 350 : 0);
    _bac
      ..result = r
      ..sent = bets
      ..delays = delays
      ..dealEndsAt = DateTime.now().millisecondsSinceEpoch + lastDelay + 700 + 400;
    if (mounted) setState(() {});
    _timer?.cancel();
    _timer = Timer(Duration(milliseconds: lastDelay + 1100), () {
      _finish();
      if (mounted) setState(() {});
    });
  }

  void _finish() {
    final r = _bac.result;
    if (_bac.phase != 'dealing' || r == null) return;
    _bac.phase = 'result';
    _bac.balance = (r['balance'] as num?)?.toInt();
    final entry = Map<String, dynamic>.from(r['entry'] as Map);
    _bac.hist = [...(_bac.hist ?? const <Map<String, dynamic>>[]), entry];
    if (_bac.hist!.length > 72) _bac.hist = _bac.hist!.sublist(_bac.hist!.length - 72);
    _bac.last = Map.of(_bac.sent);
    _bac.bets = {};
    _bac.stack = [];
    final net = (r['net'] as num).toInt();
    Fx.play(net > 0 ? 'win' : net < 0 ? 'lose' : 'bet');
  }

  void _showRules(MigPalette pal) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Speed Baccarat'),
        content: SingleChildScrollView(
          child: Text(
            'Deal as fast as you like — every hand is yours alone, from your own 8-deck shoe. Closest to 9 wins (A = 1, 10/J/Q/K = 0).\n\n'
            'Player  1 : 1 (2.0×)\n'
            'Banker  0.95 : 1 (1.95×)\n'
            'Tie  8 : 1 — Player/Banker bets are returned on a tie\n'
            'Player / Banker Pair  11 : 1 — first two cards same rank\n'
            'Perfect Pair  25 : 1 — either hand\'s first two cards identical (rank and suit)\n'
            'Small  1.5 : 1 — 4 cards in total\n'
            'Big  0.54 : 1 — 5 or 6 cards in total\n\n'
            'Minimum ${_commas(_minBet)} per box, up to ${_commas(_maxTotal)} per hand.\n\n'
            'Roadmap: blue = Player, red = Banker, green = Tie. A small corner dot marks a Player or Banker pair. The shoe is reshuffled when about 25% is left.',
            style: const TextStyle(fontSize: 13, height: 1.4),
          ),
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Got it'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    // A hand whose animation ended while the panel was away is settled as soon as it is back.
    if (_bac.phase == 'dealing' && _bac.result != null && DateTime.now().millisecondsSinceEpoch >= _bac.dealEndsAt) {
      _finish();
    }
    final dealing = _bac.phase == 'dealing';
    final r = _bac.result;
    final showing = r != null && (dealing || _bac.phase == 'result');
    final done = _bac.phase == 'result' && r != null;
    final total = _total;
    final lastTotal = _lastTotal;
    final canDeal = !dealing && (total > 0 || lastTotal > 0);
    final label = dealing
        ? 'Dealing…'
        : total > 0
            ? 'Deal ${_commas(total)}'
            : lastTotal > 0
                ? 'Rebet & Deal ${_commas(lastTotal)}'
                : 'Place a bet';

    return Container(
      color: pal.bg,
      padding: const EdgeInsets.fromLTRB(8, 4, 8, 4),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _header(pal),
          const SizedBox(height: 4),
          _roadmap(pal),
          const SizedBox(height: 4),
          Row(
            children: [
              Expanded(child: _sideCard(pal, 'player', 'Player', '2.0×', _blue, pal.isDark ? const Color(0xFF60A5FA) : _blue, showing, done, dealing)),
              const SizedBox(width: 6),
              Expanded(child: _sideCard(pal, 'banker', 'Banker', '1.95×', _red, pal.isDark ? const Color(0xFFF87171) : _red, showing, done, dealing)),
            ],
          ),
          const SizedBox(height: 4),
          _banner(pal, done),
          const SizedBox(height: 4),
          Row(children: [
            for (var i = 0; i < _tiles.length; i++) ...[
              if (i > 0) const SizedBox(width: 3),
              Expanded(child: _tile(pal, _tiles[i], done, dealing)),
            ],
          ]),
          const SizedBox(height: 4),
          Row(children: [
            for (final c in _chips) Expanded(child: _chip(c, dealing)),
          ]),
          const SizedBox(height: 4),
          Row(
            children: [
              _mini(pal, '↶ Undo', dealing || _bac.stack.isEmpty ? null : _undo),
              const SizedBox(width: 5),
              _mini(pal, 'Clear', dealing || total == 0 ? null : _clear),
              const SizedBox(width: 6),
              Expanded(
                child: SizedBox(
                  height: 30,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: canDeal ? const Color(0xFFF45B69) : pal.raised,
                      foregroundColor: canDeal ? Colors.white : pal.muted,
                      disabledBackgroundColor: dealing ? const Color(0xFFF45B69).withValues(alpha: 0.55) : pal.raised,
                      disabledForegroundColor: dealing ? Colors.white : pal.muted,
                      elevation: 0,
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                    ),
                    onPressed: canDeal ? _deal : null,
                    child: Text(label, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 11)),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _header(MigPalette pal) {
    return Container(
      height: 32,
      padding: const EdgeInsets.only(left: 8, right: 4),
      decoration: BoxDecoration(color: pal.capsule, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
      child: Row(
        children: [
          const Text('🎴', style: TextStyle(fontSize: 14)),
          const SizedBox(width: 6),
          Text('Baccarat', style: TextStyle(color: pal.ink, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(width: 5),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
            decoration: BoxDecoration(color: const Color(0x2EF45B69), borderRadius: BorderRadius.circular(999)),
            child: Text('Speed', style: TextStyle(color: pal.isDark ? const Color(0xFFF87171) : _red, fontSize: 8.5, fontWeight: FontWeight.w800)),
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              _bac.balance != null ? '💰 ${_commas(_bac.balance!)}' : '',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: pal.muted, fontSize: 9.5, fontWeight: FontWeight.w700),
            ),
          ),
          _circle(pal, Icons.info_outline_rounded, () => _showRules(pal)),
          const SizedBox(width: 3),
          _circle(pal, Icons.keyboard_arrow_down_rounded, widget.onCollapse),
        ],
      ),
    );
  }

  Widget _circle(MigPalette pal, IconData icon, VoidCallback? onTap) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: Container(width: 28, height: 28, decoration: BoxDecoration(color: pal.raised, shape: BoxShape.circle), child: Icon(icon, size: 16, color: pal.muted)),
      );

  /// The bead plate: newest hand first. Blue = Player, red = Banker, green = Tie; a small corner dot
  /// marks a Player pair (top left) or Banker pair (bottom right).
  Widget _roadmap(MigPalette pal) {
    final hist = _bac.hist;
    final list = (hist ?? const <Map<String, dynamic>>[]).reversed.take(24).toList();
    var p = 0, b = 0, t = 0;
    for (final h in hist ?? const <Map<String, dynamic>>[]) {
      final o = h['o'];
      if (o == 'P') p++;
      if (o == 'B') b++;
      if (o == 'T') t++;
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(9), border: Border.all(color: pal.isDark ? const Color(0x2E8B5CF6) : pal.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Text('Roadmap', style: TextStyle(color: pal.ink, fontSize: 8.5, fontWeight: FontWeight.w700)),
            const Spacer(),
            Text('P $p', style: TextStyle(color: pal.isDark ? const Color(0xFF60A5FA) : _blue, fontSize: 8.5, fontWeight: FontWeight.w800)),
            Text(' · ', style: TextStyle(color: pal.muted, fontSize: 8.5)),
            Text('B $b', style: TextStyle(color: pal.isDark ? const Color(0xFFF87171) : _red, fontSize: 8.5, fontWeight: FontWeight.w800)),
            Text(' · ', style: TextStyle(color: pal.muted, fontSize: 8.5)),
            Text('T $t', style: TextStyle(color: pal.isDark ? const Color(0xFF4ADE80) : _green, fontSize: 8.5, fontWeight: FontWeight.w800)),
          ]),
          const SizedBox(height: 3),
          if (list.isEmpty)
            Text(hist == null ? 'Loading…' : 'No hands yet — deal your first!', style: TextStyle(color: pal.muted, fontSize: 8.5))
          else
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: List.generate(list.length, (i) {
                  final h = list[i];
                  final o = h['o'];
                  final color = o == 'P' ? _blue : o == 'B' ? _red : _green;
                  return Container(
                    width: 14,
                    height: 14,
                    margin: const EdgeInsets.only(right: 3),
                    child: Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Positioned.fill(
                          child: Container(
                            decoration: BoxDecoration(color: color, shape: BoxShape.circle, border: i == 0 ? Border.all(color: const Color(0xCCFACC15), width: 1.5) : null),
                            alignment: Alignment.center,
                            child: Text('$o', style: const TextStyle(color: Colors.white, fontSize: 7, fontWeight: FontWeight.w900)),
                          ),
                        ),
                        if (h['pp'] == 1) Positioned(top: -2, left: -2, child: _pairDot(const Color(0xFF60A5FA))),
                        if (h['bp'] == 1) Positioned(bottom: -2, right: -2, child: _pairDot(const Color(0xFFF87171))),
                      ],
                    ),
                  );
                }),
              ),
            ),
        ],
      ),
    );
  }

  Widget _pairDot(Color c) => Container(width: 5, height: 5, decoration: BoxDecoration(color: c, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 0.8)));

  Widget _sideCard(MigPalette pal, String key, String title, String mult, Color base, Color text, bool showing, bool done, bool dealing) {
    final r = _bac.result;
    final side = r?[key] as Map?;
    final cards = (side?['cards'] as List?)?.whereType<Map>().toList() ?? const [];
    final mine = _bac.bets[key];
    final winner = done && r!['outcome'] == key;
    final row = done ? (r!['rows'] as List).whereType<Map>().where((x) => x['key'] == key).toList() : const [];
    final status = row.isEmpty ? '' : (row.first['status'] == 'win' ? ' · WON' : row.first['status'] == 'push' ? ' · PUSH' : ' · lost');
    final prefix = key == 'player' ? 'p' : 'b';
    final bg = pal.isDark ? base.withValues(alpha: 0.12) : base.withValues(alpha: 0.07);
    return GestureDetector(
      onTap: () => _addBet(key),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 140),
        padding: const EdgeInsets.fromLTRB(6, 4, 6, 4),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: winner ? const Color(0xFFFCD34D) : (mine != null ? text : base.withValues(alpha: 0.4)), width: (winner || mine != null) ? 1.8 : 1),
        ),
        child: Column(
          children: [
            SizedBox(
              height: 46,
              child: showing && cards.isNotEmpty
                  ? Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: List.generate(cards.length, (i) {
                        final c = cards[i];
                        final delay = _bac.delays['$prefix$i'] ?? 0;
                        return Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 2),
                          child: FlipPlayingCard(
                            key: ValueKey('bac_${r!['hand']}_${prefix}_$i'),
                            rank: (c['rank'] ?? '').toString(),
                            suit: (c['suit'] ?? '').toString(),
                            isRed: c['isRed'] == true,
                            width: 28,
                            height: 40,
                            delay: Duration(milliseconds: delay),
                            duration: const Duration(milliseconds: 620),
                            initialRevealed: done,
                          ),
                        );
                      }),
                    )
                  : const Center(child: PlayingCardWidget(faceDown: true, width: 28, height: 40)),
            ),
            const SizedBox(height: 2),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(title, style: TextStyle(color: text, fontWeight: FontWeight.w800, fontSize: 12)),
                const SizedBox(width: 4),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 0.5),
                  decoration: BoxDecoration(color: text.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(999)),
                  child: Text(mult, style: TextStyle(color: text, fontSize: 8.5, fontWeight: FontWeight.w800)),
                ),
                if (done) ...[
                  const SizedBox(width: 5),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 0.5),
                    decoration: BoxDecoration(color: pal.ink.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(999)),
                    child: Text('${side?['total']}', style: TextStyle(color: pal.ink, fontSize: 10.5, fontWeight: FontWeight.w900)),
                  ),
                ],
              ],
            ),
            Text(
              mine != null ? 'Bet ${_fmtK(mine)}$status' : '${key == 'player' ? '1 : 1' : '0.95 : 1'}$status',
              style: TextStyle(color: mine != null ? text : pal.muted, fontSize: 8.5, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }

  Widget _banner(MigPalette pal, bool done) {
    Color bg = pal.raised;
    Color fg = pal.muted;
    Widget child;
    final r = _bac.result;
    if (done && r != null) {
      final net = (r['net'] as num).toInt();
      final outcome = r['outcome'] as String;
      final won = outcome == 'tie' ? 'Tie' : '${outcome == 'player' ? 'Player' : 'Banker'} wins';
      final pairs = [if (r['playerPair'] == true) 'Player Pair', if (r['bankerPair'] == true) 'Banker Pair', if (r['perfectPair'] == true) 'Perfect Pair'].join(' · ');
      final netTxt = net > 0 ? '+${_commas(net)}' : net < 0 ? '−${_commas(net)}' : '±0';
      if (net > 0) {
        bg = const Color(0x2922C55E);
        fg = pal.isDark ? const Color(0xFF86EFAC) : const Color(0xFF15803D);
      } else if (net < 0) {
        bg = const Color(0x24EF4444);
        fg = pal.isDark ? const Color(0xFFFCA5A5) : const Color(0xFFB91C1C);
      } else {
        bg = const Color(0x26FACC15);
        fg = pal.isDark ? const Color(0xFFFDE68A) : const Color(0xFF854D0E);
      }
      child = Text.rich(
        TextSpan(children: [
          TextSpan(text: won, style: const TextStyle(fontWeight: FontWeight.w900)),
          TextSpan(text: ' ${r['player']['total']}–${r['banker']['total']}${r['natural'] == true ? ' · natural' : ''}${pairs.isNotEmpty ? ' · $pairs' : ''}  '),
          TextSpan(text: netTxt, style: const TextStyle(fontWeight: FontWeight.w900)),
        ]),
        textAlign: TextAlign.center,
        style: TextStyle(color: fg, fontSize: 11),
      );
    } else if (_bac.msg.isNotEmpty) {
      bg = const Color(0x24EF4444);
      fg = pal.isDark ? const Color(0xFFFCA5A5) : const Color(0xFFB91C1C);
      child = Text(_bac.msg, textAlign: TextAlign.center, style: TextStyle(color: fg, fontSize: 10.5));
    } else {
      child = Text('Pick a chip, tap Player or Banker (and any side bets), then Deal.', textAlign: TextAlign.center, style: TextStyle(color: fg, fontSize: 10));
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(9)),
      child: child,
    );
  }

  Widget _tile(MigPalette pal, (String, String, String) t, bool done, bool dealing) {
    final key = t.$1;
    final mine = _bac.bets[key];
    final r = _bac.result;
    final win = done && r != null && (r['rows'] as List).whereType<Map>().any((x) => x['key'] == key && x['status'] == 'win');
    return GestureDetector(
      onTap: () => _addBet(key),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 1),
        decoration: BoxDecoration(
          color: mine != null ? (pal.isDark ? const Color(0xFF2C3144) : const Color(0xFFFFFBEB)) : (pal.isDark ? pal.raised : pal.card),
          borderRadius: BorderRadius.circular(9),
          border: Border.all(color: win ? const Color(0xFFFCD34D) : (mine != null ? const Color(0xFFF59E0B) : pal.border), width: (mine != null || win) ? 1.5 : 1),
        ),
        child: Column(
          children: [
            Text(t.$2, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 8.5)),
            const SizedBox(height: 1),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 0.5),
              decoration: BoxDecoration(color: const Color(0x2EFBBF24), borderRadius: BorderRadius.circular(999)),
              child: Text(t.$3, style: TextStyle(color: pal.isDark ? const Color(0xFFFCD34D) : const Color(0xFFB45309), fontWeight: FontWeight.w800, fontSize: 7.5)),
            ),
            const SizedBox(height: 1),
            Text(mine != null ? _fmtK(mine) : ' ', style: TextStyle(color: pal.muted, fontSize: 7.5)),
          ],
        ),
      ),
    );
  }

  Widget _chip(int v, bool dealing) {
    final active = _bac.chip == v;
    return GestureDetector(
      onTap: dealing ? null : () => setState(() => _bac.chip = v),
      child: Container(
        height: 21,
        margin: const EdgeInsets.symmetric(horizontal: 1),
        decoration: BoxDecoration(color: active ? const Color(0xFFF45B69) : const Color(0x1FF45B69), borderRadius: BorderRadius.circular(999)),
        alignment: Alignment.center,
        child: Text(_fmtK(v), style: TextStyle(color: active ? Colors.white : const Color(0xFFF45B69), fontSize: 8.5, fontWeight: FontWeight.w800)),
      ),
    );
  }

  Widget _mini(MigPalette pal, String text, VoidCallback? onTap) => GestureDetector(
        onTap: onTap,
        child: Opacity(
          opacity: onTap == null ? 0.4 : 1,
          child: Container(
            height: 30,
            padding: const EdgeInsets.symmetric(horizontal: 11),
            decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(999)),
            alignment: Alignment.center,
            child: Text(text, style: TextStyle(color: pal.ink, fontSize: 10.5, fontWeight: FontWeight.w700)),
          ),
        ),
      );
}
