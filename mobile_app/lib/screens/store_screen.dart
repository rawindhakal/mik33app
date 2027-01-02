import 'package:flutter/material.dart';
import '../widgets/stickers.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/avatar_maker.dart';
import '../widgets/entry_fx.dart';
import '../widgets/mig_widgets.dart';

class StoreScreen extends StatefulWidget {
  final AppState app;
  /// With [maker] the screen shows only the Avatar Maker (no shop tabs).
  final bool maker;
  final int initialTab;
  const StoreScreen({super.key, required this.app, this.maker = false, this.initialTab = 0});

  @override
  State<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends State<StoreScreen> with SingleTickerProviderStateMixin {
  late TabController _tabs;
  bool _loading = true;
  List<Map<String, dynamic>> _frames = [];
  List<Map<String, dynamic>> _avatarItems = [];
  List<Map<String, dynamic>> _emotePacks = [];
  List<Map<String, dynamic>> _stickerPacks = [];
  Set<String> _ownedFrames = {};
  Set<String> _ownedItems = {};
  Set<String> _ownedEmotes = {};
  String _activeFrame = '';

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 3, vsync: this, initialIndex: widget.initialTab);
    _loadAll();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() => _loading = true);
    try {
      final cat = await widget.app.api.get('/store/catalog');
      _frames = ((cat['frames'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _avatarItems = ((cat['avatarItems'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _stickerPacks = ((cat['stickerPacks'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _emotePacks = ((cat['emotePacks'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      final owned = cat['owned'] is Map ? Map<String, dynamic>.from(cat['owned'] as Map) : const <String, dynamic>{};
      _ownedFrames = ((owned['frames'] as List?) ?? []).map((e) => e.toString()).toSet();
      _ownedItems = ((owned['avatarItems'] as List?) ?? []).map((e) => e.toString()).toSet();
      _ownedEmotes = ((owned['emotePacks'] as List?) ?? []).map((e) => e.toString()).toSet();
      _activeFrame = (cat['activeFrame'] ?? '').toString();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _buy(String itemType, String itemCode) async {
    try {
      await widget.app.api.post('/store/buy', {'itemType': itemType, 'itemCode': itemCode});
      widget.app.showToast('Purchased!');
      await widget.app.refreshMe();
      await _loadAll();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _equipFrame(String code) async {
    try {
      await widget.app.api.post('/store/equip-frame', {'frame': code});
      widget.app.showToast(code.isEmpty ? 'Frame removed' : 'Frame equipped');
      await widget.app.refreshMe();
      await _loadAll();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final bal = widget.app.me?.mikCredit ?? 0;
    return Container(
      color: pal.bg,
      child: Column(
        children: [
          Container(
            color: pal.card,
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
                  child: Row(
                    children: [
                      Text(widget.maker ? 'Avatar Maker' : '🛒 Store', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: pal.ink)),
                      const Spacer(),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: pal.raised,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: pal.border),
                        ),
                        child: Text('$bal mivooCredit', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink, fontSize: 12.5)),
                      ),
                    ],
                  ),
                ),
                if (!widget.maker)
                  TabBar(
                    controller: _tabs,
                    isScrollable: true,
                    tabAlignment: TabAlignment.center,
                    labelColor: pal.isDark ? const Color(0xFF38BDF8) : MigColors.brandDark,
                    unselectedLabelColor: pal.muted,
                    indicatorColor: MigColors.orange,
                    tabs: const [
                      Tab(text: '🖼️  Frames'),
                      Tab(text: '😎  Emotes & Wardrobe'),
                      Tab(text: '✨  Entry'),
                    ],
                  ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : widget.maker
                    ? AvatarMaker(app: widget.app, ownedItems: _ownedItems)
                    : TabBarView(
                        controller: _tabs,
                        children: [
                          _buildFrames(),
                          _buildPacksAndProps(),
                          EntryFxStore(app: widget.app),
                        ],
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildFrames() {
    return GridView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _frames.length,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        childAspectRatio: 0.92,
        crossAxisSpacing: 10,
        mainAxisSpacing: 10,
      ),
      itemBuilder: (_, i) {
        final f = _frames[i];
        final code = (f['code'] ?? '').toString();
        final owned = _ownedFrames.contains(code);
        final equipped = _activeFrame == code;
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                MigAvatar(
                  avatar: widget.app.me?.avatar ?? const {},
                  name: widget.app.me?.username ?? 'M3',
                  size: 54,
                  activeFrame: code,
                ),
                const SizedBox(height: 8),
                Text(
                  '${f['icon'] ?? ''} ${f['name']}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                ),
                const SizedBox(height: 4),
                if (equipped)
                  OutlinedButton(
                    onPressed: () => _equipFrame(''),
                    child: const Text('Unequip'),
                  )
                else if (owned)
                  MigGlossyButton(
                    label: 'Equip',
                    cyan: true,
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                    onPressed: () => _equipFrame(code),
                  )
                else
                  MigGlossyButton(
                    label: 'Buy · ${f['price']}',
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                    onPressed: () => _buy('frame', code),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildPacksAndProps() {
    final pal = MigPalette.of(context);
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        Text('Emoticon Packs', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
        const SizedBox(height: 8),
        ..._emotePacks.map((p) {
          final code = (p['code'] ?? '').toString();
          final owned = p['free'] == true || _ownedEmotes.contains(code);
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              leading: Text((p['icon'] ?? '😀').toString(), style: const TextStyle(fontSize: 26)),
              title: Text((p['name'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text('${p['count'] ?? 0} emoticons'),
              trailing: owned
                  ? const Chip(label: Text('Owned', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)))
                  : MigGlossyButton(
                      label: '${p['price']} cr',
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      onPressed: () => _buy('emote_pack', code),
                    ),
            ),
          );
        }),
        const SizedBox(height: 12),
        Text('Animated Sticker Packs', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
        const SizedBox(height: 8),
        ..._stickerPacks.map((p) {
          final code = (p['code'] ?? '').toString();
          final items = ((p['items'] as List?) ?? const []).cast<Map>();
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(child: Text('${p['name']} · ${items.length}', style: const TextStyle(fontWeight: FontWeight.w800))),
                      _ownedEmotes.contains(code)
                          ? const Chip(label: Text('Owned', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)))
                          : MigGlossyButton(
                              label: '${stickerPrice(p['price'])} cr',
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                              onPressed: () => _buy('emote_pack', code),
                            ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceAround,
                    children: [for (final item in items.take(4)) StickerImage(item['id'] as String, size: 64)],
                  ),
                ],
              ),
            ),
          );
        }),
        const SizedBox(height: 12),
        Text('Avatar Props & Wardrobe', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
        const SizedBox(height: 8),
        ..._avatarItems.map((it) {
          final code = (it['code'] ?? '').toString();
          final owned = _ownedItems.contains(code);
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              leading: Text((it['icon'] ?? '✨').toString(), style: const TextStyle(fontSize: 26)),
              title: Text((it['name'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text((it['category'] ?? '').toString()),
              trailing: owned
                  ? const Chip(label: Text('Owned', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)))
                  : MigGlossyButton(
                      label: '${it['price']} cr',
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      onPressed: () => _buy('avatar_item', code),
                    ),
            ),
          );
        }),
      ],
    );
  }

}
