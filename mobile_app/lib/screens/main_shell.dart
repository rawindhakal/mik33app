import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';
import 'chat_screen.dart';
import 'chats_screen.dart';
import 'community_screens.dart';
import 'friends_screen.dart';
import 'hub_screen.dart';
import 'profile_screen.dart';
import 'rooms_screen.dart';
import 'store_screen.dart';

/// mig33 v2 Mobile Shell — exact layout & placements from the 22 reference screenshots:
/// - Curved gradient header (mig33 Blue default + 5 user-selectable Theme Colors + Night View)
/// - Floating overlapping 4-tab pill bar: Home | Friends | Chatrooms | Chats
/// - Slide-Out Profile & Navigation Drawer (status pill, 4-way presence, Level XP, all screens)
/// - Swipe Left / Right PageView across ALL open live Chatrooms & Private DMs!
class MainShell extends StatefulWidget {
  final AppState app;
  const MainShell({super.key, required this.app});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  late PageController _mainPageCtrl;
  PageController? _chatPageCtrl;
  int _lastChatPageCount = 0;
  StreamSubscription? _toastSub;
  StreamSubscription? _alertSub;
  StreamSubscription? _navSub;

  @override
  void initState() {
    super.initState();
    _mainPageCtrl = PageController(initialPage: widget.app.bottomTab.clamp(0, 3));
    _toastSub = widget.app.toasts.listen((t) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(t.text, style: const TextStyle(fontWeight: FontWeight.w700)),
            backgroundColor: t.isError ? const Color(0xFFB91C1C) : MigAccent.of(widget.app.accentKey).dark,
            duration: const Duration(seconds: 2),
          ),
        );
    });
    _alertSub = widget.app.liveAlerts.listen(_showInAppAlertBanner);
    _navSub = widget.app.navEvents.listen(_handleNotificationNav);
  }

  void _showInAppAlertBanner(MigAlert alert) {
    if (!mounted) return;
    final msg = (alert.body['message'] ?? alert.body['text'] ?? alert.type).toString();
    final acc = MigAccent.of(widget.app.accentKey);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          margin: const EdgeInsets.fromLTRB(12, 0, 12, 14),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          backgroundColor: alert.type == 'announcement' ? const Color(0xFF0F766E) : acc.dark,
          duration: const Duration(seconds: 4),
          content: Row(
            children: [
              Text(
                alert.type == 'gift'
                    ? '🎁'
                    : alert.type == 'credit'
                        ? '💳'
                        : alert.type == 'dm'
                            ? '✉️'
                            : alert.type == 'mention'
                                ? '🏷️'
                                : alert.type == 'announcement'
                                    ? (alert.body['icon']?.toString() ?? '📣')
                                    : alert.type == 'friend_request'
                                        ? '👋'
                                        : '🔔',
                style: const TextStyle(fontSize: 18),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  msg,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: Colors.white),
                ),
              ),
            ],
          ),
          action: SnackBarAction(
            label: 'Open',
            textColor: Colors.white,
            onPressed: () {
              widget.app.handleNotificationTap({
                'type': alert.type,
                'alertId': alert.id,
                if (alert.body['roomId'] != null) 'roomId': alert.body['roomId'],
                if (alert.body['fromId'] != null) 'fromId': alert.body['fromId'],
                if (alert.body['fromName'] != null) 'fromName': alert.body['fromName'],
              });
            },
          ),
        ),
      );
  }

  void _handleNotificationNav(Map<String, dynamic> payload) {
    if (!mounted) return;
    final type = (payload['type'] ?? '').toString();
    final fromId = payload['fromId'] is num ? (payload['fromId'] as num).toInt() : null;
    if (type == 'announcement') {
      _pushScreen(AnnouncementsScreen(app: widget.app));
    } else if ((type == 'footprint' || type == 'friend_accept' || type == 'gift') && fromId != null && fromId > 0) {
      showUserProfileSheet(context, widget.app, fromId);
    } else {
      _pushScreen(NotificationsV2Screen(app: widget.app));
    }
  }

  @override
  void dispose() {
    _toastSub?.cancel();
    _alertSub?.cancel();
    _navSub?.cancel();
    _mainPageCtrl.dispose();
    _chatPageCtrl?.dispose();
    super.dispose();
  }

  void _goMainTab(int idx) {
    final safeIdx = idx.clamp(0, 3);
    widget.app.selectBottomTab(safeIdx);
    if (_mainPageCtrl.hasClients && _mainPageCtrl.page?.round() != safeIdx) {
      _mainPageCtrl.animateToPage(safeIdx, duration: const Duration(milliseconds: 220), curve: Curves.easeOutCubic);
    }
  }

  void _pushScreen(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
  }

  void _syncChatController(List<OpenChatSession> openRooms, int activeIdx) {
    if (openRooms.isEmpty) {
      _chatPageCtrl?.dispose();
      _chatPageCtrl = null;
      _lastChatPageCount = 0;
      return;
    }
    final target = activeIdx.clamp(0, openRooms.length - 1);
    if (_chatPageCtrl == null || _lastChatPageCount != openRooms.length) {
      _chatPageCtrl?.dispose();
      _chatPageCtrl = PageController(initialPage: target);
      _lastChatPageCount = openRooms.length;
    } else if (_chatPageCtrl!.hasClients && _chatPageCtrl!.page?.round() != target) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_chatPageCtrl != null && _chatPageCtrl!.hasClients && _chatPageCtrl!.page?.round() != target) {
          _chatPageCtrl!.animateToPage(target, duration: const Duration(milliseconds: 220), curve: Curves.easeOutCubic);
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: widget.app,
      builder: (_, _) {
        final app = widget.app;
        final pal = MigPalette.of(context);
        final acc = MigAccent.of(app.accentKey);
        final openRooms = app.openChats.values.toList();
        final activeChat = app.activeChatRoomId != null ? app.openChats[app.activeChatRoomId] : null;

        if (activeChat != null) {
          final activeIdx = openRooms.indexWhere((s) => s.room.id == activeChat.room.id);
          _syncChatController(openRooms, activeIdx < 0 ? 0 : activeIdx);
        } else {
          final tabIdx = app.bottomTab.clamp(0, 3);
          if (_mainPageCtrl.hasClients && _mainPageCtrl.page?.round() != tabIdx) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (_mainPageCtrl.hasClients && _mainPageCtrl.page?.round() != tabIdx) {
                _mainPageCtrl.jumpToPage(tabIdx);
              }
            });
          }
        }

        // --- OPEN LIVE CHATROOM VIEW (with Swipe Left / Right PageView!) ---
        if (activeChat != null && _chatPageCtrl != null) {
          return Scaffold(
            key: _scaffoldKey,
            backgroundColor: pal.bg,
            body: SafeArea(
              child: Column(
                children: [
                  // Compact Open Rooms Switcher Strip + Back button + Swipe Hint
                  Container(
                    height: 44,
                    decoration: BoxDecoration(
                      gradient: pal.isDark
                          ? const LinearGradient(colors: [Color(0xFF1E293B), Color(0xFF151E2E)])
                          : acc.gradient,
                    ),
                    child: Row(
                      children: [
                        const SizedBox(width: 6),
                        InkWell(
                          onTap: () => _goMainTab(3),
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            width: 34,
                            height: 32,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.18),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(Icons.arrow_back_rounded, color: Colors.white, size: 19),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: ListView.builder(
                            scrollDirection: Axis.horizontal,
                            padding: const EdgeInsets.symmetric(vertical: 6),
                            itemCount: openRooms.length,
                            itemBuilder: (_, i) {
                              final sess = openRooms[i];
                              final isCur = sess.room.id == activeChat.room.id;
                              return GestureDetector(
                                onTap: () {
                                  app.switchToChat(sess.room.id);
                                  if (_chatPageCtrl!.hasClients) {
                                    _chatPageCtrl!.animateToPage(i, duration: const Duration(milliseconds: 220), curve: Curves.easeOutCubic);
                                  }
                                },
                                child: Container(
                                  margin: const EdgeInsets.only(right: 6),
                                  padding: const EdgeInsets.symmetric(horizontal: 10),
                                  decoration: BoxDecoration(
                                    color: isCur ? pal.card : Colors.white.withValues(alpha: 0.16),
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        sess.room.isDm
                                            ? '✉️ @${sess.room.name.replaceFirst(RegExp(r'^@'), '')}'
                                            : '${sess.room.icon} ${sess.room.name}',
                                        style: TextStyle(
                                          color: isCur ? (pal.isDark ? Colors.white : acc.dark) : Colors.white,
                                          fontWeight: FontWeight.w800,
                                          fontSize: 12,
                                        ),
                                      ),
                                      if (sess.unread > 0) ...[
                                        const SizedBox(width: 5),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                          decoration: BoxDecoration(color: const Color(0xFFEF4444), borderRadius: BorderRadius.circular(8)),
                                          child: Text('${sess.unread}', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900)),
                                        ),
                                      ],
                                      const SizedBox(width: 4),
                                      GestureDetector(
                                        onTap: () => app.closeRoom(sess.room.id),
                                        child: Icon(Icons.close_rounded, size: 14, color: isCur ? pal.muted : Colors.white70),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                        if (openRooms.length >= 2)
                          Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: Tooltip(
                              message: 'Swipe left or right to switch chatrooms',
                              child: Icon(Icons.swap_horiz_rounded, color: Colors.white.withValues(alpha: 0.85), size: 18),
                            ),
                          ),
                      ],
                    ),
                  ),

                  // Swipe Left / Right PageView across ALL open chatrooms!
                  Expanded(
                    child: PageView.builder(
                      controller: _chatPageCtrl,
                      itemCount: openRooms.length,
                      onPageChanged: (idx) {
                        if (idx >= 0 && idx < openRooms.length) {
                          final nextRoomId = openRooms[idx].room.id;
                          if (app.activeChatRoomId != nextRoomId) {
                            app.switchToChat(nextRoomId);
                          }
                        }
                      },
                      itemBuilder: (_, idx) {
                        final sess = openRooms[idx];
                        return ChatScreen(
                          key: ValueKey('chat_${sess.room.id}'),
                          app: app,
                          session: sess,
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          );
        }

        // --- PRIMARY 4-TAB SHELL (Curved Header + Floating Pill Bar + Slide-Out Drawer) ---
        final topPad = MediaQuery.of(context).padding.top;
        final curTab = app.bottomTab.clamp(0, 3);
        final hasUnreadChats = openRooms.any((r) => r.unread > 0);

        return Scaffold(
          key: _scaffoldKey,
          backgroundColor: pal.bg,
          drawer: _MigDrawer(
            app: app,
            onNavigate: (Widget screen) {
              Navigator.of(context).pop(); // close drawer
              _pushScreen(screen);
            },
          ),
          body: Column(
            children: [
              // Curved Gradient Header with Floating 4-Tab Pill Bar
              Stack(
                clipBehavior: Clip.none,
                children: [
                  Container(
                    width: double.infinity,
                    padding: EdgeInsets.fromLTRB(14, topPad + 8, 14, 38),
                    margin: const EdgeInsets.only(bottom: 24),
                    decoration: BoxDecoration(
                      gradient: acc.gradient,
                      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(26)),
                      boxShadow: const [BoxShadow(color: Color(0x1F000000), blurRadius: 12, offset: Offset(0, 4))],
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        InkWell(
                          onTap: () => _scaffoldKey.currentState?.openDrawer(),
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(12)),
                            child: const Icon(Icons.menu_rounded, color: Colors.white, size: 23),
                          ),
                        ),
                        GestureDetector(
                          onTap: () => _goMainTab(0),
                          child: const MigLogoMark(scale: 0.62),
                        ),
                        InkWell(
                          onTap: () => _pushScreen(NotificationsV2Screen(app: app)),
                          borderRadius: BorderRadius.circular(12),
                          child: Stack(
                            clipBehavior: Clip.none,
                            children: [
                              Container(
                                width: 38,
                                height: 38,
                                decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(12)),
                                child: const Icon(Icons.notifications_none_rounded, color: Colors.white, size: 22),
                              ),
                              if (app.unreadAlerts > 0)
                                Positioned(
                                  right: -2,
                                  top: -2,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFEF4444),
                                      borderRadius: BorderRadius.circular(999),
                                      border: Border.all(color: acc.primary, width: 1.5),
                                    ),
                                    child: Text(
                                      app.unreadAlerts > 99 ? '99+' : '${app.unreadAlerts}',
                                      style: const TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w900),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Floating 4-Tab Primary Pill Bar (Home | Friends | Chatrooms | Chats)
                  Positioned(
                    left: 14,
                    right: 14,
                    bottom: 0,
                    child: Container(
                      padding: const EdgeInsets.all(5),
                      decoration: BoxDecoration(
                        color: pal.card,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: pal.border),
                        boxShadow: const [BoxShadow(color: Color(0x1C000000), blurRadius: 16, offset: Offset(0, 6))],
                      ),
                      child: Row(
                        children: [
                          _pillTab(0, Icons.home_outlined, Icons.home_rounded, 'Home', curTab == 0, pal, acc),
                          _pillTab(1, Icons.people_outline_rounded, Icons.people_alt_rounded, 'Friends', curTab == 1, pal, acc),
                          _pillTab(2, Icons.forum_outlined, Icons.forum_rounded, 'Chatrooms', curTab == 2, pal, acc),
                          _pillTab(3, Icons.chat_bubble_outline_rounded, Icons.chat_bubble_rounded, 'Chats', curTab == 3, pal, acc, hasDot: openRooms.isNotEmpty, dotRed: hasUnreadChats),
                        ],
                      ),
                    ),
                  ),
                ],
              ),

              // Swipeable 4 Primary Tab Pages
              Expanded(
                child: PageView(
                  controller: _mainPageCtrl,
                  onPageChanged: (i) {
                    if (app.bottomTab != i) app.selectBottomTab(i);
                  },
                  children: [
                    HubScreen(
                      app: app,
                      onOpenWorld: () => _pushScreen(LeaderboardsV2Screen(app: app)),
                      onOpenAlerts: () => _pushScreen(NotificationsV2Screen(app: app)),
                    ),
                    FriendsScreen(
                      app: app,
                      onOpenAlerts: () => _pushScreen(NotificationsV2Screen(app: app)),
                    ),
                    RoomsScreen(app: app),
                    ChatsScreen(app: app),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _pillTab(
    int idx,
    IconData icon,
    IconData activeIcon,
    String label,
    bool active,
    MigPalette pal,
    MigAccent acc, {
    bool hasDot = false,
    bool dotRed = false,
  }) {
    return Expanded(
      flex: active ? 2 : 1,
      child: GestureDetector(
        onTap: () => _goMainTab(idx),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          height: 40,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          decoration: BoxDecoration(
            gradient: active ? acc.gradient : null,
            borderRadius: BorderRadius.circular(999),
          ),
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.center,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(active ? activeIcon : icon, size: 20, color: active ? Colors.white : pal.muted),
                  if (active) ...[
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13),
                      ),
                    ),
                  ],
                ],
              ),
              if (hasDot && !active)
                Positioned(
                  top: 6,
                  right: 10,
                  child: Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      color: dotRed ? const Color(0xFFEF4444) : const Color(0xFF22C55E),
                      shape: BoxShape.circle,
                      border: Border.all(color: pal.card, width: 1.5),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Slide-Out Profile & Navigation Drawer (exact match to Screenshot 1, in mig33 theme).
class _MigDrawer extends StatefulWidget {
  final AppState app;
  final void Function(Widget screen) onNavigate;
  const _MigDrawer({required this.app, required this.onNavigate});

  @override
  State<_MigDrawer> createState() => _MigDrawerState();
}

class _MigDrawerState extends State<_MigDrawer> {
  final TextEditingController _statusCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _statusCtrl.text = widget.app.me?.statusMessage ?? '';
  }

  @override
  void dispose() {
    _statusCtrl.dispose();
    super.dispose();
  }

  Future<void> _saveStatus() async {
    final val = _statusCtrl.text.trim();
    try {
      await widget.app.updateStatus(widget.app.me?.status ?? 'online', val);
      widget.app.showToast('Status updated');
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final u = app.me;
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    if (u == null) return const Drawer();

    final xpInto = u.intoLevel;
    final xpNeed = u.neededForNext > 0 ? u.neededForNext : 100;
    final xpLeft = (xpNeed - xpInto).clamp(0, 9999999);
    final curStatus = u.status;

    Widget navRow(String icon, Color bg, String label, VoidCallback onTap, {Widget? trailing}) {
      return InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
          child: Row(
            children: [
              Container(
                width: 30,
                height: 30,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(9)),
                child: Text(icon, style: const TextStyle(fontSize: 15)),
              ),
              const SizedBox(width: 12),
              Expanded(child: Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: pal.ink))),
              ?trailing,
            ],
          ),
        ),
      );
    }

    Widget cardGroup(List<Widget> rows) => Container(
          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: pal.border)),
          child: Column(
            children: [
              for (int i = 0; i < rows.length; i++) ...[
                if (i > 0) Divider(height: 1, color: pal.border),
                rows[i],
              ],
            ],
          ),
        );

    return Drawer(
      width: MediaQuery.of(context).size.width * 0.84,
      backgroundColor: pal.bg,
      child: Column(
        children: [
          // Colored Profile Header
          Container(
            width: double.infinity,
            padding: EdgeInsets.fromLTRB(16, MediaQuery.of(context).padding.top + 14, 16, 16),
            decoration: BoxDecoration(gradient: acc.gradient),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                GestureDetector(
                  onTap: () => widget.onNavigate(Scaffold(appBar: AppBar(title: const Text('My Profile'), backgroundColor: acc.primary), body: ProfileScreen(app: app))),
                  child: Row(
                    children: [
                      MigAvatar(avatar: u.avatar, name: u.username, size: 50, activeFrame: u.activeFrame, presenceStatus: curStatus, isOnline: true),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(u.displayName.isNotEmpty ? u.displayName : u.username, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 16.5, fontWeight: FontWeight.w900)),
                            const SizedBox(height: 2),
                            Row(
                              children: [
                                RoleBadgeWidget(role: u.role),
                                const SizedBox(width: 5),
                                Text('@${u.username}', style: const TextStyle(color: Colors.white70, fontSize: 13, fontWeight: FontWeight.w700)),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const Icon(Icons.chevron_right_rounded, color: Colors.white70, size: 24),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                // Inline status message pill
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
                  decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(999)),
                  child: Row(
                    children: [
                      const Text('💬', style: TextStyle(fontSize: 13)),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                          controller: _statusCtrl,
                          onSubmitted: (_) => _saveStatus(),
                          style: const TextStyle(color: Colors.white, fontSize: 13),
                          decoration: const InputDecoration(
                            hintText: 'Set a status message',
                            hintStyle: TextStyle(color: Colors.white70, fontStyle: FontStyle.italic, fontSize: 13),
                            border: InputBorder.none,
                            enabledBorder: InputBorder.none,
                            focusedBorder: InputBorder.none,
                            filled: false,
                            isDense: true,
                            contentPadding: EdgeInsets.symmetric(vertical: 7),
                          ),
                        ),
                      ),
                      GestureDetector(
                        onTap: _saveStatus,
                        child: const Icon(Icons.edit_rounded, color: Colors.white, size: 16),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 11),
                // 4-way Online | Busy | Away | Offline bar
                Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(999)),
                  child: Row(
                    children: [
                      ('online', 'Online', const Color(0xFF22C55E)),
                      ('busy', 'Busy', const Color(0xFFEF4444)),
                      ('away', 'Away', const Color(0xFFF59E0B)),
                      ('offline', 'Offline', const Color(0xFF94A3B8)),
                    ].map((s) {
                      final active = curStatus == s.$1;
                      return Expanded(
                        child: GestureDetector(
                          onTap: () => app.updateStatus(s.$1, _statusCtrl.text.trim()),
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 6),
                            decoration: BoxDecoration(color: active ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(999)),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Container(width: 6.5, height: 6.5, decoration: BoxDecoration(color: s.$3, shape: BoxShape.circle)),
                                const SizedBox(width: 4),
                                Text(s.$2, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: active ? const Color(0xFF0F172A) : Colors.white)),
                              ],
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('🥚 Level ${u.level}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 12.5)),
                    Text('$xpLeft XP to Lv ${u.level + 1}', style: const TextStyle(color: Colors.white70, fontSize: 11.5, fontWeight: FontWeight.w700)),
                  ],
                ),
                const SizedBox(height: 6),
                ClipRRect(
                  borderRadius: BorderRadius.circular(999),
                  child: LinearProgressIndicator(
                    value: (u.levelPercent / 100.0).clamp(0.04, 1.0),
                    minHeight: 5,
                    backgroundColor: Colors.white.withValues(alpha: 0.25),
                    valueColor: const AlwaysStoppedAnimation<Color>(Colors.white),
                  ),
                ),
              ],
            ),
          ),

          // Scrollable Menu Groups
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 24),
              children: [
                cardGroup([
                  navRow('🛒', const Color(0xFF0EA5E9), 'Store & Rewards', () => widget.onNavigate(Scaffold(appBar: AppBar(title: const Text('Store & Rewards'), backgroundColor: acc.primary), body: StoreScreen(app: app))),
                      trailing: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(999)),
                        child: Text('💳 ${u.mikCredit}', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: acc.dark)),
                      )),
                  navRow('🎨', const Color(0xFFF97316), 'Avatar Maker', () {
                    app.storeInitialTab = 0;
                    widget.onNavigate(Scaffold(appBar: AppBar(title: const Text('Avatar Maker'), backgroundColor: acc.primary), body: StoreScreen(app: app)));
                  }),
                  navRow('👥', const Color(0xFF3B82F6), 'Peoples', () => widget.onNavigate(PeoplesScreen(app: app))),
                  navRow('🏆', const Color(0xFFF59E0B), 'Leaderboards', () => widget.onNavigate(LeaderboardsV2Screen(app: app))),
                  navRow('📢', const Color(0xFF14B8A6), 'Announcements', () => widget.onNavigate(AnnouncementsScreen(app: app))),
                ]),
                Padding(padding: const EdgeInsets.fromLTRB(6, 14, 6, 6), child: Text('YOU', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: pal.muted, letterSpacing: 0.7))),
                cardGroup([
                  navRow('👤', const Color(0xFF6366F1), 'My Profile', () => widget.onNavigate(Scaffold(appBar: AppBar(title: const Text('My Profile'), backgroundColor: acc.primary), body: ProfileScreen(app: app)))),
                ]),
                Padding(padding: const EdgeInsets.fromLTRB(6, 14, 6, 6), child: Text('HELP & SETTINGS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: pal.muted, letterSpacing: 0.7))),
                cardGroup([
                  navRow('⚙️', const Color(0xFF64748B), 'Settings', () => widget.onNavigate(SettingsV2Screen(app: app))),
                  navRow('❓', const Color(0xFF0EA5E9), 'Help & Support', () => widget.onNavigate(HelpSupportScreen(app: app))),
                  navRow('ℹ️', const Color(0xFF94A3B8), 'About', () => widget.onNavigate(AboutV2Screen(app: app))),
                ]),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () {
                      Navigator.of(context).pop();
                      app.logout();
                    },
                    icon: const Icon(Icons.logout_rounded, color: Color(0xFFDC2626), size: 18),
                    label: const Text('Log out', style: TextStyle(color: Color(0xFFDC2626), fontWeight: FontWeight.w800, fontSize: 14)),
                    style: OutlinedButton.styleFrom(
                      backgroundColor: pal.card,
                      side: BorderSide(color: pal.border),
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
