import 'package:flutter/material.dart';

import '../core/app_state.dart';
import '../core/theme.dart';

/// Entry effects: bought in the Store as packs of entries (several at once), chosen in Settings.
String _n(num v) => v.toInt().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');

List<Map<String, dynamic>> _effects(Map<String, dynamic>? d) =>
    ((d?['fx'] as List?) ?? const []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();

/// Store tab: pick how many packs of each effect, then pay for all of them together.
class EntryFxStore extends StatefulWidget {
  final AppState app;
  const EntryFxStore({super.key, required this.app});

  @override
  State<EntryFxStore> createState() => _EntryFxStoreState();
}

class _EntryFxStoreState extends State<EntryFxStore> with AutomaticKeepAliveClientMixin {
  Map<String, dynamic>? _d;
  String _error = '';
  final Map<String, int> _cart = {};
  bool _busy = false;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/extras/entry-fx');
      if (mounted) setState(() { _d = r; _error = ''; });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  int get _total => _effects(_d).fold(0, (s, f) => s + (f['price'] as num).toInt() * (_cart[f['code']] ?? 0));

  Future<void> _buy() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Buy entry effects?'),
        content: Text('Spend ${_n(_total)} coins.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Buy')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      final r = await widget.app.api.post('/extras/entry-fx/buy', {
        'items': [for (final e in _cart.entries) if (e.value > 0) {'code': e.key, 'qty': e.value}],
      });
      _cart.clear();
      _d = r;
      widget.app.showToast('Purchased!');
      await widget.app.refreshMe();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final pal = MigPalette.of(context);
    if (_d == null) return Center(child: _error.isEmpty ? const CircularProgressIndicator() : Text(_error, style: TextStyle(color: pal.muted)));
    final perPack = _n((_d!['perPack'] as num?) ?? 1000);
    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(12),
            children: [
              Text('An entry effect plays when you walk into a chatroom. One pack = $perPack entries. Choose which one to use in Settings.', style: TextStyle(color: pal.muted, fontSize: 12.5)),
              const SizedBox(height: 10),
              for (final f in _effects(_d))
                Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
                    child: Row(
                      children: [
                        Text('${f['icon']}', style: const TextStyle(fontSize: 26)),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${f['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                              Text('${_n(f['price'] as num)} coins / $perPack entries', style: TextStyle(color: pal.muted, fontSize: 12)),
                              Text((f['left'] as num) > 0 ? '${_n(f['left'] as num)} entries left' : 'You have none', style: TextStyle(color: pal.muted, fontSize: 12)),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Fewer',
                          icon: const Icon(Icons.remove_circle_outline),
                          onPressed: (_cart[f['code']] ?? 0) == 0 ? null : () => setState(() => _cart['${f['code']}'] = _cart['${f['code']}']! - 1),
                        ),
                        Text('${_cart[f['code']] ?? 0}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                        IconButton(
                          tooltip: 'More',
                          icon: const Icon(Icons.add_circle_outline),
                          onPressed: (_cart[f['code']] ?? 0) >= 50 ? null : () => setState(() => _cart['${f['code']}'] = (_cart['${f['code']}'] ?? 0) + 1),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
          child: SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _busy || _total == 0 ? null : _buy,
              child: Text(_total == 0 ? 'Choose packs to buy' : 'Buy · ${_n(_total)} coins', style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          ),
        ),
      ],
    );
  }
}

/// Settings block: which of the owned effects plays.
class EntryFxPicker extends StatefulWidget {
  final AppState app;
  final Future<void> Function() onShop;
  const EntryFxPicker({super.key, required this.app, required this.onShop});

  @override
  State<EntryFxPicker> createState() => _EntryFxPickerState();
}

class _EntryFxPickerState extends State<EntryFxPicker> {
  Map<String, dynamic>? _d;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/extras/entry-fx');
      if (mounted) setState(() => _d = r);
    } catch (_) {}
  }

  Future<void> _wear(String code) async {
    try {
      final r = await widget.app.api.post('/extras/entry-fx/$code');
      if (mounted) setState(() => _d = r);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final equipped = (_d?['equipped'] ?? '').toString();
    Widget row(String icon, String name, String sub, bool on, VoidCallback onTap, {bool shop = false}) => ListTile(
          leading: Text(icon, style: const TextStyle(fontSize: 22)),
          title: Text(name, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 14)),
          subtitle: Text(sub, style: TextStyle(color: pal.muted, fontSize: 12)),
          trailing: Icon(shop ? Icons.chevron_right_rounded : (on ? Icons.radio_button_checked : Icons.radio_button_off), color: on ? MigColors.brand : pal.muted),
          onTap: onTap,
        );
    return Container(
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
      clipBehavior: Clip.antiAlias,
      child: Material(
        type: MaterialType.transparency,
        child: Column(
          children: [
            row('🚫', 'None', 'No entry effect', equipped.isEmpty, () => _wear('none')),
            for (final f in _effects(_d))
              if ((f['left'] as num) > 0)
                row('${f['icon']}', '${f['name']}', '${_n(f['left'] as num)} entries left', equipped == f['code'], () => _wear('${f['code']}')),
            row('🛒', 'Get entry effects', 'Buy packs with coins in the Store', false, () async {
              await widget.onShop();
              await _load();
            }, shop: true),
          ],
        ),
      ),
    );
  }
}
