import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/buzz_social.dart';
import '../widgets/buzz_post_card.dart';
import '../widgets/stories.dart';
import 'discover_screen.dart';

/// Home Tab (1st primary pill tab) — Modern social feed + Post composer + Quick shortcuts + Live Buzz stream!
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
  String _filter = 'foryou';
  bool _grid = false;
  List<GridNote> _notes = [];
  bool _gridLoading = false;

  Future<void> _loadGrid() async {
    setState(() => _gridLoading = true);
    try {
      final r = await widget.app.api.get('/buzz?filter=$_filter&layout=grid&limit=40');
      if (!mounted) return;
      setState(() => _notes = ((r['items'] as List?) ?? []).whereType<Map>().map((e) => GridNote.fromJson(Map<String, dynamic>.from(e))).toList());
    } catch (_) {}
    if (mounted) setState(() => _gridLoading = false);
  }

  Future<void> _reload() => _grid ? _loadGrid() : widget.app.refreshBuzz(filter: _filter);

  @override
  void initState() {
    super.initState();
    widget.app.refreshBuzz(filter: _filter);
  }

  @override
  void dispose() {
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final u = app.me;
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    if (u == null) return const SizedBox.shrink();

    final items = const ['all', 'foryou', 'nearby', 'following', 'friends', 'photos'].contains(_filter)
        ? app.buzzItems
        : app.buzzItems.where((b) => b.kind == _filter).toList();

    return RefreshIndicator(
      onRefresh: _reload,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 30),
        children: [
          StoryRail(app: app),
          const SizedBox(height: 8),
          const SizedBox(height: 10),

          // Social Post Composer Card
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
            child: Column(
              children: [
                BuzzComposer(app: app),
              ],
            ),
          ),
          const SizedBox(height: 10),

          // Feed Filter Chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [('foryou', 'For you'), ('following', 'Following'), ('nearby', 'Nearby'), ('friends', 'Friends'), ('photos', 'Photos')].map((f) {
                final active = _filter == f.$1;
                return Padding(
                  padding: const EdgeInsets.only(right: 7),
                  child: GestureDetector(
                    onTap: () {
                      setState(() => _filter = f.$1);
                      _reload();
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
                      decoration: BoxDecoration(
                        gradient: active ? acc.gradient : null,
                        color: active ? null : pal.card,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: active ? Colors.transparent : pal.border),
                      ),
                      child: Text(f.$2, style: TextStyle(color: active ? Colors.white : pal.ink, fontWeight: FontWeight.w800, fontSize: 12.5)),
                    ),
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 6),
          Row(children: [
            TextButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => DiscoverScreen(app: app))), icon: const Icon(Icons.search_rounded, size: 18), label: const Text('Search')),
            TextButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CollectionsScreen(app: app))), icon: const Icon(Icons.bookmark_border_rounded, size: 18), label: const Text('Saved')),
            const Spacer(),
            IconButton(
              tooltip: _grid ? 'List view' : 'Grid view',
              icon: Icon(_grid ? Icons.view_agenda_outlined : Icons.grid_view_rounded),
              onPressed: () {
                setState(() => _grid = !_grid);
                if (_grid) _loadGrid();
              },
            ),
          ]),

          if (_grid)
            (_gridLoading && _notes.isEmpty)
                ? const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator()))
                : _notes.isEmpty
                    ? Padding(padding: const EdgeInsets.all(26), child: Center(child: Text('Nothing here yet.', style: TextStyle(color: pal.muted))))
                    : NotesGrid(app: app, notes: _notes)
          else if (items.isEmpty)
            Container(
              padding: const EdgeInsets.all(26),
              decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
              child: Center(child: Text('No posts yet — be the first to share something!', textAlign: TextAlign.center, style: TextStyle(color: pal.muted))),
            )
          else
            ...items.map((b) => BuzzPostCard(key: ValueKey('hub_${b.id}'), app: app, item: b, onDeleted: () => setState(() {}), onChanged: () => app.refreshBuzz(filter: _filter))),
        ],
      ),
    );
  }
}
