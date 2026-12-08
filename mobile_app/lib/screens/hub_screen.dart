import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';
import 'community_screens.dart';
import 'games_screen.dart';
import 'store_screen.dart';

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
  final TextEditingController _postCtrl = TextEditingController();
  String _filter = 'all';
  bool _posting = false;

  @override
  void initState() {
    super.initState();
    widget.app.refreshBuzz();
  }

  @override
  void dispose() {
    _postCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitPost() async {
    final text = _postCtrl.text.trim();
    if (text.length < 2) {
      widget.app.showToast('Write a message to post!', isError: true);
      return;
    }
    setState(() => _posting = true);
    try {
      await widget.app.postBuzzShoutout(text);
      _postCtrl.clear();
      widget.app.showToast('Posted to mig33 Home!');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _posting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final u = app.me;
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    if (u == null) return const SizedBox.shrink();

    final items = _filter == 'all'
        ? app.buzzItems
        : app.buzzItems.where((b) => b.kind == _filter).toList();

    return RefreshIndicator(
      onRefresh: () => app.refreshBuzz(filter: _filter),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 30),
        children: [
          // Social Post Composer Card
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
            child: Column(
              children: [
                Row(
                  children: [
                    MigAvatar(avatar: u.avatar, name: u.username, size: 36, activeFrame: u.activeFrame),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(999)),
                        child: TextField(
                          controller: _postCtrl,
                          onSubmitted: (_) => _submitPost(),
                          style: TextStyle(color: pal.ink, fontSize: 13.5),
                          decoration: InputDecoration(
                            hintText: "What's on your mind, @${u.username}?",
                            hintStyle: TextStyle(color: pal.muted, fontSize: 13),
                            border: InputBorder.none,
                            enabledBorder: InputBorder.none,
                            focusedBorder: InputBorder.none,
                            filled: false,
                            isDense: true,
                            contentPadding: const EdgeInsets.symmetric(vertical: 9),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: _posting ? null : _submitPost,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: acc.primary,
                        foregroundColor: Colors.white,
                        shape: const StadiumBorder(),
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                        minimumSize: Size.zero,
                      ),
                      child: const Text('Post', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _shortcutChip(pal, '🎁 Daily Rewards', () {
                        app.storeInitialTab = 3;
                        Navigator.of(context).push(MaterialPageRoute(
                          builder: (_) => Scaffold(appBar: AppBar(title: const Text('Store & Rewards'), backgroundColor: acc.primary), body: StoreScreen(app: app)),
                        ));
                      }),
                      const SizedBox(width: 6),
                      _shortcutChip(pal, '🏅 Contests', () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ContestsScreen(app: app)))),
                      const SizedBox(width: 6),
                      _shortcutChip(pal, '🏆 Leaders', () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => LeaderboardsV2Screen(app: app)))),
                      const SizedBox(width: 6),
                      _shortcutChip(pal, '🎮 Fun Zone', () => Navigator.of(context).push(MaterialPageRoute(
                        builder: (_) => Scaffold(appBar: AppBar(title: const Text('Fun Zone'), backgroundColor: acc.primary), body: GamesScreen(app: app)),
                      ))),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),

          // Feed Filter Chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [('all', '⚡ All Feed'), ('post', '📣 Posts'), ('gift', '🎁 Gifts'), ('game', '🏆 Wins'), ('level', '⭐ Levels')].map((f) {
                final active = _filter == f.$1;
                return Padding(
                  padding: const EdgeInsets.only(right: 7),
                  child: GestureDetector(
                    onTap: () {
                      setState(() => _filter = f.$1);
                      app.refreshBuzz(filter: f.$1);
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
          const SizedBox(height: 10),

          if (items.isEmpty)
            Container(
              padding: const EdgeInsets.all(26),
              decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
              child: Center(child: Text('No posts yet — share a shoutout, send a gift, or win a game!', textAlign: TextAlign.center, style: TextStyle(color: pal.muted))),
            )
          else
            ...items.map((b) => Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          GestureDetector(
                            onTap: b.actorId != null ? () => showUserProfileSheet(context, app, b.actorId!) : null,
                            child: MigAvatar(avatar: b.actorAvatar, name: b.actorName, size: 36, activeFrame: b.actorFrame),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    RoleBadgeWidget(role: b.actorRole),
                                    const SizedBox(width: 4),
                                    Flexible(
                                      child: Text(
                                        '@${b.actorName}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: MigColors.usernameColor(role: b.actorRole)),
                                      ),
                                    ),
                                  ],
                                ),
                                Text(
                                  '${b.createdAt}${b.roomName.isNotEmpty ? ' · in #${b.roomName}' : ''}',
                                  style: TextStyle(fontSize: 11, color: pal.muted),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 9),
                      RichText(
                        text: TextSpan(
                          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: pal.ink, height: 1.4),
                          children: [
                            WidgetSpan(
                              alignment: PlaceholderAlignment.middle,
                              child: Padding(
                                padding: const EdgeInsets.only(right: 6),
                                child: GiftIconWidget(icon: b.icon, size: 20, baseUrl: app.api.baseUrl),
                              ),
                            ),
                            TextSpan(text: b.headline),
                          ],
                        ),
                      ),
                      if (b.detail.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(b.detail, style: TextStyle(fontSize: 12.5, color: pal.muted)),
                      ],
                      const SizedBox(height: 10),
                      Divider(height: 1, color: pal.border),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          GestureDetector(
                            onTap: () => app.toggleBuzzLike(b.id),
                            child: Row(
                              children: [
                                Text(b.likedByMe ? '❤️' : '🤍', style: const TextStyle(fontSize: 15)),
                                const SizedBox(width: 4),
                                Text('${b.likes}', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5, color: b.likedByMe ? const Color(0xFFEF4444) : pal.muted)),
                              ],
                            ),
                          ),
                          const Spacer(),
                          if (b.amount > 0)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(color: const Color(0x24F59E0B), borderRadius: BorderRadius.circular(999)),
                              child: Text('💳 ${b.amount}', style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFFB45309))),
                            ),
                        ],
                      ),
                    ],
                  ),
                )),
        ],
      ),
    );
  }

  Widget _shortcutChip(MigPalette pal, String label, VoidCallback onTap) => GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
          decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(999)),
          child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: pal.ink)),
        ),
      );
}
