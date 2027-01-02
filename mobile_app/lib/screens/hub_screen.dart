import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/buzz_post_card.dart';
import '../widgets/card_style.dart';
import '../widgets/event_cards.dart';
import '../widgets/like_state.dart';
import '../widgets/stories.dart';
import 'compose_screen.dart';
import 'discover_screen.dart';
import 'events_screen.dart' show quietPosition;
import 'dart:math';

/// Home tab: a slim story row, the feed tabs with search and a menu, the notes grid and a "+" button.
class HubScreen extends StatefulWidget {
  final AppState app;
  final VoidCallback onOpenWorld;
  final VoidCallback onOpenAlerts;

  const HubScreen({
    super.key,
    required this.app,
    required this.onOpenWorld,
    required this.onOpenAlerts,
  });

  @override
  State<HubScreen> createState() => _HubScreenState();
}

class _HubScreenState extends State<HubScreen> {
  static const _tabs = [('foryou', 'For you'), ('following', 'Following'), ('nearby', 'Nearby'), ('friends', 'Friends'), ('photos', 'Photos')];
  String _filter = 'foryou';
  bool _grid = true;
  List<GridNote> _notes = [];
  bool _gridLoading = false;
  // Event cards and the number of posts above each one; picked at random on every refresh.
  List<(int, Map<String, dynamic>, bool)> _events = [];
  int _eventTurn = 0;

  Future<void> _loadEvents() async {
    final turn = ++_eventTurn;
    if (!const ['foryou', 'following', 'nearby'].contains(_filter)) {
      setState(() => _events = []);
      return;
    }
    try {
      final at = await quietPosition();
      final r = await widget.app.api.get('/events/feed${at == null ? '' : '?lat=${at.$1.toStringAsFixed(3)}&lon=${at.$2.toStringAsFixed(3)}'}');
      if (!mounted || turn != _eventTurn) return;
      final random = Random();
      var place = 1 + random.nextInt(3);
      final ads = ((r['sponsored'] as List?) ?? const []).whereType<Map>().toList();
      final finds = ((r['suggested'] as List?) ?? const []).whereType<Map>().toList();
      final out = <(int, Map<String, dynamic>, bool)>[];
      for (var i = 0; i < max(ads.length, finds.length); i++) {
        for (final (list, paid) in [(ads, true), (finds, false)]) {
          if (i >= list.length) continue;
          out.add((place, Map<String, dynamic>.from(list[i]), paid));
          place += 5 + random.nextInt(4);
        }
      }
      setState(() => _events = out);
    } catch (_) {}
  }

  /// The cards placed for a feed of `posts` posts; a short feed still shows the first one.
  List<(int, Widget)> _eventCards(int posts) => [
        for (final (i, (at, e, paid)) in _events.indexed)
          if (posts > 0 && (i == 0 || at <= posts))
            (min(at, posts), EventFeedCard(key: ValueKey('ev_${e['id']}'), app: widget.app, event: e, sponsored: paid, onHidden: () => setState(() => _events.removeWhere((x) => x.$2['id'] == e['id'])))),
      ];

  Future<void> _loadGrid() async {
    setState(() => _gridLoading = true);
    final asked = _filter;
    try {
      final r = await widget.app.api.get('/buzz?filter=$asked&layout=grid&limit=40');
      if (!mounted || asked != _filter) return;
      final notes = ((r['items'] as List?) ?? []).whereType<Map>().map((e) => GridNote.fromJson(Map<String, dynamic>.from(e))).toList();
      forgetLikes(notes.map((n) => n.id));
      setState(() => _notes = notes);
    } catch (_) {}
    if (mounted) setState(() => _gridLoading = false);
  }

  Future<void> _reload() {
    _loadEvents(); // the feed never waits for these
    return _grid ? _loadGrid() : widget.app.refreshBuzz(filter: _filter);
  }

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    setState(() => _grid = prefs.getString('mig33_feed_view') != 'list');
    await _reload();
  }

  Future<void> _push(Widget screen) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));

  Future<void> _compose() async {
    final posted = await Navigator.of(context).push<bool>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => ComposeScreen(app: widget.app)));
    if (posted == true && mounted) await _reload();
  }

  Future<void> _menu(String v) async {
    switch (v) {
      case 'saved':
        await _push(CollectionsScreen(app: widget.app));
      case 'history':
        await _push(HistoryScreen(app: widget.app));
      case 'drafts':
        await _push(DraftsScreen(app: widget.app));
        if (mounted) await _reload();
      case 'view':
        setState(() => _grid = !_grid);
        (await SharedPreferences.getInstance()).setString('mig33_feed_view', _grid ? 'grid' : 'list');
        await _reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    if (app.me == null) return const SizedBox.shrink();
    final pal = MigPalette.of(context);

    return Stack(children: [
      RefreshIndicator(
        onRefresh: _reload,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 90),
          children: [
            StoryRail(app: app),
            Row(children: [
              Expanded(
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(children: [
                    for (final f in _tabs)
                      InkWell(
                        onTap: () {
                          setState(() {
                            _filter = f.$1;
                            _notes = [];
                          });
                          _reload();
                        },
                        child: Container(
                          margin: const EdgeInsets.symmetric(horizontal: 8),
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          decoration: BoxDecoration(border: Border(bottom: BorderSide(color: _filter == f.$1 ? const Color(0xFFFF2E63) : Colors.transparent, width: 3))),
                          child: Text(f.$2, style: TextStyle(color: _filter == f.$1 ? pal.ink : pal.muted, fontWeight: _filter == f.$1 ? FontWeight.w900 : FontWeight.w600, fontSize: 14)),
                        ),
                      ),
                  ]),
                ),
              ),
              IconButton(tooltip: 'Search', icon: const Icon(Icons.search_rounded), onPressed: () => _push(DiscoverScreen(app: app))),
              PopupMenuButton<String>(
                tooltip: 'More',
                icon: const Icon(Icons.menu_rounded),
                onSelected: _menu,
                itemBuilder: (_) => [
                  const PopupMenuItem(value: 'saved', child: Text('🔖  Saved')),
                  const PopupMenuItem(value: 'history', child: Text('🕘  History')),
                  const PopupMenuItem(value: 'drafts', child: Text('📝  Drafts')),
                  PopupMenuItem(value: 'view', child: Text(_grid ? '☰  Show as list' : '▦  Show as grid')),
                ],
              ),
            ]),
            const SizedBox(height: 8),
            if (_grid)
              (_gridLoading && _notes.isEmpty)
                  ? const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator()))
                  : _notes.isEmpty
                      ? Padding(padding: const EdgeInsets.all(26), child: Center(child: Text('Nothing here yet.', style: TextStyle(color: pal.muted))))
                      : NotesGrid(app: app, notes: _notes, inserts: _eventCards(_notes.length))
            else if (app.buzzItems.isEmpty)
              Padding(padding: const EdgeInsets.all(26), child: Center(child: Text('No posts yet — be the first to share something!', textAlign: TextAlign.center, style: TextStyle(color: pal.muted))))
            else
              ValueListenableBuilder(
                valueListenable: hiddenPosts,
                builder: (_, hidden, _) {
                  final posts = app.buzzItems.where((b) => !hidden.contains(b.id)).toList();
                  final cards = _eventCards(posts.length);
                  return Column(children: [
                    for (var i = 0; i <= posts.length; i++) ...[
                      for (final (at, card) in cards)
                        if (at == i) card,
                      if (i < posts.length)
                        BuzzPostCard(key: ValueKey('hub_${posts[i].id}'), app: app, item: posts[i], onDeleted: () => setState(() {}), onChanged: () => app.refreshBuzz(filter: _filter)),
                    ],
                  ]);
                },
              ),
          ],
        ),
      ),
      if (widget.app.isOn('posts')) Positioned(
        left: 0,
        right: 0,
        bottom: 14,
        child: Center(
          child: Semantics(
            button: true,
            label: 'New post',
            child: Material(
              color: const Color(0xFFFF2E63),
              elevation: 5,
              borderRadius: BorderRadius.circular(16),
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: _compose,
                child: const SizedBox(width: 60, height: 44, child: Icon(Icons.add_rounded, color: Colors.white, size: 30)),
              ),
            ),
          ),
        ),
      ),
    ]);
  }
}
