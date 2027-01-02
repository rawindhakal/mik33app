import '../widgets/chat_strip.dart';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'me_screen.dart';
import '../widgets/mig_icons.dart';
import 'community_screens.dart';
import 'store_screen.dart';

/// mivooCredit balance, shortcuts, and the full history loaded while scrolling.
class WalletScreen extends StatefulWidget {
  final AppState app;
  const WalletScreen({super.key, required this.app});

  @override
  State<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends State<WalletScreen> {
  static const _filters = [('all', 'All'), ('in', 'Received'), ('out', 'Spent')];
  final _scroll = ScrollController();
  final List<Map<String, dynamic>> _items = [];
  String _filter = 'all';
  int? _before;
  int? _balance;
  int _received = 0;
  int _spent = 0;
  int _generation = 0;
  bool _busy = false;
  bool _done = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_error == null && _scroll.position.extentAfter < 400) _load();
    });
    _load();
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (_busy || _done) return;
    final mine = _generation;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final cursor = _before == null ? '' : '&before=$_before';
      final res = await widget.app.api.get('/credits/history?type=$_filter&limit=30$cursor');
      if (!mounted || mine != _generation) return;
      setState(() {
        _items.addAll(((res['history'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)));
        _before = (res['nextBefore'] as num?)?.toInt();
        _done = _before == null;
        _balance = (res['balance'] as num?)?.toInt();
        _received = ((res['month'] as Map?)?['received'] as num?)?.toInt() ?? 0;
        _spent = ((res['month'] as Map?)?['spent'] as num?)?.toInt() ?? 0;
        _busy = false;
      });
    } catch (e) {
      if (!mounted || mine != _generation) return;
      setState(() {
        _error = e.toString();
        _busy = false;
      });
    }
  }

  Future<void> _reload([String? filter]) {
    _generation++;
    setState(() {
      _filter = filter ?? _filter;
      _items.clear();
      _before = null;
      _busy = false;
      _done = false;
    });
    return _load();
  }

  void _openStore(int tab) {
    widget.app.storeInitialTab = tab;
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => Scaffold(appBar: AppBar(title: const Text('Store'), actions: shellActions(context, widget.app)), body: withChatStrip(widget.app, StoreScreen(app: widget.app))),
    ));
  }

  String _iconFor(String reason) {
    final r = reason.toLowerCase();
    if (RegExp('sent to|received from|transfer').hasMatch(r)) return 'send';
    if (r.contains('gift')) return 'gift';
    if (RegExp('reward|streak|mission|daily|milestone|bonus|welcome|drop').hasMatch(r)) return 'star';
    if (RegExp('dice|card|patti|cricket|royale|bet|pot|game|won|win').hasMatch(r)) return 'game';
    if (RegExp('store|bought|purchase|unlock').hasMatch(r)) return 'store';
    return 'coin';
  }

  static const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /// Server times are UTC without a zone marker.
  DateTime? _when(Object? raw) => DateTime.tryParse('${'$raw'.replaceFirst(' ', 'T')}Z')?.toLocal();

  String _day(DateTime? d) => d == null ? '' : '${d.day} ${_months[d.month - 1]} ${d.year}';

  String _time(DateTime? d) => d == null ? '' : '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';

  static String _group(int v) => v.abs().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final balance = _balance ?? widget.app.me?.mikCredit ?? 0;

    Widget action(String icon, String label, VoidCallback onTap) => Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Material(
              color: Colors.white.withValues(alpha: 0.18),
              borderRadius: BorderRadius.circular(14),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: onTap,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Column(
                    children: [
                      MigIcon(icon, size: 20, color: Colors.white),
                      const SizedBox(height: 4),
                      Text(label, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );

    final header = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.fromLTRB(14, 20, 14, 14),
          decoration: BoxDecoration(gradient: acc.gradient, borderRadius: BorderRadius.circular(24)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('  mivooCredit balance', style: TextStyle(color: Colors.white70, fontSize: 13, fontWeight: FontWeight.w600)),
              FittedBox(
                child: Text('  ${_group(balance)}', style: const TextStyle(color: Colors.white, fontSize: 38, fontWeight: FontWeight.w900, letterSpacing: -1)),
              ),
              Text('    +${_group(_received)} in 30 days   −${_group(_spent)} spent', style: const TextStyle(color: Colors.white, fontSize: 12)),
              const SizedBox(height: 8),
              const Text(
                'mivooCredit is an in-app currency for games, gifts and the store. It has no monetary value and cannot be bought, sold or exchanged for money.',
                style: TextStyle(color: Colors.white70, fontSize: 11, height: 1.3),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  if (widget.app.isOn('transfer')) action('send', 'Send', () async {
                    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => TransferCreditsScreen(app: widget.app)));
                    if (mounted) _reload();
                  }),
                  action('star', 'Earn', () => _openStore(3)),
                  if (widget.app.isOn('market')) action('store', 'Store', () => _openStore(0)),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(14)),
          child: Row(
            children: [
              for (final f in _filters)
                Expanded(
                  child: GestureDetector(
                    onTap: () => _reload(f.$1),
                    child: Container(
                      height: 34,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: _filter == f.$1 ? pal.card : Colors.transparent, borderRadius: BorderRadius.circular(11)),
                      child: Text(f.$2, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: _filter == f.$1 ? pal.ink : pal.muted)),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );

    return RefreshIndicator(
      onRefresh: _reload,
      child: ListView.builder(
        controller: _scroll,
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 24),
        itemCount: _items.length + 2,
        itemBuilder: (_, i) {
          if (i == 0) return header;
          if (i == _items.length + 1) {
            return Padding(
              padding: const EdgeInsets.all(16),
              child: Center(
                child: _error != null
                    ? TextButton(onPressed: _load, child: Text('$_error · tap to retry'))
                    : _busy
                        ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                        : Text(_items.isEmpty ? 'Nothing here yet' : (_done ? 'That’s everything' : ''), style: TextStyle(color: pal.muted, fontSize: 12.5)),
              ),
            );
          }
          final h = _items[i - 1];
          final at = _when(h['created_at']);
          final newDay = i == 1 || _day(_when(_items[i - 2]['created_at'])) != _day(at);
          final amount = (h['amount'] as num?)?.toInt() ?? 0;
          final up = amount >= 0;
          final reason = (h['reason'] ?? 'Activity').toString();
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (newDay)
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 14, 4, 6),
                  child: Text(_day(at), style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              Container(
                margin: const EdgeInsets.only(bottom: 6),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: pal.border)),
                child: Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(12)),
                      child: MigIcon(_iconFor(reason), size: 20, color: pal.muted),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(reason.isEmpty ? 'Activity' : '${reason[0].toUpperCase()}${reason.substring(1)}', style: TextStyle(color: pal.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
                          Text(_time(at), style: TextStyle(color: pal.muted, fontSize: 11.5)),
                        ],
                      ),
                    ),
                    Text('${up ? '+' : '−'}${_group(amount)}', style: TextStyle(fontWeight: FontWeight.w900, color: up ? const Color(0xFF12A150) : const Color(0xFFE5484D))),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
