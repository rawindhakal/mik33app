import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/buzz_post_card.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/photo_tools.dart';
import '../widgets/user_profile_sheet.dart';

String _abbr(int n) => n >= 10000 ? '${(n / 1000).toStringAsFixed(n >= 100000 ? 0 : 1)}k' : '$n';

/// One lean card of the two-column notes grid (from `/buzz?layout=grid`).
class GridNote {
  final int id;
  final String title, cover, text, actorName, createdAt;
  final double ratio;
  final int imageCount, likes, actorId;
  final bool likedByMe;
  final Map<String, dynamic> actorAvatar;
  const GridNote({required this.id, required this.title, required this.cover, required this.ratio, required this.imageCount, required this.text, required this.actorName, required this.actorId, required this.actorAvatar, required this.likes, required this.likedByMe, required this.createdAt});

  factory GridNote.fromJson(Map<String, dynamic> j) => GridNote(
        id: (j['id'] as num).toInt(),
        title: (j['title'] ?? '').toString(),
        cover: (j['cover'] ?? '').toString(),
        ratio: (j['ratio'] is num ? (j['ratio'] as num).toDouble() : 0).toDouble(),
        imageCount: j['imageCount'] is num ? (j['imageCount'] as num).toInt() : 0,
        text: (j['text'] ?? '').toString(),
        actorName: (j['actorName'] ?? '').toString(),
        actorId: j['actorId'] is num ? (j['actorId'] as num).toInt() : 0,
        actorAvatar: j['actorAvatar'] is Map ? Map<String, dynamic>.from(j['actorAvatar'] as Map) : const {},
        likes: j['likes'] is num ? (j['likes'] as num).toInt() : 0,
        likedByMe: j['likedByMe'] == true,
        createdAt: (j['createdAt'] ?? '').toString(),
      );
}

/// Splits notes into two columns, each new card going to the shorter one (a simple masonry, no package needed).
List<List<GridNote>> splitColumns(List<GridNote> notes) {
  final cols = <List<GridNote>>[[], []];
  final h = [0.0, 0.0];
  for (final n in notes) {
    final i = h[0] <= h[1] ? 0 : 1;
    cols[i].add(n);
    h[i] += (n.cover.isNotEmpty ? 1 / (n.ratio <= 0 ? 1 : n.ratio) : 1.0) + 0.32;
  }
  return cols;
}

class NotesGrid extends StatelessWidget {
  final AppState app;
  final List<GridNote> notes;
  const NotesGrid({super.key, required this.app, required this.notes});

  @override
  Widget build(BuildContext context) {
    final cols = splitColumns(notes);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var c = 0; c < 2; c++) ...[
          if (c == 1) const SizedBox(width: 8),
          Expanded(child: Column(children: [for (final n in cols[c]) _NoteCard(app: app, note: n)])),
        ],
      ],
    );
  }
}

class _NoteCard extends StatelessWidget {
  final AppState app;
  final GridNote note;
  const _NoteCard({required this.app, required this.note});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final hue = (note.id * 47) % 360;
    final cover = note.cover.isNotEmpty
        ? AspectRatio(
            aspectRatio: note.ratio <= 0 ? 1 : note.ratio,
            child: Stack(fit: StackFit.expand, children: [
              Image.network(photoUrl(app, note.cover), fit: BoxFit.cover, errorBuilder: (_, _, _) => Container(color: pal.border)),
              if (note.imageCount > 1)
                Positioned(
                  top: 6,
                  right: 6,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(99)),
                    child: Text('▦ ${note.imageCount}', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800)),
                  ),
                ),
            ]),
          )
        : AspectRatio(
            aspectRatio: 1,
            child: Container(
              padding: const EdgeInsets.all(14),
              alignment: Alignment.center,
              decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [HSLColor.fromAHSL(1, hue.toDouble(), 0.8, 0.62).toColor(), HSLColor.fromAHSL(1, (hue + 40) % 360.0, 0.8, 0.52).toColor()])),
              child: Text(note.title.isNotEmpty ? note.title : note.text, maxLines: 6, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 15, height: 1.25)),
            ),
          );
    return GestureDetector(
      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PostDetailScreen(app: app, postId: note.id))),
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(12), border: Border.all(color: pal.border)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          cover,
          if (note.cover.isNotEmpty && note.title.isNotEmpty)
            Padding(padding: const EdgeInsets.fromLTRB(9, 7, 9, 0), child: Text(note.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700, fontSize: 13.5, height: 1.3))),
          Padding(
            padding: const EdgeInsets.fromLTRB(9, 7, 9, 9),
            child: Row(children: [
              MigAvatar(avatar: note.actorAvatar, name: note.actorName, size: 20),
              const SizedBox(width: 5),
              Expanded(child: Text(note.actorName, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12))),
              Text('${note.likedByMe ? '❤️' : '🤍'} ${_abbr(note.likes)}', style: TextStyle(color: pal.muted, fontSize: 12)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// One post at full size, opened from a grid card, a search result or a shared link.
class PostDetailScreen extends StatefulWidget {
  final AppState app;
  final int postId;
  const PostDetailScreen({super.key, required this.app, required this.postId});
  @override
  State<PostDetailScreen> createState() => _PostDetailState();
}

class _PostDetailState extends State<PostDetailScreen> {
  MigBuzzItem? _item;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/buzz/${widget.postId}?view=1');
      if (mounted) setState(() => _item = MigBuzzItem.fromJson(Map<String, dynamic>.from(r['item'] as Map)));
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: const Text('Post'), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0),
      body: _item != null
          ? ListView(padding: const EdgeInsets.all(12), children: [
              BuzzPostCard(app: widget.app, item: _item!, onDeleted: () => Navigator.of(context).maybePop(), onChanged: _load),
            ])
          : Center(child: _error != null ? Text(_error!, style: TextStyle(color: pal.muted)) : const CircularProgressIndicator()),
    );
  }
}

/// A #tag page: header (count, trending rank, follow, join its room) and the newest posts with the tag.
class TagScreen extends StatefulWidget {
  final AppState app;
  final String tag;
  const TagScreen({super.key, required this.app, required this.tag});
  @override
  State<TagScreen> createState() => _TagScreenState();
}

class _TagScreenState extends State<TagScreen> {
  Map<String, dynamic>? _info;
  List<MigBuzzItem> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final tag = Uri.encodeComponent(widget.tag.replaceFirst('#', ''));
    try {
      final r = await Future.wait([widget.app.api.get('/discover/tag/$tag'), widget.app.api.get('/buzz?tag=$tag&limit=40')]);
      if (!mounted) return;
      setState(() {
        _info = Map<String, dynamic>.from(r[0]);
        _items = ((r[1]['items'] as List?) ?? []).whereType<Map>().map((e) => MigBuzzItem.fromJson(Map<String, dynamic>.from(e))).toList();
        _loading = false;
      });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  Future<void> _follow() async {
    try {
      final r = await widget.app.api.post('/discover/tag/${Uri.encodeComponent(widget.tag.replaceFirst('#', ''))}/follow', {});
      setState(() => _info = {...?_info, 'following': r['following'] == true});
      widget.app.showToast(r['following'] == true ? 'Following #${_info?['display']}' : 'Unfollowed');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final info = _info;
    final room = info?['room'] is Map ? Map<String, dynamic>.from(info!['room'] as Map) : null;
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: Text('#${info?['display'] ?? widget.tag}'), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.all(12), children: [
                if (info != null)
                  Container(
                    padding: const EdgeInsets.all(14),
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0x240EA5E9), Color(0x1FF97316)]), borderRadius: BorderRadius.circular(16)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${info['posts']} post${info['posts'] == 1 ? '' : 's'} · ${info['authors']} ${info['authors'] == 1 ? 'person' : 'people'}${info['trendingRank'] != null ? ' · 🔥 #${info['trendingRank']} trending' : ''}', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 10),
                      Wrap(spacing: 8, children: [
                        FilledButton.tonal(onPressed: _follow, child: Text(info['following'] == true ? '✓ Following' : '＋ Follow')),
                        if (room != null) FilledButton(onPressed: () => widget.app.openRoomById((room['id'] as num).toInt()), child: Text('💬 Join ${room['name']}')),
                      ]),
                    ]),
                  ),
                if (_error != null) Padding(padding: const EdgeInsets.all(20), child: Text(_error!, style: TextStyle(color: pal.muted))),
                for (final b in _items) BuzzPostCard(key: ValueKey('tag_${b.id}'), app: widget.app, item: b, onChanged: _load, onDeleted: () => setState(() => _items.removeWhere((x) => x.id == b.id))),
              ]),
            ),
    );
  }
}

/// Search, trending tags and rooms to join. Typeahead while typing, results by Posts / Tags / People / Rooms.
class DiscoverScreen extends StatefulWidget {
  final AppState app;
  const DiscoverScreen({super.key, required this.app});
  @override
  State<DiscoverScreen> createState() => _DiscoverScreenState();
}

class _DiscoverScreenState extends State<DiscoverScreen> {
  final _q = TextEditingController();
  Timer? _debounce;
  List<Map<String, dynamic>> _trending = [];
  List<Map<String, dynamic>> _rooms = [];
  Map<String, dynamic> _suggest = const {};
  String _tab = 'posts';
  bool _searched = false;
  bool _busy = false;
  List<dynamic> _results = [];
  int _token = 0;

  @override
  void initState() {
    super.initState();
    _loadTrending();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _q.dispose();
    super.dispose();
  }

  Future<void> _loadTrending() async {
    try {
      final r = await widget.app.api.get('/discover/trending');
      if (!mounted) return;
      setState(() {
        _trending = ((r['tags'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        _rooms = ((r['rooms'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      });
    } catch (_) {}
  }

  void _typing(String v) {
    _debounce?.cancel();
    setState(() => _searched = false);
    if (v.trim().isEmpty) return setState(() => _suggest = const {});
    _debounce = Timer(const Duration(milliseconds: 250), () async {
      final mine = ++_token;
      try {
        final r = await widget.app.api.get('/discover/suggest?q=${Uri.encodeComponent(v.trim())}');
        if (mounted && mine == _token) setState(() => _suggest = r);
      } catch (_) {}
    });
  }

  Future<void> _search() async {
    final q = _q.text.trim();
    if (q.isEmpty) return;
    _debounce?.cancel();
    final mine = ++_token;
    setState(() { _searched = true; _busy = true; });
    try {
      final r = await widget.app.api.get('/discover/search?q=${Uri.encodeComponent(q)}&type=$_tab${_tab == 'posts' ? '&layout=grid&limit=30' : ''}');
      if (mounted && mine == _token) setState(() { _results = (r['items'] as List?) ?? []; _busy = false; });
    } catch (e) {
      if (mounted) setState(() { _results = []; _busy = false; });
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  void _openTag(String name) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TagScreen(app: widget.app, tag: name)));

  Widget _row(MigPalette pal, {required Widget lead, required String title, String sub = '', required VoidCallback onTap}) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
          child: Row(children: [
            lead,
            const SizedBox(width: 10),
            Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 15))),
            if (sub.isNotEmpty) Flexible(child: Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12))),
          ]),
        ),
      );

  Widget _body(MigPalette pal) {
    if (_searched) {
      return ListView(padding: const EdgeInsets.all(12), children: [
        Wrap(spacing: 6, children: [
          for (final t in ['posts', 'tags', 'people', 'rooms'])
            ChoiceChip(label: Text(t[0].toUpperCase() + t.substring(1)), selected: _tab == t, onSelected: (_) { setState(() => _tab = t); _search(); }),
        ]),
        const SizedBox(height: 10),
        if (_busy) const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator()))
        else if (_results.isEmpty) Padding(padding: const EdgeInsets.all(30), child: Text('No $_tab found for “${_q.text.trim()}”.', textAlign: TextAlign.center, style: TextStyle(color: pal.muted)))
        else if (_tab == 'posts') NotesGrid(app: widget.app, notes: _results.whereType<Map>().map((e) => GridNote.fromJson(Map<String, dynamic>.from(e))).toList())
        else ..._results.whereType<Map>().map((x) {
          final m = Map<String, dynamic>.from(x);
          if (_tab == 'tags') return _row(pal, lead: const Text('#', style: TextStyle(fontSize: 20)), title: '#${m['display']}', sub: '${m['posts']} posts', onTap: () => _openTag('${m['name']}'));
          if (_tab == 'people') return _row(pal, lead: MigAvatar(avatar: m['avatar'] is Map ? Map<String, dynamic>.from(m['avatar'] as Map) : const {}, name: '${m['username']}', size: 30), title: '@${m['username']}', sub: 'Level ${m['level'] ?? 1}', onTap: () => showUserProfileSheet(context, widget.app, (m['id'] as num).toInt()));
          return _row(pal, lead: Text('${m['icon'] ?? '💬'}', style: const TextStyle(fontSize: 20)), title: '${m['name']}', sub: '${m['description'] ?? ''}', onTap: () => widget.app.openRoomById((m['id'] as num).toInt()));
        }),
      ]);
    }
    if (_q.text.trim().isNotEmpty && _suggest.isNotEmpty) {
      final tags = (_suggest['tags'] as List?) ?? [];
      final people = (_suggest['people'] as List?) ?? [];
      final rooms = (_suggest['rooms'] as List?) ?? [];
      return ListView(padding: const EdgeInsets.all(12), children: [
        _row(pal, lead: const Text('🔎', style: TextStyle(fontSize: 18)), title: 'Search “${_q.text.trim()}”', onTap: _search),
        for (final t in tags.whereType<Map>()) _row(pal, lead: const Text('#', style: TextStyle(fontSize: 20)), title: '#${t['display']}', sub: '${t['posts']} posts', onTap: () => _openTag('${t['name']}')),
        for (final u in people.whereType<Map>()) _row(pal, lead: MigAvatar(avatar: u['avatar'] is Map ? Map<String, dynamic>.from(u['avatar'] as Map) : const {}, name: '${u['username']}', size: 28), title: '@${u['username']}', onTap: () => showUserProfileSheet(context, widget.app, (u['id'] as num).toInt())),
        for (final r in rooms.whereType<Map>()) _row(pal, lead: Text('${r['icon'] ?? '💬'}', style: const TextStyle(fontSize: 20)), title: '${r['name']}', onTap: () => widget.app.openRoomById((r['id'] as num).toInt())),
      ]);
    }
    return ListView(padding: const EdgeInsets.all(12), children: [
      Padding(padding: const EdgeInsets.fromLTRB(4, 6, 4, 6), child: Text('🔥 Trending now', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800, fontSize: 13))),
      if (_trending.isEmpty) Padding(padding: const EdgeInsets.all(14), child: Text('No trending tags yet. Post with a #tag to start one!', style: TextStyle(color: pal.muted))),
      for (final t in _trending)
        _row(pal, lead: SizedBox(width: 22, child: Text('${t['rank']}', textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFF97316), fontWeight: FontWeight.w900))), title: '#${t['display']}', sub: '${t['posts']} new · ${t['authors']} people', onTap: () => _openTag('${t['name']}')),
      if (_rooms.isNotEmpty) ...[
        Padding(padding: const EdgeInsets.fromLTRB(4, 16, 4, 8), child: Text('💬 Rooms to join', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800, fontSize: 13))),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final r in _rooms)
            ActionChip(avatar: Text('${r['icon'] ?? '💬'}'), label: Text('${r['name']}'), onPressed: () => widget.app.openRoomById((r['id'] as num).toInt())),
        ]),
      ],
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(
        backgroundColor: pal.card,
        foregroundColor: pal.ink,
        elevation: 0,
        titleSpacing: 0,
        title: TextField(
          controller: _q,
          autofocus: true,
          textInputAction: TextInputAction.search,
          onChanged: _typing,
          onSubmitted: (_) => _search(),
          decoration: const InputDecoration(hintText: 'Search posts, #tags, people, rooms', border: InputBorder.none),
        ),
        actions: [IconButton(tooltip: 'Saved', icon: const Icon(Icons.bookmark_border_rounded), onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CollectionsScreen(app: widget.app))))],
      ),
      body: _body(pal),
    );
  }
}

/// My collections, and one collection as a grid.
class CollectionsScreen extends StatefulWidget {
  final AppState app;
  const CollectionsScreen({super.key, required this.app});
  @override
  State<CollectionsScreen> createState() => _CollectionsScreenState();
}

class _CollectionsScreenState extends State<CollectionsScreen> {
  List<Map<String, dynamic>> _cols = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/discover/collections');
      if (mounted) setState(() { _cols = ((r['collections'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList(); _loading = false; });
    } catch (e) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _create() async {
    final ctrl = TextEditingController();
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New collection'),
        content: TextField(controller: ctrl, maxLength: 40, autofocus: true, decoration: const InputDecoration(hintText: 'Name')),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text.trim()), child: const Text('Create'))],
      ),
    );
    if (name == null || name.isEmpty) return;
    try {
      await widget.app.api.post('/discover/collections', {'name': name});
      _load();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: const Text('Saved'), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0, actions: [IconButton(icon: const Icon(Icons.add_rounded), tooltip: 'New collection', onPressed: _create)]),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : GridView.count(
              crossAxisCount: 2,
              padding: const EdgeInsets.all(12),
              mainAxisSpacing: 10,
              crossAxisSpacing: 10,
              childAspectRatio: 0.82,
              children: [
                for (final c in _cols)
                  GestureDetector(
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CollectionItemsScreen(app: widget.app, id: (c['id'] as num).toInt(), name: '${c['name']}'))).then((_) => _load()),
                    child: Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: pal.border)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Expanded(
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(10),
                            child: SizedBox.expand(
                              child: (c['cover'] ?? '').toString().isNotEmpty
                                  ? Image.network(photoUrl(widget.app, '${c['cover']}'), fit: BoxFit.cover, errorBuilder: (_, _, _) => Container(color: pal.border))
                                  : Container(color: pal.border, alignment: Alignment.center, child: const Text('🔖', style: TextStyle(fontSize: 32))),
                            ),
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text('${c['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                        Text('${c['count']} post${c['count'] == 1 ? '' : 's'}${c['isPrivate'] == true ? ' · 🔒' : ''}', style: TextStyle(color: pal.muted, fontSize: 12)),
                      ]),
                    ),
                  ),
              ],
            ),
    );
  }
}

class CollectionItemsScreen extends StatefulWidget {
  final AppState app;
  final int id;
  final String name;
  const CollectionItemsScreen({super.key, required this.app, required this.id, required this.name});
  @override
  State<CollectionItemsScreen> createState() => _CollectionItemsState();
}

class _CollectionItemsState extends State<CollectionItemsScreen> {
  List<GridNote> _notes = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/discover/collections/${widget.id}/items?layout=grid');
      if (mounted) setState(() { _notes = ((r['items'] as List?) ?? []).whereType<Map>().map((e) => GridNote.fromJson(Map<String, dynamic>.from(e))).toList(); _loading = false; });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _delete() async {
    try {
      await widget.app.api.delete('/discover/collections/${widget.id}');
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: Text(widget.name), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0, actions: [if (widget.name != 'Saved') IconButton(icon: const Icon(Icons.delete_outline_rounded), tooltip: 'Delete collection', onPressed: _delete)]),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _notes.isEmpty
              ? Center(child: Text('Nothing here yet.\nTap 🔖 Save on any post.', textAlign: TextAlign.center, style: TextStyle(color: pal.muted)))
              : RefreshIndicator(onRefresh: _load, child: ListView(padding: const EdgeInsets.all(12), children: [NotesGrid(app: widget.app, notes: _notes)])),
    );
  }
}
