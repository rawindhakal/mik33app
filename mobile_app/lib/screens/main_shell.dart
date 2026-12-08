import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'buzz_screen.dart';
import 'chat_screen.dart';
import 'friends_screen.dart';
import 'games_screen.dart';
import 'hub_screen.dart';
import 'profile_screen.dart';
import 'rooms_screen.dart';
import 'store_screen.dart';
import 'world_screen.dart';

/// Interactive Swipeable Shell:
/// - Swipe left/right across main tabs via PageView synced with the bottom bar
/// - Top cyan/slate multi-tab bar for open live Chatrooms & Private DMs
/// - Full Light / Night / Auto adaptive styling
class MainShell extends StatefulWidget {
  final AppState app;
  const MainShell({super.key, required this.app});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  late PageController _pageCtrl;
  StreamSubscription? _toastSub;

  @override
  void initState() {
    super.initState();
    _pageCtrl = PageController(initialPage: widget.app.bottomTab);
    _toastSub = widget.app.toasts.listen((t) {
      if (!mounted || !t.isError) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(t.text, style: const TextStyle(fontWeight: FontWeight.w700)),
            backgroundColor: const Color(0xFFB91C1C),
            duration: const Duration(seconds: 3),
          ),
        );
    });
  }

  @override
  void dispose() {
    _toastSub?.cancel();
    _pageCtrl.dispose();
    super.dispose();
  }

  void _openWorld() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => WorldScreen(app: widget.app)));
  }

  void _openAlerts() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => AlertsScreen(app: widget.app)));
  }

  void _goTab(int idx) {
    widget.app.selectBottomTab(idx);
    if (_pageCtrl.hasClients && _pageCtrl.page?.round() != idx) {
      _pageCtrl.animateToPage(idx, duration: const Duration(milliseconds: 240), curve: Curves.easeOutCubic);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: widget.app,
      builder: (_, _) {
        final app = widget.app;
        final pal = MigPalette.of(context);
        final openRooms = app.openChats.values.toList();
        final activeChat = app.activeChatRoomId != null ? app.openChats[app.activeChatRoomId] : null;

        // Keep PageController aligned if bottomTab was changed from a child screen.
        if (activeChat == null && _pageCtrl.hasClients && _pageCtrl.page?.round() != app.bottomTab) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (_pageCtrl.hasClients && _pageCtrl.page?.round() != app.bottomTab) {
              _pageCtrl.jumpToPage(app.bottomTab);
            }
          });
        }

        return Scaffold(
          backgroundColor: pal.bg,
          body: SafeArea(
            child: Column(
              children: [
                if (openRooms.isNotEmpty)
                  Container(
                    height: 40,
                    decoration: BoxDecoration(
                      gradient: pal.isDark
                          ? const LinearGradient(colors: [Color(0xFF1E293B), Color(0xFF151E2E)])
                          : const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [MigColors.skyTop, MigColors.brandDark]),
                    ),
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
                      children: [
                        _tabChip(
                          label: _mainTabTitle(app.bottomTab),
                          active: activeChat == null,
                          unread: 0,
                          pal: pal,
                          onTap: () => _goTab(app.bottomTab),
                        ),
                        ...openRooms.map((sess) {
                          final active = app.activeChatRoomId == sess.room.id;
                          return _tabChip(
                            label: '${sess.room.icon} ${sess.room.name}',
                            active: active,
                            unread: sess.unread,
                            pal: pal,
                            onTap: () => app.switchToChat(sess.room.id),
                            onClose: () => app.closeRoom(sess.room.id),
                          );
                        }),
                      ],
                    ),
                  ),

                Expanded(
                  child: activeChat != null
                      ? ChatScreen(key: ValueKey('chat_${activeChat.room.id}'), app: app, session: activeChat)
                      : PageView(
                          controller: _pageCtrl,
                          onPageChanged: (i) {
                            if (app.bottomTab != i) app.selectBottomTab(i);
                          },
                          children: [
                            HubScreen(app: app, onOpenWorld: _openWorld, onOpenAlerts: _openAlerts),
                            FriendsScreen(app: app, onOpenAlerts: _openAlerts),
                            BuzzScreen(app: app),
                            RoomsScreen(app: app),
                            GamesScreen(app: app),
                            StoreScreen(app: app),
                            ProfileScreen(app: app),
                          ],
                        ),
                ),
              ],
            ),
          ),

          // Adaptive Bottom Dock (sleek slate in Night, classic vivid orange in Light)
          bottomNavigationBar: Container(
            decoration: BoxDecoration(
              gradient: pal.isDark
                  ? const LinearGradient(colors: [Color(0xFF1B2232), Color(0xFF161C2A)])
                  : const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [MigColors.orangeTop, MigColors.orangeBottom]),
              border: pal.isDark ? Border(top: BorderSide(color: pal.border)) : null,
              boxShadow: const [BoxShadow(color: Color(0x28000000), blurRadius: 8, offset: Offset(0, -2))],
            ),
            child: SafeArea(
              top: false,
              child: SizedBox(
                height: 58,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    _dockItem(0, Icons.home_rounded, 'Home', activeChat == null && app.bottomTab == 0, pal),
                    _dockItem(1, Icons.people_alt_rounded, 'Friends', activeChat == null && app.bottomTab == 1, pal, badge: app.incomingRequests.length),
                    _dockItem(2, Icons.bolt_rounded, 'Buzz', activeChat == null && app.bottomTab == 2, pal),
                    _dockItem(3, Icons.chat_bubble_rounded, 'Rooms', activeChat == null && app.bottomTab == 3, pal, badge: openRooms.fold(0, (s, e) => s + e.unread)),
                    _dockItem(4, Icons.sports_esports_rounded, 'Games', activeChat == null && app.bottomTab == 4, pal),
                    _dockItem(5, Icons.storefront_rounded, 'Store', activeChat == null && app.bottomTab == 5, pal),
                    _dockItem(6, Icons.person_rounded, 'Profile', activeChat == null && app.bottomTab == 6, pal),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  String _mainTabTitle(int idx) {
    switch (idx) {
      case 0:
        return '🏠 Home';
      case 1:
        return '👥 Friends';
      case 2:
        return '⚡ Buzz';
      case 3:
        return '💬 Rooms';
      case 4:
        return '🎮 Games';
      case 5:
        return '🛒 Store';
      default:
        return '👤 Profile';
    }
  }

  Widget _tabChip({
    required String label,
    required bool active,
    required int unread,
    required MigPalette pal,
    required VoidCallback onTap,
    VoidCallback? onClose,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(right: 6),
        padding: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
          color: active ? pal.card : Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              label,
              style: TextStyle(
                color: active ? (pal.isDark ? const Color(0xFF38BDF8) : MigColors.brandDeep) : Colors.white,
                fontWeight: FontWeight.w800,
                fontSize: 12,
              ),
            ),
            if (unread > 0) ...[
              const SizedBox(width: 5),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                decoration: BoxDecoration(color: MigColors.orange, borderRadius: BorderRadius.circular(8)),
                child: Text('$unread', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900)),
              ),
            ],
            if (onClose != null) ...[
              const SizedBox(width: 4),
              GestureDetector(
                onTap: onClose,
                child: Icon(Icons.close_rounded, size: 15, color: active ? pal.muted : Colors.white70),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _dockItem(int idx, IconData icon, String label, bool active, MigPalette pal, {int badge = 0}) {
    final activeBg = pal.isDark ? const Color(0xFF263147) : Colors.white;
    final activeFg = pal.isDark ? const Color(0xFF38BDF8) : MigColors.brandDark;
    final idleFg = pal.isDark ? const Color(0xFF94A3B8) : Colors.white;

    return InkWell(
      onTap: () => _goTab(idx),
      borderRadius: BorderRadius.circular(11),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        decoration: active ? BoxDecoration(color: activeBg, borderRadius: BorderRadius.circular(10)) : null,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 20, color: active ? activeFg : idleFg),
                const SizedBox(height: 1),
                Text(label, style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: active ? activeFg : idleFg)),
              ],
            ),
            if (badge > 0)
              Positioned(
                right: -5,
                top: -4,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                  decoration: BoxDecoration(
                    color: const Color(0xFFDC2626),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.white, width: 1.2),
                  ),
                  child: Text('$badge', style: const TextStyle(color: Colors.white, fontSize: 8.5, fontWeight: FontWeight.w900)),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
