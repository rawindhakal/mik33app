import '../widgets/chat_strip.dart';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'me_screen.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/spin_wheel.dart';

String _fmtK(num n) {
  if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1).replaceAll('.0', '')}M';
  if (n >= 1000) return '${(n / 1000).round()}k';
  return n.toInt().toString();
}

String _commas(num n) => n.toInt().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');

int _i(dynamic v, [int d = 0]) => v is num ? v.toInt() : d;

List<Map<String, dynamic>> _list(dynamic v) => ((v as List?) ?? const []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();

/// Progress ring used on the page hero and in the spin popup.
class _Ring extends StatelessWidget {
  final double pct; // 0..1
  final String label;
  final String sub;
  final double size;
  const _Ring({required this.pct, required this.label, required this.sub, this.size = 104});

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: pct.clamp(0.0, 1.0)),
      duration: const Duration(milliseconds: 1100),
      curve: Curves.easeOutCubic,
      builder: (_, v, _) => SizedBox(
        width: size,
        height: size,
        child: CustomPaint(
          painter: _RingPainter(v),
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Text(label, style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: size * 0.21)),
              Text(sub.toUpperCase(), style: TextStyle(color: Colors.white70, fontSize: size * 0.09, letterSpacing: 0.8)),
            ]),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  final double v;
  _RingPainter(this.v);
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2 - 7;
    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 10
      ..color = Colors.white24;
    canvas.drawCircle(c, r, base);
    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 10
      ..strokeCap = StrokeCap.round
      ..shader = const SweepGradient(colors: [Color(0xFFFDE047), Color(0xFFF97316)], startAngle: 0, endAngle: math.pi * 2, transform: GradientRotation(-math.pi / 2))
          .createShader(Rect.fromCircle(center: c, radius: r));
    canvas.drawArc(Rect.fromCircle(center: c, radius: r), -math.pi / 2, 2 * math.pi * v, false, arc);
  }

  @override
  bool shouldRepaint(_RingPainter o) => o.v != v;
}

/// Opens the Lucky Spin popup. With [data] already fetched, no extra request is made.
Future<void> showSpinPopup(BuildContext context, AppState app, {Map<String, dynamic>? data}) {
  return showGeneralDialog(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Lucky Spin',
    barrierColor: Colors.black54,
    transitionDuration: const Duration(milliseconds: 260),
    transitionBuilder: (_, a, _, child) => ScaleTransition(scale: CurvedAnimation(parent: a, curve: Curves.easeOutBack), child: FadeTransition(opacity: a, child: child)),
    pageBuilder: (ctx, _, _) => Center(child: _SpinPopup(app: app, initial: data)),
  );
}

/// Called once after login: shows the popup only while today's free spin is unused.
Future<void> maybeShowSpinPopup(BuildContext context, AppState app) async {
  if (app.spinPopupChecked) return;
  app.spinPopupChecked = true;
  try {
    final d = await app.api.get('/store/rewards');
    app.rewardsSummary = d;
    final spin = d['spin'] is Map ? d['spin'] as Map : const {};
    if (spin['claimed'] == true || !app.isOn('rewards')) return;
    await Future.delayed(const Duration(milliseconds: 700));
    if (context.mounted) await showSpinPopup(context, app, data: d);
  } catch (_) {}
}

class _SpinPopup extends StatefulWidget {
  final AppState app;
  final Map<String, dynamic>? initial;
  const _SpinPopup({required this.app, this.initial});
  @override
  State<_SpinPopup> createState() => _SpinPopupState();
}

class _SpinPopupState extends State<_SpinPopup> {
  Map<String, dynamic> _d = const {};
  bool _loaded = false;
  bool _spinning = false;
  bool _showProgress = false;
  int _won = 0;
  final _wheelKey = GlobalKey<SpinWheelState>();

  @override
  void initState() {
    super.initState();
    if (widget.initial != null) {
      _d = widget.initial!;
      _loaded = true;
      _showProgress = _claimed;
    } else {
      _load();
    }
  }

  bool get _claimed => (_d['spin'] is Map) && (_d['spin'] as Map)['claimed'] == true;

  Future<void> _load() async {
    try {
      _d = await widget.app.api.get('/store/rewards');
    } catch (_) {}
    if (mounted) {
      setState(() {
        _loaded = true;
        _showProgress = _claimed;
      });
    }
  }

  Future<void> _spin() async {
    if (_spinning) return;
    setState(() => _spinning = true);
    try {
      final prizes = _list((_d['spin'] as Map?)?['prizes']);
      final res = await widget.app.api.post('/store/rewards/spin', {});
      final won = _i(res['reward']);
      final idx = prizes.indexWhere((p) => p['amount'] == won);
      HapticFeedback.mediumImpact();
      await _wheelKey.currentState?.spinTo(idx < 0 ? 0 : idx);
      HapticFeedback.heavyImpact();
      _won = won;
      widget.app.rewardsSummary = res;
      await widget.app.refreshMe();
      try {
        _d = await widget.app.api.get('/store/rewards');
      } catch (_) {
        _d = res;
      }
      await Future.delayed(const Duration(milliseconds: 900));
      if (mounted) setState(() => _showProgress = true);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _spinning = false);
  }

  Widget _wheelView(MigPalette pal) {
    final prizes = _list((_d['spin'] as Map?)?['prizes']);
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Text('🎡 Daily Lucky Spin', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: pal.ink)),
      const SizedBox(height: 4),
      Text('One free spin every day — win up to 10,000 coins!', textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 13)),
      const SizedBox(height: 10),
      SpinWheel(key: _wheelKey, labels: prizes.map((p) => (p['label'] ?? '').toString()).toList()),
      const SizedBox(height: 12),
      SizedBox(width: double.infinity, child: MigGlossyButton(label: _spinning ? 'Spinning…' : 'SPIN NOW — FREE', onPressed: _spinning ? null : _spin)),
    ]);
  }

  Widget _progressView(MigPalette pal) {
    final claimed = _i(_d['dailyClaimed']);
    final max = _i(_d['dailyMax'], 1000000);
    final streak = _d['streak'] is Map ? Map<String, dynamic>.from(_d['streak'] as Map) : const <String, dynamic>{};
    final cur = _i(streak['dayInCycle'], 1);
    final open = _list(_d['missions']).where((m) => m['claimed'] != true).toList()
      ..sort((a, b) => (_i(b['progress']) / math.max(1, _i(b['target']))).compareTo(_i(a['progress']) / math.max(1, _i(a['target']))));
    return Column(mainAxisSize: MainAxisSize.min, children: [
      if (_won > 0)
        TweenAnimationBuilder<double>(
          tween: Tween(begin: 0.4, end: 1),
          duration: const Duration(milliseconds: 600),
          curve: Curves.elasticOut,
          builder: (_, v, child) => Transform.scale(scale: v, child: child),
          child: Text('🎉 +${_commas(_won)} coins', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900, color: Color(0xFFEA580C))),
        )
      else
        const Text('Your daily progress', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0A5E9A))),
      const SizedBox(height: 12),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), gradient: const LinearGradient(colors: [Color(0xFF09B4F3), Color(0xFF3A6FE0)])),
        child: Row(children: [
          _Ring(pct: claimed / math.max(1, max), label: '${(claimed * 100 / math.max(1, max)).round()}%', sub: 'daily goal', size: 88),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('🔥 ${_i(streak['days'], 1)}-day streak', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 14)),
              const SizedBox(height: 6),
              Row(children: [
                for (var d = 1; d <= 7; d++)
                  Container(
                    width: 14,
                    height: 14,
                    margin: const EdgeInsets.only(right: 4),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: d < cur || (d == cur && streak['claimed'] == true)
                          ? const Color(0xFF4ADE80)
                          : d == cur
                              ? const Color(0xFFFDE047)
                              : Colors.white30,
                    ),
                  ),
              ]),
              const SizedBox(height: 4),
              Text(streak['claimed'] == true ? "Today's streak bonus claimed" : 'Day $cur bonus is ready to claim', style: const TextStyle(color: Colors.white70, fontSize: 11.5)),
            ]),
          ),
        ]),
      ),
      const SizedBox(height: 10),
      for (final m in open.take(3))
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(children: [
            Text((m['icon'] ?? '⭐').toString(), style: const TextStyle(fontSize: 18)),
            const SizedBox(width: 8),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text((m['title'] ?? '').toString(), style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5, color: pal.ink)),
                const SizedBox(height: 3),
                ClipRRect(
                  borderRadius: BorderRadius.circular(9),
                  child: LinearProgressIndicator(value: (_i(m['progress']) / math.max(1, _i(m['target']))).clamp(0.0, 1.0), minHeight: 7, backgroundColor: MigPalette.of(context).border, color: const Color(0xFF22C55E)),
                ),
              ]),
            ),
            const SizedBox(width: 8),
            Text('${_i(m['progress'])}/${_i(m['target'])}', style: TextStyle(color: pal.muted, fontSize: 11.5)),
          ]),
        ),
      const SizedBox(height: 10),
      SizedBox(
        width: double.infinity,
        child: MigGlossyButton(
          label: 'Open Daily Rewards',
          onPressed: () {
            final nav = Navigator.of(context);
            nav.pop();
            nav.push(MaterialPageRoute(builder: (_) => RewardsScreen(app: widget.app)));
          },
        ),
      ),
      TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Later')),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Material(
      color: Colors.transparent,
      child: Container(
        width: math.min(MediaQuery.of(context).size.width - 32, 380),
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.92),
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 10),
        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(26), boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 40, offset: Offset(0, 18))]),
        child: Stack(children: [
          SingleChildScrollView(
            padding: const EdgeInsets.only(top: 6),
            child: !_loaded
                ? const SizedBox(height: 160, child: Center(child: CircularProgressIndicator()))
                : AnimatedSwitcher(duration: const Duration(milliseconds: 300), child: KeyedSubtree(key: ValueKey(_showProgress), child: _showProgress ? _progressView(pal) : _wheelView(pal))),
          ),
          Positioned(
            right: -6,
            top: -6,
            child: IconButton(icon: const Icon(Icons.close_rounded, size: 20), color: pal.muted, onPressed: _spinning ? null : () => Navigator.of(context).pop()),
          ),
        ]),
      ),
    );
  }
}

/// The full Daily Rewards page: progress ring, spin, 7-day streak, missions and milestones.
class RewardsScreen extends StatefulWidget {
  final AppState app;
  const RewardsScreen({super.key, required this.app});
  @override
  State<RewardsScreen> createState() => _RewardsScreenState();
}

class _RewardsScreenState extends State<RewardsScreen> {
  Map<String, dynamic> _d = const {};
  bool _loading = true;
  String? _busy;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      _d = await widget.app.api.get('/store/rewards');
      widget.app.rewardsSummary = _d;
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _claim(String code) async {
    setState(() => _busy = code);
    try {
      final r = await widget.app.api.post('/store/rewards/claim', {'code': code});
      HapticFeedback.mediumImpact();
      _d = r;
      widget.app.rewardsSummary = r;
      await widget.app.refreshMe();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = null);
  }

  Widget _card(Map<String, dynamic> m, MigPalette pal, {bool milestone = false}) {
    final ready = m['ready'] == true;
    final claimed = m['claimed'] == true;
    final prog = _i(m['progress']);
    final target = math.max(1, _i(m['target'], 1));
    final code = (m['code'] ?? '').toString();
    return AnimatedContainer(
      duration: const Duration(milliseconds: 250),
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: ready ? Color.alphaBlend(const Color(0xFFFB923C).withValues(alpha: 0.13), pal.card) : pal.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: ready ? const Color(0xFFFB923C) : pal.border, width: 1.5),
        boxShadow: ready ? const [BoxShadow(color: Color(0x33FB923C), blurRadius: 14, offset: Offset(0, 5))] : null,
      ),
      child: Opacity(
        opacity: claimed ? 0.6 : 1,
        child: Row(children: [
          Container(
            width: 44,
            height: 44,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(14)),
            child: Text((m['icon'] ?? '⭐').toString(), style: const TextStyle(fontSize: 24)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text((m['title'] ?? '').toString(), style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
              Text('${m['desc'] ?? ''} · +${_i(m['xp'])} XP', style: TextStyle(color: pal.muted, fontSize: 11.5)),
              const SizedBox(height: 5),
              ClipRRect(
                borderRadius: BorderRadius.circular(9),
                child: LinearProgressIndicator(value: (prog / target).clamp(0.0, 1.0), minHeight: 7, backgroundColor: MigPalette.of(context).border, color: const Color(0xFF22C55E)),
              ),
              const SizedBox(height: 2),
              Text('$prog / $target', style: TextStyle(color: pal.muted, fontSize: 10.5)),
            ]),
          ),
          const SizedBox(width: 8),
          if (claimed)
            const Text('✓', style: TextStyle(color: Color(0xFF22C55E), fontSize: 24, fontWeight: FontWeight.w900))
          else if (ready)
            MigGlossyButton(label: '+${_fmtK(_i(m['reward']))}', loading: _busy == code, padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8), onPressed: () => _claim(code))
          else
            Text(milestone ? '🔒' : '+${_fmtK(_i(m['reward']))}', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w700, fontSize: 12)),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final bal = widget.app.me?.mikCredit ?? 0;
    final streak = _d['streak'] is Map ? Map<String, dynamic>.from(_d['streak'] as Map) : const <String, dynamic>{};
    final spin = _d['spin'] is Map ? Map<String, dynamic>.from(_d['spin'] as Map) : const <String, dynamic>{};
    final missions = _list(_d['missions']);
    final milestones = _list(_d['milestones']);
    final claimedToday = _i(_d['dailyClaimed']);
    final max = _i(_d['dailyMax'], 1000000);
    final cur = _i(streak['dayInCycle'], 1);
    final ladder = ((streak['ladder'] as List?) ?? const []).whereType<num>().map((e) => e.toInt()).toList();
    final streakClaimed = streak['claimed'] == true;
    final readyCount = missions.where((m) => m['ready'] == true).length + (streakClaimed ? 0 : 1) + milestones.where((m) => m['ready'] == true).length;
    final spinClaimed = spin['claimed'] == true;

    Widget heading(String t, [String? s]) => Padding(
          padding: const EdgeInsets.fromLTRB(2, 18, 2, 8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
            Text(t, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.ink)),
            if (s != null) ...[const SizedBox(width: 8), Text(s, style: TextStyle(color: pal.muted, fontSize: 12))],
          ]),
        );

    return Scaffold(
      backgroundColor: pal.bg,
      appBar: AppBar(
        title: const Text('🎁 Daily Rewards'),
        actions: [Padding(padding: const EdgeInsets.only(right: 14), child: Center(child: Text('💳 ${_commas(bal)}', style: const TextStyle(fontWeight: FontWeight.w800)))), ...shellActions(context, widget.app)],
      ),
      body: withChatStrip(widget.app, _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.fromLTRB(14, 12, 14, 30), children: [
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(22),
                    gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF09B4F3), Color(0xFF3A6FE0), Color(0xFF7C3AED)]),
                    boxShadow: const [BoxShadow(color: Color(0x4D3A6FE0), blurRadius: 24, offset: Offset(0, 10))],
                  ),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text((_d['today'] ?? '').toString(), style: const TextStyle(color: Colors.white70, fontWeight: FontWeight.w700, letterSpacing: 0.6, fontSize: 12)),
                        const SizedBox(height: 4),
                        Text('Earn up to ${_commas(max)} coins today', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 18, height: 1.2)),
                        const SizedBox(height: 6),
                        Text('🔥 ${_i(streak['days'], 1)}-day streak · ${_commas(claimedToday)} claimed', style: const TextStyle(color: Colors.white, fontSize: 12.5)),
                        const SizedBox(height: 10),
                        if (readyCount > 0)
                          ElevatedButton(
                            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFFBBF24), foregroundColor: const Color(0xFF7C2D12), shape: const StadiumBorder()),
                            onPressed: _busy == 'claim_all' ? null : () => _claim('claim_all'),
                            child: Text('Claim all ready ($readyCount)', style: const TextStyle(fontWeight: FontWeight.w900)),
                          )
                        else
                          const Text('Play, chat and send gifts to fill the bar', style: TextStyle(color: Colors.white70, fontSize: 12)),
                      ]),
                    ),
                    _Ring(pct: claimedToday / math.max(1, max), label: '${(claimedToday * 100 / math.max(1, max)).round()}%', sub: 'today'),
                  ]),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(18),
                    color: spinClaimed ? pal.card : Color.alphaBlend(const Color(0xFFFB923C).withValues(alpha: 0.13), pal.card),
                    border: Border.all(color: spinClaimed ? pal.border : const Color(0xFFFDBA74), width: 1.5),
                  ),
                  child: Row(children: [
                    Text('🎡', style: TextStyle(fontSize: 34, color: spinClaimed ? Colors.grey : null)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('Lucky Spin', style: TextStyle(fontWeight: FontWeight.w900, color: pal.ink)),
                        Text(spinClaimed ? 'You won ${_commas(_i(spin['lastWin']))} coins today — come back tomorrow' : 'Spin free once a day: 500 – 10,000 coins',
                            style: TextStyle(color: pal.muted, fontSize: 12)),
                      ]),
                    ),
                    const SizedBox(width: 8),
                    MigGlossyButton(
                      label: spinClaimed ? 'View' : 'Spin now',
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                      onPressed: () async {
                        await showSpinPopup(context, widget.app, data: _d);
                        _load();
                      },
                    ),
                  ]),
                ),
                heading('7-day login streak', 'Day $cur of 7'),
                Row(children: [
                  for (var i = 0; i < ladder.length; i++)
                    Expanded(
                      child: Builder(builder: (_) {
                        final d = i + 1;
                        final done = d < cur || (d == cur && streakClaimed);
                        final today = d == cur && !streakClaimed;
                        return AnimatedContainer(
                          duration: const Duration(milliseconds: 300),
                          margin: const EdgeInsets.symmetric(horizontal: 2.5),
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          decoration: BoxDecoration(
                            color: done ? Color.alphaBlend(const Color(0xFF22C55E).withValues(alpha: 0.14), pal.card) : (today ? Color.alphaBlend(const Color(0xFFFB923C).withValues(alpha: 0.18), pal.card) : pal.raised),
                            borderRadius: BorderRadius.circular(14),
                            border: today ? Border.all(color: const Color(0xFFFB923C), width: 2) : null,
                          ),
                          child: Column(children: [
                            Container(
                              width: 28,
                              height: 28,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(shape: BoxShape.circle, color: done ? const Color(0xFF22C55E) : (today ? const Color(0xFFFBBF24) : pal.border)),
                              child: Text(done ? '✓' : (d == 7 ? '🏆' : '🪙'), style: TextStyle(fontSize: 14, color: done ? Colors.white : null, fontWeight: FontWeight.w900)),
                            ),
                            const SizedBox(height: 3),
                            Text(_fmtK(ladder[i]), style: TextStyle(fontWeight: FontWeight.w900, fontSize: 11, color: pal.ink)),
                            Text('D$d', style: TextStyle(fontSize: 9.5, color: pal.muted)),
                          ]),
                        );
                      }),
                    ),
                ]),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: MigGlossyButton(
                    label: streakClaimed ? 'Streak bonus claimed ✓' : 'Claim day $cur · +${_commas(_i(streak['reward']))} 💳',
                    loading: _busy == 'streak_bonus',
                    onPressed: streakClaimed ? null : () => _claim('streak_bonus'),
                  ),
                ),
                heading("Today's missions"),
                ...missions.map((m) => _card(m, pal)),
                heading('Milestones', 'one-time bonuses'),
                ...milestones.map((m) => _card(m, pal, milestone: true)),
              ]),
            )),
    );
  }
}
