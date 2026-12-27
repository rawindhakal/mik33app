import '../widgets/event_cards.dart';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/buzz_social.dart' show audienceLabel;
import '../widgets/card_style.dart';
import '../widgets/photo_tools.dart';
import '../widgets/place_picker.dart';

// ---------------------------------------------------------------- drafts (kept on this phone, per account)

String _draftKey(AppState app) => 'mig33_drafts_${app.me?.id}';

Future<List<Map<String, dynamic>>> loadDrafts(AppState app) async {
  try {
    final raw = (await SharedPreferences.getInstance()).getString(_draftKey(app));
    return ((jsonDecode(raw ?? '[]') as List)).whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
  } catch (_) {
    return [];
  }
}

Future<void> _storeDrafts(AppState app, List<Map<String, dynamic>> list) async => (await SharedPreferences.getInstance()).setString(_draftKey(app), jsonEncode(list.take(20).toList()));

Future<void> _removeDraft(AppState app, int id) async => _storeDrafts(app, (await loadDrafts(app)).where((d) => d['id'] != id).toList());

// ---------------------------------------------------------------- composer

/// Full-screen "New post": up to 10 photos, a card preview for short text, audience and check-in.
/// Closing it keeps what you wrote as a draft. Pops `true` after posting.
class ComposeScreen extends StatefulWidget {
  final AppState app;
  final Map<String, dynamic>? draft;
  final String text;
  final Map<String, dynamic>? event; // an event to tag
  final Map<String, dynamic>? gift; // a gift to show off
  const ComposeScreen({super.key, required this.app, this.draft, this.text = '', this.event, this.gift});

  @override
  State<ComposeScreen> createState() => _ComposeState();
}

class _ComposeState extends State<ComposeScreen> {
  late final _d = widget.draft ?? const <String, dynamic>{};
  late final _ctrl = TextEditingController(text: (_d['text'] ?? widget.text).toString());
  late final _titleCtrl = TextEditingController(text: (_d['title'] ?? '').toString());
  late final int _draftId = (_d['id'] as num?)?.toInt() ?? DateTime.now().millisecondsSinceEpoch;
  late final List<String> _saved = ((_d['images'] as List?) ?? const []).map((e) => '$e').toList(); // uploaded in an earlier session
  final List<PhotoUpload> _photos = [];
  PlaceChoice? _place; // a real place from the map data, or a typed name
  PlaceChoice? _suggested; // nearest business, offered with one tap
  late String _audience = (_d['audience'] ?? 'public').toString();
  late String _style = (_d['cardStyle'] ?? 'paper').toString();
  bool _posting = false;
  bool _done = false;
  late Map<String, dynamic>? _event = widget.event ?? (_d['event'] is Map ? Map<String, dynamic>.from(_d['event'] as Map) : null);

  @override
  void initState() {
    super.initState();
    final p = _d['place'];
    if (p is Map) _place = PlaceChoice(id: (p['id'] as num?)?.toInt(), name: '${p['name']}', icon: '${p['icon'] ?? '📍'}');
    _suggest();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    _titleCtrl.dispose();
    super.dispose();
  }

  Future<void> _suggest() async {
    // Only when location permission was already given: no pop-up out of nowhere.
    try {
      final perm = await Geolocator.checkPermission();
      if (perm != LocationPermission.whileInUse && perm != LocationPermission.always) return;
    } catch (_) {
      return;
    }
    final p = await suggestNearbyPlace(widget.app);
    if (mounted && p != null && _place == null) setState(() => _suggested = p);
  }

  int get _photoCount => _saved.length + _photos.length;
  String get _text => _ctrl.text.trim();
  bool get _asCard => _photoCount == 0 && _text.isNotEmpty && _text.length <= 200;
  bool get _ready => _text.length >= 2 || _photoCount > 0 || _event != null || widget.gift != null || _titleCtrl.text.trim().length >= 2;

  Future<void> _keepDraft() async {
    if (_done) return;
    final images = [..._saved, for (final p in _photos) ?p.url];
    if (_text.isEmpty && _titleCtrl.text.trim().isEmpty && images.isEmpty && _event == null) return _removeDraft(widget.app, _draftId);
    final list = (await loadDrafts(widget.app)).where((d) => d['id'] != _draftId).toList();
    list.insert(0, {
      'id': _draftId,
      'text': _ctrl.text,
      'title': _titleCtrl.text,
      'images': images,
      'audience': _audience,
      'cardStyle': _style,
      if (_event != null) 'event': {'id': _event!['id'], 'title': _event!['title'], 'startsAt': _event!['startsAt']},
      if (_place != null) 'place': {'id': _place!.id, 'name': _place!.name, 'icon': _place!.icon},
    });
    await _storeDrafts(widget.app, list);
    widget.app.showToast('Saved to drafts');
  }

  Future<void> _post() async {
    if (_photos.any((p) => p.failed)) return widget.app.showToast('A photo failed to upload: tap it to retry or remove it', isError: true);
    if (_photos.any((p) => p.url == null)) return widget.app.showToast('Wait for the photo to finish uploading…', isError: true);
    setState(() => _posting = true);
    try {
      await widget.app.api.post('/buzz', {
        'text': _text,
        'images': [..._saved, for (final p in _photos) p.url],
        'audience': _audience,
        if (_titleCtrl.text.trim().isNotEmpty) 'title': _titleCtrl.text.trim(),
        if (_asCard) 'cardStyle': _style,
        if (_event != null) 'eventId': _event!['id'],
        if (widget.gift != null) 'giftId': widget.gift!['id'],
        if (_place?.id != null) 'placeId': _place!.id else if (_place != null) 'place': _place!.name,
      });
      _done = true;
      await _removeDraft(widget.app, _draftId);
      widget.app.showToast('Posted!');
      widget.app.refreshBuzz();
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
      if (mounted) setState(() => _posting = false);
    }
  }

  Future<void> _addPhoto() async {
    if (_photoCount >= 10) return widget.app.showToast('You can add up to 10 photos', isError: true);
    final bytes = await pickLocalPhoto(context, widget.app);
    if (bytes == null || !mounted) return;
    final up = PhotoUpload(bytes);
    setState(() => _photos.add(up));
    up.start(widget.app);
  }

  Widget _thumb(Widget image, VoidCallback onRemove) => Stack(children: [
        ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 92, height: 92, child: image)),
        Positioned(right: 4, top: 4, child: InkWell(onTap: onRemove, child: const CircleAvatar(radius: 11, backgroundColor: Colors.black54, child: Icon(Icons.close, size: 13, color: Colors.white)))),
      ]);

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    InputDecoration bare(String hint) => InputDecoration(counterText: '', hintText: hint, hintStyle: TextStyle(color: pal.muted), filled: false, border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, contentPadding: const EdgeInsets.symmetric(vertical: 10));
    return PopScope(
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) _keepDraft();
      },
      child: Scaffold(
        backgroundColor: pal.card,
        appBar: AppBar(
          title: const Text('New post'),
          backgroundColor: pal.card,
          foregroundColor: pal.ink,
          elevation: 0,
          leading: IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(context).maybePop()),
          actions: [
            Padding(
              padding: const EdgeInsets.only(right: 10),
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: const Color(0xFFFF2E63), foregroundColor: Colors.white, shape: const StadiumBorder()),
                onPressed: (_posting || !_ready) ? null : _post,
                child: Text(_posting ? '…' : 'Post'),
              ),
            ),
          ],
        ),
        body: SafeArea(
          child: Column(children: [
            Expanded(
              child: ListView(padding: const EdgeInsets.symmetric(horizontal: 16), children: [
                TextField(controller: _titleCtrl, maxLength: 40, onChanged: (_) => setState(() {}), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800), decoration: bare('Title (optional)')),
                Divider(height: 1, color: pal.border),
                TextField(controller: _ctrl, autofocus: widget.draft == null, maxLength: 20000, minLines: 4, maxLines: null, keyboardType: TextInputType.multiline, onChanged: (_) => setState(() {}), style: const TextStyle(fontSize: 16, height: 1.45), decoration: bare("What's on your mind?")),
                if (_asCard) ...[
                  const SizedBox(height: 6),
                  Center(child: SizedBox(width: 150, child: QuoteCard(text: _text, style: _style))),
                  const SizedBox(height: 12),
                  Wrap(alignment: WrapAlignment.center, spacing: 10, runSpacing: 10, children: [
                    for (final e in kCardStyles.entries)
                      Semantics(
                        button: true,
                        selected: _style == e.key,
                        label: '${e.key} card',
                        child: GestureDetector(
                          onTap: () => setState(() => _style = e.key),
                          child: Container(width: 34, height: 34, decoration: BoxDecoration(color: e.value.$1, shape: BoxShape.circle, border: Border.all(color: _style == e.key ? const Color(0xFFFF2E63) : pal.border, width: _style == e.key ? 3 : 1.5))),
                        ),
                      ),
                  ]),
                ],
                if (_photoCount > 0)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Wrap(spacing: 8, runSpacing: 8, children: [
                      for (var i = 0; i < _saved.length; i++) _thumb(Image.network(photoUrl(widget.app, _saved[i]), fit: BoxFit.cover), () => setState(() => _saved.removeAt(i))),
                      for (var i = 0; i < _photos.length; i++) _thumb(UploadThumb(upload: _photos[i], width: 92, height: 92, onRetry: () => _photos[i].start(widget.app)), () => setState(() => _photos.removeAt(i))),
                    ]),
                  ),
                if (_place != null)
                  Align(alignment: Alignment.centerLeft, child: InputChip(label: Text('📍 ${_place!.id != null ? '${_place!.icon} ' : ''}${_place!.name}'), onDeleted: () => setState(() => _place = null)))
                else if (_suggested != null)
                  Align(alignment: Alignment.centerLeft, child: ActionChip(label: Text('📍 Check in at ${_suggested!.icon} ${_suggested!.name}?'), onPressed: () => setState(() { _place = _suggested; _suggested = null; }))),
                if (_event != null)
                  Align(alignment: Alignment.centerLeft, child: InputChip(label: Text('🎟️ ${_event!['title']} · ${eventWhen(_event!['startsAt'])}', softWrap: true, maxLines: 4), onDeleted: () => setState(() => _event = null))),
                if (widget.gift != null)
                  Align(alignment: Alignment.centerLeft, child: Chip(label: Text('🎁 ${widget.gift!['name']} · @${widget.gift!['from']} → @${widget.gift!['to']}'))),
                const SizedBox(height: 20),
              ]),
            ),
            Divider(height: 1, color: pal.border),
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 4, 8, 4),
              child: Wrap(spacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                TextButton.icon(onPressed: _addPhoto, icon: const Icon(Icons.image_outlined), label: Text(_photoCount == 0 ? 'Photo' : 'Photo $_photoCount/10')),
                TextButton.icon(
                  onPressed: () async {
                    final r = await pickPlace(context, widget.app);
                    if (r != null && mounted) setState(() { _place = r; _suggested = null; });
                  },
                  icon: const Icon(Icons.place_outlined),
                  label: const Text('Check in'),
                ),
                TextButton.icon(
                  onPressed: () async {
                    final e = await pickEvent(context, widget.app);
                    if (e != null && mounted) setState(() => _event = e);
                  },
                  icon: const Icon(Icons.confirmation_number_outlined),
                  label: const Text('Event'),
                ),
                PopupMenuButton<String>(
                  onSelected: (v) => setState(() => _audience = v),
                  itemBuilder: (_) => [for (final a in const ['public', 'followers', 'friends', 'private']) PopupMenuItem(value: a, child: Text(audienceLabel(a)))],
                  child: Padding(padding: const EdgeInsets.all(10), child: Text('${audienceLabel(_audience)} ▾', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700, fontSize: 13))),
                ),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- drafts list

class DraftsScreen extends StatefulWidget {
  final AppState app;
  const DraftsScreen({super.key, required this.app});
  @override
  State<DraftsScreen> createState() => _DraftsState();
}

class _DraftsState extends State<DraftsScreen> {
  List<Map<String, dynamic>>? _list;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final l = await loadDrafts(widget.app);
    if (mounted) setState(() => _list = l);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final list = _list;
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: const Text('Drafts'), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0),
      body: list == null
          ? const Center(child: CircularProgressIndicator())
          : list.isEmpty
              ? Center(child: Text('No drafts. Close a post you started and it is kept here.', textAlign: TextAlign.center, style: TextStyle(color: pal.muted)))
              : ListView(padding: const EdgeInsets.all(12), children: [
                  for (final d in list)
                    Card(
                      color: pal.card,
                      child: ListTile(
                        title: Text('${d['title']}'.isNotEmpty ? '${d['title']}' : ('${d['text']}'.isNotEmpty ? '${d['text']}' : 'Photo post'), maxLines: 2, overflow: TextOverflow.ellipsis),
                        subtitle: Text('${((d['images'] as List?) ?? const []).length} photo(s) · ${audienceLabel('${d['audience']}')}'),
                        onTap: () async {
                          await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ComposeScreen(app: widget.app, draft: d)));
                          // The composer saves as it closes; give it a moment before reading the list again.
                          await Future<void>.delayed(const Duration(milliseconds: 300));
                          await _load();
                        },
                        trailing: IconButton(
                          tooltip: 'Delete draft',
                          icon: const Icon(Icons.delete_outline),
                          onPressed: () async {
                            await _removeDraft(widget.app, (d['id'] as num).toInt());
                            await _load();
                          },
                        ),
                      ),
                    ),
                ]),
    );
  }
}
