import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';

/// Chatrooms Discovery Tab — exact layout & 6 subtabs from Screenshots 4–10 in mig33 theme:
/// ✨ For you | 🎮 Games | 🛡️ Official | 🌐 Countries | 🔥 Popular | 👤 Mine (Starred)
class RoomsScreen extends StatefulWidget {
  final AppState app;
  const RoomsScreen({super.key, required this.app});

  @override
  State<RoomsScreen> createState() => _RoomsScreenState();
}

class _RoomsScreenState extends State<RoomsScreen> {
  String _subTab = 'foryou'; // foryou | games | official | countries | popular | mine
  String _gameFilter = 'all';
  String _query = '';
  bool _loading = true;
  int _totalOnline = 0;
  int _activeRoomsCount = 0;
  String _myCountry = 'Nepal';
  List<Map<String, dynamic>> _friendsHere = [];
  List<Map<String, dynamic>> _liveGames = [];
  List<Map<String, dynamic>> _rooms = [];
  Map<String, dynamic>? _city;
  List<Map<String, dynamic>> _picks = [];

  @override
  void initState() {
    super.initState();
    widget.app.addListener(_onAppChange);
    _load();
    _loadExtras();
  }

  Future<void> _loadExtras() async {
    try {
      final c = await widget.app.api.get('/extras/city-room');
      final r = await widget.app.api.get('/extras/recommended-rooms');
      if (!mounted) return;
      setState(() {
        _city = c['room'] != null ? Map<String, dynamic>.from(c) : null;
        _picks = ((r['rooms'] as List?) ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      });
    } catch (_) {}
  }

  @override
  void dispose() {
    widget.app.removeListener(_onAppChange);
    super.dispose();
  }

  void _onAppChange() {
    if (mounted) setState(() {});
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/community/rooms/discover');
      if (!mounted) return;
      setState(() {
        _totalOnline = (res['totalOnline'] as num?)?.toInt() ?? 0;
        _activeRoomsCount = (res['activeRoomsCount'] as num?)?.toInt() ?? 0;
        _myCountry = (res['myCountry'] ?? 'Nepal').toString();
        _friendsHere = ((res['friendsHere'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        _liveGames = ((res['liveGames'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        _rooms = ((res['rooms'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _toggleStar(int roomId) async {
    try {
      final res = await widget.app.api.post('/community/rooms/$roomId/star');
      final starred = res['starred'] == true;
      setState(() {
        for (final r in _rooms) {
          if ((r['id'] as num?)?.toInt() == roomId) r['isStarred'] = starred;
          starred ? widget.app.favRoomIds.add(roomId) : widget.app.favRoomIds.remove(roomId);
        }
      });
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  void _openRoomMap(Map<String, dynamic> r) {
    widget.app.openRoom(MigRoom.fromJson(r));
  }

  void _showCreateRoomDialog() {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final iconCtrl = TextEditingController(text: '💬');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create a Chatroom'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Room name')),
            const SizedBox(height: 8),
            TextField(controller: descCtrl, decoration: const InputDecoration(labelText: 'Description')),
            const SizedBox(height: 8),
            TextField(controller: iconCtrl, decoration: const InputDecoration(labelText: 'Icon emoji')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              try {
                final res = await widget.app.api.post('/rooms', {
                  'name': nameCtrl.text.trim(),
                  'description': descCtrl.text.trim(),
                  'icon': iconCtrl.text.trim().isEmpty ? '💬' : iconCtrl.text.trim(),
                });
                if (ctx.mounted) Navigator.pop(ctx);
                if (res['room'] is Map) {
                  widget.app.openRoom(MigRoom.fromJson(Map<String, dynamic>.from(res['room'])));
                }
                _load();
              } catch (e) {
                widget.app.showToast(e.toString(), isError: true);
              }
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }

  Widget _roomTile(Map<String, dynamic> r, MigAccent acc, MigPalette pal) {
    final gCode = (r['gameTag'] is Map) ? (r['gameTag']['code']?.toString() ?? '') : '';
    final flag = (r['countryFlag'] ?? '').toString();
    final icon = (r['icon'] ?? '').toString();

    Color? gradA;
    Color? gradB;
    String glyph = flag.isNotEmpty ? flag : (icon.isNotEmpty && icon != '💬' ? icon : '');
    if (gCode == 'royale') {
      gradA = const Color(0xFFEF4444);
      gradB = const Color(0xFFB91C1C);
      glyph = '⚔️';
    } else if (gCode == 'lowcard') {
      gradA = const Color(0xFF8B5CF6);
      gradB = const Color(0xFF6D28D9);
      glyph = '🃏';
    } else if (gCode == 'teenpatti') {
      gradA = const Color(0xFFF59E0B);
      gradB = const Color(0xFFD97706);
      glyph = '👑';
    } else if (gCode == 'dice') {
      gradA = const Color(0xFF10B981);
      gradB = const Color(0xFF047857);
      glyph = '🎲';
    } else if (gCode == 'baccarat') {
      gradA = const Color(0xFF0EA5E9);
      gradB = const Color(0xFF1D4ED8);
      glyph = '🎴';
    } else if (gCode == 'cricket') {
      gradA = const Color(0xFF059669);
      gradB = const Color(0xFF065F46);
      glyph = '🏏';
    }

    if (gradA != null) {
      return Container(
        width: 44,
        height: 44,
        alignment: Alignment.center,
        decoration: BoxDecoration(gradient: LinearGradient(colors: [gradA, gradB!]), borderRadius: BorderRadius.circular(13)),
        child: Text(glyph, style: const TextStyle(fontSize: 22)),
      );
    }
    if (glyph.isNotEmpty) {
      return Container(
        width: 44,
        height: 44,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(13), border: Border.all(color: pal.border)),
        child: Text(glyph, style: const TextStyle(fontSize: 22)),
      );
    }
    final letter = (r['name'] ?? 'R').toString().trim().substring(0, 1).toUpperCase();
    return Container(
      width: 44,
      height: 44,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(13)),
      child: Text(letter, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: acc.dark)),
    );
  }

  Widget _roomRow(Map<String, dynamic> r, MigPalette pal, MigAccent acc, {bool showGame = false}) {
    final id = (r['id'] as num).toInt();
    final isOpen = widget.app.openChats.containsKey(id);
    final isOfficial = r['isOfficial'] == true;
    final isStarred = _isFav(r);
    final live = widget.app.roomLiveCounts[id] ?? ((r['live'] as num?)?.toInt() ?? 0);
    final cap = (r['capacity'] as num?)?.toInt() ?? 50;
    final hasGame = r['activeGame'] is Map;
    final gameLabel = (r['gameTag'] is Map) ? (r['gameTag']['label']?.toString() ?? '') : '';
    final gameIcon = (r['gameTag'] is Map) ? (r['gameTag']['icon']?.toString() ?? '🎮') : '';

    return InkWell(
      onTap: () => _openRoomMap(r),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 11),
        child: Row(
          children: [
            _roomTile(r, acc, pal),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          (r['name'] ?? '').toString(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: pal.ink),
                        ),
                      ),
                      if (isOfficial) ...[
                        const SizedBox(width: 5),
                        Container(
                          width: 16,
                          height: 16,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(color: acc.primary, shape: BoxShape.circle),
                          child: const Icon(Icons.check_rounded, size: 11, color: Colors.white),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    (r['description'] ?? 'Welcome!').toString(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5, color: pal.muted),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 5,
                    runSpacing: 4,
                    children: [
                      if (isOpen) _chip('Open', acc.soft, acc.dark),
                      if (showGame && hasGame) _chip('● Joining', const Color(0x2422C55E), const Color(0xFF15803D)),
                      _chip('● $live/$cap', const Color(0x2122C55E), const Color(0xFF16A34A)),
                      if (showGame && gameLabel.isNotEmpty) _chip('$gameIcon $gameLabel', const Color(0x218B5CF6), const Color(0xFF7C3AED)),
                      if ((r['countryCode'] ?? '').toString().isNotEmpty) _chip('Lv 1+', const Color(0x26F59E0B), const Color(0xFFB45309)),
                    ],
                  ),
                ],
              ),
            ),
            IconButton(
              onPressed: () => _toggleStar(id),
              icon: Icon(
                isStarred ? Icons.star_rounded : Icons.star_border_rounded,
                color: isStarred ? const Color(0xFFF59E0B) : pal.muted,
                size: 22,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _chip(String text, Color bg, Color fg) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
        child: Text(text, style: TextStyle(color: fg, fontSize: 11, fontWeight: FontWeight.w800)),
      );

  Widget _cardList(List<Map<String, dynamic>> list, MigPalette pal, MigAccent acc, {bool showGame = false, String empty = 'No rooms found.'}) {
    return Container(
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
      child: list.isEmpty
          ? Padding(padding: const EdgeInsets.all(22), child: Center(child: Text(empty, style: TextStyle(color: pal.muted))))
          : Column(
              children: [
                for (int i = 0; i < list.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: pal.border),
                  _roomRow(list[i], pal, acc, showGame: showGame),
                ],
              ],
            ),
    );
  }

  bool _isFav(Map r) => widget.app.favRoomIds.contains((r['id'] as num?)?.toInt()) || r['isStarred'] == true && widget.app.favRoomIds.isEmpty;

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final term = _query.trim().toLowerCase();

    const subtabs = [
      ('foryou', 'For you', Icons.auto_awesome_rounded),
      ('games', 'Games', Icons.sports_esports_outlined),
      ('official', 'Official', Icons.verified_user_outlined),
      ('countries', 'Countries', Icons.public_rounded),
      ('popular', 'Popular', Icons.local_fire_department_outlined),
      ('fav', 'Favourites', Icons.star_rounded),
      ('mine', 'Mine', Icons.person_outline_rounded),
    ];

    return Stack(
      children: [
        RefreshIndicator(
          onRefresh: _load,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 88),
            children: [
              if (_city != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => widget.app.openRoomById((_city!['room']['id'] as num).toInt()),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(14),
                        gradient: const LinearGradient(colors: [Color(0xFF0EA5E9), Color(0xFF6366F1)]),
                      ),
                      child: Row(children: [
                        Text('📍 ${_city!['city']} city chat', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                        const Spacer(),
                        Text('${_city!['online'] ?? 0} online', style: const TextStyle(color: Colors.white70, fontSize: 12)),
                      ]),
                    ),
                  ),
                ),
              if (_picks.isNotEmpty) ...[
                Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('✨ Picked for you', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800))),
                SizedBox(
                  height: 86,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      for (final r in _picks)
                        Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(14),
                            onTap: () => widget.app.openRoomById((r['id'] as num).toInt()),
                            child: Container(
                              width: 140,
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: pal.border)),
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text('${r['icon'] ?? '💬'}', style: const TextStyle(fontSize: 20)),
                                Text('${r['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13)),
                                Text('${r['online']} online${(r['why'] ?? '').toString().isEmpty ? '' : ' · ${r['why']}'}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 11)),
                              ]),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
              ],
              // Search pill
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
                child: TextField(
                  onChanged: (v) => setState(() => _query = v),
                  style: TextStyle(color: pal.ink, fontSize: 14),
                  decoration: InputDecoration(
                    icon: Icon(Icons.search_rounded, color: pal.muted, size: 20),
                    hintText: 'Search chatrooms…',
                    hintStyle: TextStyle(color: pal.muted, fontSize: 14),
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    filled: false,
                  ),
                ),
              ),
              const SizedBox(height: 10),

              // 6-Subtab Floating Pill Bar
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
                child: Row(
                  children: subtabs.map((st) {
                    final active = _subTab == st.$1;
                    return Expanded(
                      flex: active ? 2 : 1,
                      child: GestureDetector(
                        onTap: () => setState(() => _subTab = st.$1),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 160),
                          height: 36,
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          decoration: BoxDecoration(gradient: active ? acc.gradient : null, borderRadius: BorderRadius.circular(999)),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(st.$3, size: 17, color: active ? Colors.white : pal.muted),
                              if (active) ...[
                                const SizedBox(width: 5),
                                Flexible(
                                  child: Text(st.$2, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12)),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
              const SizedBox(height: 10),

              if (_loading)
                const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
              else if (term.isNotEmpty) ...[
                _cardList(
                  _rooms.where((r) => (r['name'] ?? '').toString().toLowerCase().contains(term) || (r['description'] ?? '').toString().toLowerCase().contains(term)).toList(),
                  pal,
                  acc,
                  showGame: true,
                ),
              ] else if (_subTab == 'foryou') ...[
                // Online ticker
                Padding(
                  padding: const EdgeInsets.only(left: 4, bottom: 10),
                  child: Row(
                    children: [
                      Container(width: 8, height: 8, decoration: const BoxDecoration(color: Color(0xFF22C55E), shape: BoxShape.circle)),
                      const SizedBox(width: 6),
                      Flexible(child: Text('$_totalOnline online · $_activeRoomsCount rooms active', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: pal.muted))),
                    ],
                  ),
                ),

                // Jump back in
                Text('Jump back in', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 8),
                SizedBox(
                  height: 62,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      ...(widget.app.recentRoomIds.isNotEmpty
                              ? widget.app.recentRoomIds.map((id) => _rooms.where((r) => (r['id'] as num?)?.toInt() == id).firstOrNull).whereType<Map<String, dynamic>>()
                              : _rooms.take(4))
                          .map((r) => GestureDetector(
                                onTap: () => _openRoomMap(r),
                                child: Container(
                                  margin: const EdgeInsets.only(right: 10),
                                  padding: const EdgeInsets.fromLTRB(8, 8, 14, 8),
                                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                                  child: Row(
                                    children: [
                                      _roomTile(r, acc, pal),
                                      const SizedBox(width: 10),
                                      Column(
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text((r['name'] ?? '').toString(), style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: pal.ink)),
                                          Text('● ${r['live'] ?? 0} online', style: const TextStyle(fontSize: 11.5, color: Color(0xFF16A34A), fontWeight: FontWeight.w700)),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              )),
                    ],
                  ),
                ),

                if (_friendsHere.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  Text('Friends here', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                  const SizedBox(height: 8),
                  Container(
                    decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                    child: Column(
                      children: _friendsHere.take(4).map((fh) {
                        final fr = Map<String, dynamic>.from((fh['friend'] as Map?) ?? {});
                        final rid = (fh['roomId'] as num).toInt();
                        final open = widget.app.openChats.containsKey(rid);
                        return ListTile(
                          onTap: () => widget.app.openRoomById(rid),
                          leading: MigAvatar(avatar: fr['avatar'] is Map ? Map<String, dynamic>.from(fr['avatar']) : const {}, name: (fr['username'] ?? '?').toString(), size: 40),
                          title: Text((fh['roomName'] ?? '').toString(), style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink, fontSize: 14)),
                          subtitle: Text('${fr['username'] ?? ''} is here', style: TextStyle(fontSize: 12, color: pal.muted)),
                          trailing: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                            decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(999)),
                            child: Text(open ? 'Open' : 'Join', style: TextStyle(color: acc.dark, fontWeight: FontWeight.w800, fontSize: 12.5)),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ],

                // Live games
                const SizedBox(height: 14),
                Row(
                  children: [
                    Text('Live games', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                    const Spacer(),
                    GestureDetector(
                      onTap: () => setState(() => _subTab = 'games'),
                      child: Text('See all ›', style: TextStyle(color: acc.primary, fontWeight: FontWeight.w800, fontSize: 13)),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                SizedBox(
                  height: 162,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: _liveGames.take(6).map((r) {
                      final isOpen = widget.app.openChats.containsKey((r['id'] as num).toInt());
                      return Container(
                        width: 170,
                        margin: const EdgeInsets.only(right: 10),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                _roomTile(r, acc, pal),
                                _chip(r['activeGame'] != null ? '● Joining' : '● Open', const Color(0x2422C55E), const Color(0xFF15803D)),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text((r['name'] ?? '').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14, color: pal.ink)),
                            Text('${r['gameTag'] is Map ? r['gameTag']['label'] : 'Arena'} · ${r['live'] ?? 0} online', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, color: pal.muted)),
                            const Spacer(),
                            SizedBox(
                              width: double.infinity,
                              child: ElevatedButton(
                                onPressed: () => _openRoomMap(r),
                                style: ElevatedButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 7), minimumSize: Size.zero, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))),
                                child: Text(isOpen ? 'Open' : 'Join', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                              ),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
                ),

                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(child: Text('Popular now', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink))),
                    const SizedBox(width: 8),
                    GestureDetector(
                      onTap: () => setState(() => _subTab = 'popular'),
                      child: Text('See all ›', style: TextStyle(color: acc.primary, fontWeight: FontWeight.w800, fontSize: 13)),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                _cardList(
                  ([..._rooms]..sort((a, b) => ((b['live'] as num?) ?? 0).compareTo((a['live'] as num?) ?? 0))).take(5).toList(),
                  pal,
                  acc,
                ),

                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(child: Text('Official rooms', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink))),
                    const SizedBox(width: 8),
                    GestureDetector(
                      onTap: () => setState(() => _subTab = 'official'),
                      child: Text('See all ›', style: TextStyle(color: acc.primary, fontWeight: FontWeight.w800, fontSize: 13)),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                _cardList(_rooms.where((r) => r['isOfficial'] == true).take(5).toList(), pal, acc),
              ] else if (_subTab == 'games') ...[
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [('all', 'All'), ('royale', 'Royale'), ('lowcard', 'LowCard'), ('teenpatti', 'Teen Patti'), ('dice', 'Dice'), ('baccarat', 'Baccarat')].map((f) {
                      final active = _gameFilter == f.$1;
                      return Padding(
                        padding: const EdgeInsets.only(right: 8, bottom: 10),
                        child: GestureDetector(
                          onTap: () => setState(() => _gameFilter = f.$1),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                            decoration: BoxDecoration(gradient: active ? acc.gradient : null, color: active ? null : pal.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: active ? Colors.transparent : pal.border)),
                            child: Text(f.$2, style: TextStyle(color: active ? Colors.white : pal.ink, fontWeight: FontWeight.w800, fontSize: 12.5)),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                ),
                _cardList(
                  _gameFilter == 'all' ? _liveGames : _liveGames.where((r) => r['gameTag'] is Map && r['gameTag']['code'] == _gameFilter).toList(),
                  pal,
                  acc,
                  showGame: true,
                ),
              ] else if (_subTab == 'official') ...[
                _cardList(_rooms.where((r) => r['isOfficial'] == true).toList(), pal, acc),
              ] else if (_subTab == 'countries') ...[
                Text('Your country', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 8),
                _cardList(_rooms.where((r) => (r['name'] ?? '').toString().toLowerCase().contains(_myCountry.toLowerCase())).toList(), pal, acc),
                const SizedBox(height: 14),
                Text('Around the world', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 8),
                _cardList(_rooms.where((r) => (r['countryCode'] ?? '').toString().isNotEmpty && !(r['name'] ?? '').toString().toLowerCase().contains(_myCountry.toLowerCase())).toList(), pal, acc),
              ] else if (_subTab == 'popular') ...[
                Text('Busiest right now', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 8),
                _cardList([..._rooms]..sort((a, b) => ((b['live'] as num?) ?? 0).compareTo((a['live'] as num?) ?? 0)), pal, acc),
              ] else if (_subTab == 'fav') ...[
                Text('★ Favourites', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 8),
                _cardList(_rooms.where((r) => _isFav(r)).toList(), pal, acc, showGame: true, empty: 'No favourites yet. Tap ☆ on a room, or use ⋮ → Add to favourites inside a room.'),
              ] else ...[
                Text('Starred', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 8),
                _cardList(_rooms.where((r) => _isFav(r)).toList(), pal, acc, showGame: true, empty: 'Tap ☆ on any chatroom to pin it here.'),
              ],
            ],
          ),
        ),

        // Floating + Create pill FAB
        Positioned(
          right: 16,
          bottom: 16,
          child: FloatingActionButton.extended(
            onPressed: _showCreateRoomDialog,
            backgroundColor: acc.primary,
            foregroundColor: Colors.white,
            icon: const Icon(Icons.add_rounded),
            label: const Text('Create', style: TextStyle(fontWeight: FontWeight.w900)),
          ),
        ),
      ],
    );
  }
}
