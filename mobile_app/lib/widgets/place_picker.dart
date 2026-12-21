import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../screens/discover_screen.dart';
import 'beam_screen.dart' show myPosition;

/// A real business or landmark from OpenStreetMap, or just a typed place name.
class PlaceChoice {
  final int? id;
  final String name, icon, label, address;
  final double? lat, lon;
  final int? distance;
  const PlaceChoice({this.id, required this.name, this.icon = '📍', this.label = '', this.address = '', this.lat, this.lon, this.distance});

  factory PlaceChoice.fromJson(Map<String, dynamic> j) {
    final c = j['category'] is Map ? Map<String, dynamic>.from(j['category'] as Map) : const <String, dynamic>{};
    return PlaceChoice(
      id: (j['id'] as num?)?.toInt(),
      name: (j['name'] ?? '').toString(),
      icon: (c['icon'] ?? '📍').toString(),
      label: (c['label'] ?? '').toString(),
      address: ((j['address'] ?? '').toString().isNotEmpty ? j['address'] : (j['city'] ?? '')).toString(),
      lat: (j['lat'] as num?)?.toDouble(),
      lon: (j['lon'] as num?)?.toDouble(),
      distance: (j['distance'] as num?)?.toInt(),
    );
  }
}

String _dist(int? m) => m == null ? '' : (m < 1000 ? '$m m' : '${(m / 1000).toStringAsFixed(1)} km');

/// Nearest business within ~150 m, only when location permission is already granted (no pop-up). Used for the one-tap suggestion.
Future<PlaceChoice?> suggestNearbyPlace(AppState app) async {
  try {
    final pos = await myPosition();
    if (pos == null) return null;
    final r = await app.api.get('/places/nearby?lat=${pos.$1}&lon=${pos.$2}&radius=150&limit=1');
    final items = (r['items'] as List?) ?? const [];
    return items.isEmpty ? null : PlaceChoice.fromJson(Map<String, dynamic>.from(items.first as Map));
  } catch (_) {
    return null;
  }
}

/// Bottom sheet: places near you, search by name, or just type one. Returns the choice or null.
Future<PlaceChoice?> pickPlace(BuildContext context, AppState app) => Navigator.of(context).push<PlaceChoice>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => _PlacePicker(app: app)));

class _PlacePicker extends StatefulWidget {
  final AppState app;
  const _PlacePicker({required this.app});
  @override
  State<_PlacePicker> createState() => _PlacePickerState();
}

class _PlacePickerState extends State<_PlacePicker> {
  final _q = TextEditingController();
  Timer? _debounce, _retry;
  List<PlaceChoice> _items = [];
  (double, double)? _pos;
  bool _loading = true;
  String _note = '';
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    _near();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _retry?.cancel();
    _q.dispose();
    super.dispose();
  }

  Future<void> _near({int tries = 0}) async {
    _retry?.cancel();
    final me = ++_seq;
    if (tries == 0) setState(() { _loading = true; _note = ''; });
    _pos ??= await myPosition();
    if (!mounted || me != _seq) return;
    if (_pos == null) return setState(() { _loading = false; _items = []; _note = 'Location is off. Search for the place by name above.'; });
    try {
      final r = await widget.app.api.get('/places/nearby?lat=${_pos!.$1}&lon=${_pos!.$2}&radius=500&limit=25');
      if (!mounted || me != _seq) return;
      final list = ((r['items'] as List?) ?? []).whereType<Map>().map((e) => PlaceChoice.fromJson(Map<String, dynamic>.from(e))).toList();
      final pending = r['pending'] == true;
      setState(() {
        _items = list;
        _loading = false;
        _note = pending ? (list.isEmpty ? 'The free map server is busy. Trying again…' : 'Showing what we have so far. The map is still loading.') : '';
      });
      // Map data downloads once per area and can take a few tries.
      if (pending && tries < 5) _retry = Timer(const Duration(seconds: 8), () => _near(tries: tries + 1));
      if (pending && tries >= 5 && list.isEmpty) setState(() => _note = 'The map server did not answer. Search for the place by name above.');
    } catch (e) {
      if (mounted && me == _seq) setState(() { _loading = false; _note = e.toString(); });
    }
  }

  void _typing(String v) {
    _debounce?.cancel();
    final t = v.trim();
    if (t.length < 2) {
      _debounce = Timer(const Duration(milliseconds: 200), _near);
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 350), () async {
      final me = ++_seq;
      setState(() => _loading = true);
      try {
        final pos = _pos == null ? '' : '&lat=${_pos!.$1}&lon=${_pos!.$2}';
        final r = await widget.app.api.get('/places/search?q=${Uri.encodeComponent(t)}$pos');
        if (!mounted || me != _seq) return;
        setState(() {
          _items = ((r['items'] as List?) ?? []).whereType<Map>().map((e) => PlaceChoice.fromJson(Map<String, dynamic>.from(e))).toList();
          _loading = false;
          _note = '';
        });
      } catch (e) {
        if (mounted && me == _seq) setState(() { _loading = false; _note = e.toString(); });
      }
    });
  }

  /// A business the map data does not have: saved where the member is standing, then checked in.
  Future<void> _addPlace() async {
    var cats = <Map<String, dynamic>>[];
    try {
      final r = await widget.app.api.get('/places/categories');
      cats = ((r['items'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    } catch (_) {}
    if (!mounted) return;
    final name = TextEditingController(text: _q.text.trim());
    final city = TextEditingController();
    final phone = TextEditingController();
    var cat = 'place';
    String error = '';
    var busy = false;
    final saved = await showModalBottomSheet<PlaceChoice>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        Future<void> save() async {
          if (name.text.trim().length < 2) return setS(() => error = 'Give the place a name (at least 2 letters).');
          setS(() { busy = true; error = ''; });
          final here = await myPosition();
          if (here == null) return setS(() { busy = false; error = 'We could not get your location. Turn on location and try again at the business.'; });
          try {
            final r = await widget.app.api.post('/places', {'name': name.text.trim(), 'category': cat, 'city': city.text.trim(), 'phone': phone.text.trim(), 'lat': here.$1, 'lon': here.$2});
            if (ctx.mounted) Navigator.pop(ctx, PlaceChoice.fromJson(Map<String, dynamic>.from(r['place'] as Map)));
          } catch (e) {
            setS(() { busy = false; error = e.toString().replaceFirst('Exception: ', ''); });
          }
        }

        return Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.of(ctx).viewInsets.bottom),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Add a place', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
              const SizedBox(height: 10),
              TextField(controller: name, maxLength: 80, decoration: const InputDecoration(labelText: 'Name', counterText: '')),
              DropdownButtonFormField<String>(
                initialValue: cat,
                decoration: const InputDecoration(labelText: 'Type'),
                items: [for (final c in cats) DropdownMenuItem(value: c['key'] as String, child: Text('${c['icon']} ${c['label']}'))],
                onChanged: (v) => setS(() => cat = v ?? 'place'),
              ),
              TextField(controller: city, maxLength: 60, decoration: const InputDecoration(labelText: 'Area / city (optional)', counterText: '')),
              TextField(controller: phone, maxLength: 40, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Phone (optional)', counterText: '')),
              const SizedBox(height: 6),
              const Text('📍 The place is saved at your current location, so be at the business when you add it. Your name is not shown on it.', style: TextStyle(fontSize: 12.5)),
              if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error, style: const TextStyle(color: Colors.red, fontSize: 13))),
              const SizedBox(height: 10),
              SizedBox(width: double.infinity, child: FilledButton(onPressed: busy ? null : save, child: Text(busy ? 'Saving…' : 'Save and check in'))),
            ]),
          ),
        );
      }),
    );
    if (saved != null && mounted) Navigator.pop(context, saved);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final typed = _q.text.trim();
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: const Text('📍 Check in'), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: Row(children: [
            Expanded(
              child: TextField(
                controller: _q,
                onChanged: _typing,
                maxLength: 80,
                decoration: InputDecoration(counterText: '', hintText: 'Search a business or place…', isDense: true, filled: true, fillColor: pal.card, border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none)),
              ),
            ),
            const SizedBox(width: 8),
            FilledButton.tonal(onPressed: () { _pos = null; _q.clear(); _near(); }, child: const Text('📡 Near me')),
          ]),
        ),
        if (_note.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: Text(_note, style: TextStyle(color: pal.muted, fontSize: 13))),
        Expanded(
          child: _loading && _items.isEmpty
              ? const Center(child: CircularProgressIndicator())
              : ListView(children: [
                  for (final p in _items)
                    ListTile(
                      onTap: () => Navigator.pop(context, p),
                      leading: Container(width: 40, height: 40, alignment: Alignment.center, decoration: BoxDecoration(color: pal.muted.withValues(alpha: .14), borderRadius: BorderRadius.circular(12)), child: Text(p.icon, style: const TextStyle(fontSize: 20))),
                      title: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                      subtitle: Text([p.label, p.address].where((x) => x.isNotEmpty).join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis),
                      trailing: Text(_dist(p.distance), style: TextStyle(color: pal.muted, fontSize: 12)),
                    ),
                  if (typed.length >= 2)
                    ListTile(
                      onTap: () => Navigator.pop(context, PlaceChoice(name: typed.length > 40 ? typed.substring(0, 40) : typed)),
                      leading: const Text('✏️', style: TextStyle(fontSize: 20)),
                      title: Text('Use “$typed”', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                      subtitle: const Text('Just write the place name'),
                    ),
                  ListTile(
                    onTap: _addPlace,
                    leading: const Text('➕', style: TextStyle(fontSize: 20)),
                    title: Text('Can’t find it? Add this place', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                    subtitle: const Text('Save it here so everyone can check in'),
                  ),
                  if (!_loading && _items.isEmpty && typed.length < 2 && _note.isEmpty) Padding(padding: const EdgeInsets.all(30), child: Center(child: Text('No places found nearby.', style: TextStyle(color: pal.muted)))),
                ]),
        ),
      ]),
    );
  }
}

/// A place's page: details and the public posts checked in there.
class PlaceScreen extends StatefulWidget {
  final AppState app;
  final int placeId;
  const PlaceScreen({super.key, required this.app, required this.placeId});
  @override
  State<PlaceScreen> createState() => _PlaceScreenState();
}

class _PlaceScreenState extends State<PlaceScreen> {
  Map<String, dynamic>? _place;
  List<GridNote> _notes = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/places/${widget.placeId}?layout=grid&limit=30');
      if (!mounted) return;
      setState(() {
        _place = Map<String, dynamic>.from(r['place'] as Map);
        _notes = ((r['posts'] as List?) ?? []).whereType<Map>().map((e) => GridNote.fromJson(Map<String, dynamic>.from(e))).toList();
        _loading = false;
      });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final p = _place;
    final c = p?['category'] is Map ? Map<String, dynamic>.from(p!['category'] as Map) : const <String, dynamic>{};
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: Text(p?['name']?.toString() ?? 'Place'), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : p == null
              ? Center(child: Text(_error ?? 'Place not found', style: TextStyle(color: pal.muted)))
              : ListView(padding: const EdgeInsets.all(12), children: [
                  Row(children: [
                    Text('${c['icon'] ?? '📍'}', style: const TextStyle(fontSize: 34)),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${p['name']}', style: TextStyle(color: pal.ink, fontSize: 18, fontWeight: FontWeight.w900)),
                      Text([c['label'], p['address'], p['city']].where((x) => x != null && x.toString().isNotEmpty).join(' · '), style: TextStyle(color: pal.muted)),
                      if ((p['hours'] ?? '').toString().isNotEmpty) Text('🕒 ${p['hours']}', style: TextStyle(color: pal.muted, fontSize: 12.5)),
                      if ((p['phone'] ?? '').toString().isNotEmpty) Text('📞 ${p['phone']}', style: TextStyle(color: pal.muted, fontSize: 12.5)),
                    ])),
                  ]),
                  const SizedBox(height: 10),
                  Wrap(spacing: 8, children: [
                    FilledButton.tonal(onPressed: () => launchUrl(Uri.parse('https://www.openstreetmap.org/?mlat=${p['lat']}&mlon=${p['lon']}#map=18/${p['lat']}/${p['lon']}'), mode: LaunchMode.externalApplication), child: const Text('🗺️ Open map')),
                    if ((p['website'] ?? '').toString().isNotEmpty) FilledButton.tonal(onPressed: () => launchUrl(Uri.parse('${p['website']}'), mode: LaunchMode.externalApplication), child: const Text('🌐 Website')),
                  ]),
                  const SizedBox(height: 14),
                  Text('Posts from here', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  if (_notes.isEmpty) Padding(padding: const EdgeInsets.all(20), child: Center(child: Text('No posts from here yet. Be the first to check in!', style: TextStyle(color: pal.muted)))) else NotesGrid(app: widget.app, notes: _notes),
                  Padding(padding: const EdgeInsets.all(14), child: Center(child: Text('Map data © OpenStreetMap contributors', style: TextStyle(color: pal.muted, fontSize: 11)))),
                ]),
    );
  }
}
