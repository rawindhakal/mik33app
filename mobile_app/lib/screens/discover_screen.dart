import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/buzz_post_card.dart';
import '../widgets/buzz_social.dart' show CommentSheet;
import '../widgets/card_style.dart';
import '../widgets/like_state.dart';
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
  final String cardStyle;
  final bool pinned, reposted;
  final Map<String, dynamic> actorAvatar;
  final String eventTitle;
  const GridNote({required this.id, required this.title, required this.cover, required this.ratio, required this.imageCount, required this.text, required this.actorName, required this.actorId, required this.actorAvatar, required this.likes, required this.likedByMe, required this.createdAt, this.cardStyle = '', this.pinned = false, this.reposted = false, this.eventTitle = ''});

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
        cardStyle: (j['cardStyle'] ?? '').toString(),
        pinned: j['pinned'] == true,
        reposted: j['reposted'] == true,
        eventTitle: j['event'] is Map ? '${(j['event'] as Map)['title']}' : '',
      );
}

/// Splits notes into two columns, each new card going to the shorter one (a simple masonry, no package needed).
List<List<GridNote>> splitColumns(List<GridNote> notes, [int count = 2]) {
  final cols = List.generate(count, (_) => <GridNote>[]);
  final h = List.filled(count, 0.0);
  for (final n in notes) {
    var i = 0;
    for (var c = 1; c < count; c++) {
      if (h[c] < h[i]) i = c;
    }
    cols[i].add(n);
    h[i] += (n.cover.isNotEmpty ? 1 / (n.ratio <= 0 ? 1 : n.ratio) : 1.0) + 0.32;
  }
  return cols;
}

class NotesGrid extends StatelessWidget {
  final AppState app;
  final List<GridNote> notes;
  /// Other cards placed among the notes: (after how many notes, the card).
  final List<(int, Widget)> inserts;
  const NotesGrid({super.key, required this.app, required this.notes, this.inserts = const []});

  @override
  Widget build(BuildContext context) {
    // Two columns on a phone, up to four on tablets and unfolded screens.
    return LayoutBuilder(builder: (context, box) {
      final count = (box.maxWidth / 200).floor().clamp(2, 4);
      return ValueListenableBuilder(valueListenable: hiddenPosts, builder: (context, hidden, _) {
      final shown = notes.where((n) => !hidden.contains(n.id)).toList();
      final cols = inserts.isEmpty
          ? [for (final col in splitColumns(shown, count)) [for (final n in col) _NoteCard(app: app, note: n) as Widget]]
          : _mixed(shown, count);
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var c = 0; c < count; c++) ...[
            if (c > 0) const SizedBox(width: 8),
            Expanded(child: Column(children: cols[c])),
          ],
        ],
      );
      });
    });
  }

  /// Same shortest-column rule, with the extra cards in their places.
  List<List<Widget>> _mixed(List<GridNote> shown, int count) {
    final cols = List.generate(count, (_) => <Widget>[]);
    final h = List.filled(count, 0.0);
    void put(Widget w, double height) {
      var i = 0;
      for (var c = 1; c < count; c++) {
        if (h[c] < h[i]) i = c;
      }
      cols[i].add(w);
      h[i] += height + 0.32;
    }
    for (var at = 0; at <= shown.length; at++) {
      for (final (place, card) in inserts) {
        if (place == at) put(card, 1.2);
      }
      if (at == shown.length) break;
      final n = shown[at];
      put(_NoteCard(app: app, note: n), n.cover.isNotEmpty ? 1 / (n.ratio <= 0 ? 1 : n.ratio) : 1.0);
    }
    return cols;
  }
}

class _NoteCard extends StatefulWidget {
  final AppState app;
  final GridNote note;
  const _NoteCard({required this.app, required this.note});

  @override
  State<_NoteCard> createState() => _NoteCardState();
}

class _NoteCardState extends State<_NoteCard> {
  int _bursts = 0;

  AppState get app => widget.app;
  GridNote get note => widget.note;

  void _open() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PostDetailScreen(app: app, postId: note.id)));

  /// Two quick taps like the post (never unlike it).
  void _doubleTap() {
    HapticFeedback.lightImpact();
    setState(() => _bursts++);
    if (!(likeUpdates.value[note.id]?.$1 ?? note.likedByMe)) _toggleLike(app, note.id);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final radius = BorderRadius.circular(16);
    final cover = note.cover.isNotEmpty
        ? AspectRatio(
            aspectRatio: note.ratio <= 0 ? 1 : note.ratio,
            child: Stack(fit: StackFit.expand, children: [
              Image.network(photoUrl(app, note.cover), fit: BoxFit.cover, errorBuilder: (_, _, _) => Container(color: pal.border)),
              if (note.imageCount > 1)
                Positioned(
                  top: 8,
                  right: 8,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(99)),
                    child: Text('▦ ${note.imageCount}', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                  ),
                ),
            ]),
          )
        : QuoteCard(text: note.title.isNotEmpty ? note.title : note.text, style: note.cardStyle, id: note.id);
    final picture = Stack(alignment: Alignment.center, children: [
      ClipRRect(borderRadius: radius, child: cover),
      if (_bursts > 0)
        Positioned.fill(
          child: IgnorePointer(
            child: TweenAnimationBuilder<double>(
              key: ValueKey(_bursts),
              tween: Tween(begin: 0, end: 1),
              duration: const Duration(milliseconds: 800),
              builder: (_, t, _) => Center(
                child: Opacity(
                  opacity: t < 0.7 ? 1 : (1 - t) / 0.3,
                  child: Transform.scale(
                    scale: Curves.elasticOut.transform((t / 0.6).clamp(0.0, 1.0)),
                    child: const Icon(Icons.favorite, size: 76, color: Color(0xFFFF2E63), shadows: [Shadow(color: Colors.black38, blurRadius: 14)]),
                  ),
                ),
              ),
            ),
          ),
        ),
    ]);
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: _open,
          onDoubleTap: _doubleTap,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            picture,
            if (note.pinned || note.reposted)
              Padding(padding: const EdgeInsets.fromLTRB(4, 6, 4, 0), child: Text(note.pinned ? '📌 Pinned' : '🔁 Reposted', style: TextStyle(color: pal.muted, fontSize: 11.5, fontWeight: FontWeight.w700))),
            if (note.eventTitle.isNotEmpty)
              Padding(padding: const EdgeInsets.fromLTRB(4, 6, 4, 0), child: Text('🎟️ ${note.eventTitle}', maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 11.5, fontWeight: FontWeight.w700))),
            if (note.cover.isNotEmpty && note.title.isNotEmpty)
              Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 0), child: Text(note.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w600, fontSize: 13.5, height: 1.35))),
          ]),
        ),
        // Outside the double-tap area, so the heart answers at once.
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: _open,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(4, 6, 4, 0),
            child: Row(children: [
              MigAvatar(avatar: note.actorAvatar, name: note.actorName, size: 20),
              const SizedBox(width: 6),
              Expanded(child: Text(note.actorName, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12))),
              _GridHeart(app: app, note: note),
            ]),
          ),
        ),
      ]),
    );
  }
}

/// Posts with a like on its way, so quick taps do not send it twice.
final Set<int> _liking = {};

Future<void> _toggleLike(AppState app, int postId) async {
  if (!_liking.add(postId)) return;
  try {
    final r = await app.api.post('/buzz/$postId/react', {'emoji': '❤️'});
    noteLike(postId, (r['myReaction'] ?? '') != '', (r['likes'] as num).toInt());
  } catch (e) {
    app.showToast(e.toString(), isError: true);
  }
  _liking.remove(postId);
}

/// The heart on a grid card: like or unlike without opening the post.
class _GridHeart extends StatelessWidget {
  final AppState app;
  final GridNote note;
  const _GridHeart({required this.app, required this.note});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return ValueListenableBuilder(
      valueListenable: likeUpdates,
      builder: (_, updates, _) {
        final (liked, likes) = updates[note.id] ?? (note.likedByMe, note.likes);
        return Semantics(
          button: true,
          label: liked ? 'Unlike' : 'Like',
          child: InkResponse(
            onTap: () => _toggleLike(app, note.id),
            radius: 22,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(10, 6, 2, 6),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(liked ? Icons.favorite : Icons.favorite_border, size: 18, color: liked ? const Color(0xFFFF2E63) : pal.muted),
                if (likes > 0) Text(' ${_abbr(likes)}', style: TextStyle(color: pal.muted, fontSize: 12)),
              ]),
            ),
          ),
        );
      },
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
  bool? _following; // null until known, or for your own and official posts

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/buzz/${widget.postId}?view=1');
      final item = MigBuzzItem.fromJson(Map<String, dynamic>.from(r['item'] as Map));
      if (!mounted) return;
      setState(() => _item = item);
      final author = item.actorId;
      if (author == null || author == widget.app.me?.id || item.official) return;
      final p = await widget.app.api.get('/social/profile/$author');
      if (mounted) setState(() => _following = (p['relation'] as Map?)?['following'] == true);
    } catch (e) {
      if (mounted && _item == null) setState(() => _error = e.toString());
    }
  }

  Future<void> _follow() async {
    final id = _item!.actorId;
    try {
      final r = _following == true ? await widget.app.api.delete('/social/follow/$id') : await widget.app.api.post('/social/follow/$id');
      if (mounted) setState(() => _following = (r['relation'] as Map?)?['following'] == true);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  /// Change the post's numbers; the card follows because it is handed a new item.
  void _set(MigBuzzItem Function(MigBuzzItem) f) {
    final it = _item;
    if (it == null || !mounted) return;
    setState(() => _item = it.original != null ? it.copyWith(original: f(it.original!)) : f(it));
  }

  Future<void> _like() async {
    final t = _item!.target;
    try {
      final r = await widget.app.api.post('/buzz/${t.id}/react', {'emoji': t.myReaction.isEmpty ? '❤️' : t.myReaction});
      final rx = <String, int>{};
      ((r['reactions'] as Map?) ?? const {}).forEach((k, v) => rx['$k'] = (v as num).toInt());
      _set((x) => x.copyWith(likes: (r['likes'] as num).toInt(), reactions: rx, myReaction: (r['myReaction'] ?? '').toString(), likedByMe: (r['myReaction'] ?? '') != ''));
      noteLike(t.id, (r['myReaction'] ?? '') != '', (r['likes'] as num).toInt());
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _save() async {
    final t = _item!.target;
    final saved = t.savedByMe;
    try {
      final r = saved ? await widget.app.api.delete('/buzz/${t.id}/save') : await widget.app.api.post('/buzz/${t.id}/save', {});
      _set((x) => x.copyWith(savedByMe: !saved, saves: (r['saves'] as num?)?.toInt() ?? x.saves + (saved ? -1 : 1)));
      widget.app.showToast(saved ? 'Removed from saved' : 'Saved 🔖  (hold to pick a collection)');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  /// Hold on save: put the post in one of your collections, or a new one.
  Future<void> _saveTo() async {
    final api = widget.app.api;
    final t = _item!.target;
    try {
      final list = (((await api.get('/discover/collections'))['collections'] as List?) ?? const []).whereType<Map>().toList();
      if (!mounted) return;
      final pick = await showModalBottomSheet<Object>(
        context: context,
        showDragHandle: true,
        builder: (ctx) => SafeArea(
          child: ListView(shrinkWrap: true, children: [
            const ListTile(title: Text('Save to…', style: TextStyle(fontWeight: FontWeight.w900))),
            for (final c in list) ListTile(leading: const Icon(Icons.bookmark_border), title: Text('${c['name']}'), trailing: Text('${c['count'] ?? ''}'), onTap: () => Navigator.pop(ctx, c['id'])),
            ListTile(leading: const Icon(Icons.add), title: const Text('New collection'), onTap: () => Navigator.pop(ctx, 'new')),
          ]),
        ),
      );
      if (pick == null || !mounted) return;
      var id = pick;
      if (pick == 'new') {
        final ctrl = TextEditingController();
        final name = await showDialog<String>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('New collection'),
            content: TextField(controller: ctrl, maxLength: 40, autofocus: true, decoration: const InputDecoration(hintText: 'Name')),
            actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text.trim()), child: const Text('Create and save'))],
          ),
        );
        if (name == null || name.isEmpty) return;
        id = (await api.post('/discover/collections', {'name': name}))['id'] as Object;
      }
      final r = await api.post('/buzz/${t.id}/save', {'collectionId': id});
      _set((x) => x.copyWith(savedByMe: true, saves: (r['saves'] as num?)?.toInt() ?? x.saves));
      widget.app.showToast('Saved 🔖');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final item = _item;
    final t = item?.target;
    Widget action(IconData icon, String label, int count, Color? color, VoidCallback onTap, {VoidCallback? onLong}) => Semantics(
          button: true,
          label: label,
          child: InkResponse(
            onTap: onTap,
            onLongPress: onLong,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 24, color: color ?? pal.muted),
                if (count > 0) Text(' ${_abbr(count)}', style: TextStyle(color: color ?? pal.muted, fontWeight: FontWeight.w700, fontSize: 12.5)),
              ]),
            ),
          ),
        );
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(
        backgroundColor: pal.card,
        foregroundColor: pal.ink,
        elevation: 0,
        titleSpacing: 0,
        title: item == null
            ? const Text('Post')
            : InkWell(
                onTap: item.actorId == null ? null : () => showUserProfileSheet(context, widget.app, item.actorId!),
                child: Row(children: [
                  MigAvatar(avatar: item.actorAvatar, name: item.actorName, size: 32, activeFrame: item.actorFrame),
                  const SizedBox(width: 8),
                  Flexible(child: Text(item.actorName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800))),
                ]),
              ),
        actions: [
          if (_following != null)
            Padding(
              padding: const EdgeInsets.only(right: 10),
              child: _following!
                  ? OutlinedButton(onPressed: _follow, child: const Text('Following'))
                  : FilledButton(onPressed: _follow, child: const Text('Follow')),
            ),
        ],
      ),
      body: item == null
          ? Center(child: _error != null ? Text(_error!, style: TextStyle(color: pal.muted)) : const CircularProgressIndicator())
          : CommentSheet(
              app: widget.app,
              buzzId: t!.id,
              postAuthorId: t.actorId ?? 0,
              header: BuzzPostCard(app: widget.app, item: item, detail: true, onItem: (x) => setState(() => _item = x), onDeleted: () => Navigator.of(context).maybePop(), onChanged: _load),
              actions: [
                action(t.myReaction.isEmpty ? Icons.favorite_border : Icons.favorite, 'Like', t.likes, t.myReaction.isEmpty ? null : const Color(0xFFFF2E63), _like),
                if (t.audience == 'public') action(t.savedByMe ? Icons.bookmark : Icons.bookmark_border, 'Save', t.saves, t.savedByMe ? const Color(0xFFF59E0B) : null, _save, onLong: _saveTo),
              ],
            ),
    );
  }
}

/// Posts you opened recently.
class HistoryScreen extends StatefulWidget {
  final AppState app;
  const HistoryScreen({super.key, required this.app});
  @override
  State<HistoryScreen> createState() => _HistoryState();
}

class _HistoryState extends State<HistoryScreen> {
  List<GridNote>? _notes;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    var notes = <GridNote>[];
    try {
      final r = await widget.app.api.get('/discover/history?layout=grid');
      notes = ((r['items'] as List?) ?? const []).whereType<Map>().map((e) => GridNote.fromJson(Map<String, dynamic>.from(e))).toList();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _notes = notes);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final notes = _notes;
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(title: const Text('History'), backgroundColor: pal.card, foregroundColor: pal.ink, elevation: 0),
      body: notes == null
          ? const Center(child: CircularProgressIndicator())
          : notes.isEmpty
              ? Center(child: Text('Posts you open show up here.', style: TextStyle(color: pal.muted)))
              : RefreshIndicator(onRefresh: _load, child: ListView(padding: const EdgeInsets.all(12), children: [NotesGrid(app: widget.app, notes: notes)])),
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

  Widget _row(MigPalette pal, {required Widget lead, required String title, String sub = '', Color? color, required VoidCallback onTap}) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
          child: Row(children: [
            lead,
            const SizedBox(width: 10),
            Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: color ?? pal.ink, fontWeight: FontWeight.w800, fontSize: 15))),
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
          if (_tab == 'people') return _row(pal, lead: MigAvatar(avatar: m['avatar'] is Map ? Map<String, dynamic>.from(m['avatar'] as Map) : const {}, name: '${m['username']}', size: 30), title: '@${m['username']}', color: MigColors.usernameColor(username: '${m['username']}'), sub: 'Level ${m['level'] ?? 1}', onTap: () => showUserProfileSheet(context, widget.app, (m['id'] as num).toInt()));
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
        for (final u in people.whereType<Map>()) _row(pal, lead: MigAvatar(avatar: u['avatar'] is Map ? Map<String, dynamic>.from(u['avatar'] as Map) : const {}, name: '${u['username']}', size: 28), title: '@${u['username']}', color: MigColors.usernameColor(username: '${u['username']}'), onTap: () => showUserProfileSheet(context, widget.app, (u['id'] as num).toInt())),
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
