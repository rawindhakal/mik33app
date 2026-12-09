import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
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
  StreamSubscription? _navSub;

  @override
  void initState() {
    super.initState();
    _mainPageCtrl = PageController(initialPage: widget.app.bottomTab.clamp(0, 3));
    _navSub = widget.app.navEvents.listen(_handleNotificationNav);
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

        // UNIFIED SHELL: Curved Header + Horizontal Pill Bar (Home|Friends|Chatrooms|Chats + Open Rooms) + Same Main Area
        final topPad = MediaQuery.of(context).padding.top;
        final curTab = app.bottomTab.clamp(0, 3);
        final hasUnreadChats = openRooms.any((r) => r.unread > 0);
        final inChatRoom = activeChat != null && _chatPageCtrl != null;

        return Scaffold(
          key: _scaffoldKey,
          backgroundColor: pal.bg,
          drawer: MigDrawer(
            app: app,
            onNavigate: (Widget screen) {
              Navigator.of(context).pop();
              _pushScreen(screen);
            },
          ),
          body: Column(
            children: [
              // Curved Gradient Header with Floating Horizontal Pill Strip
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

                  // Horizontally Scrollable Primary + Open Chatroom/DM Pills
                  Positioned(
                    left: 12,
                    right: 12,
                    bottom: 0,
                    child: Container(
                      height: 50,
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
                      decoration: BoxDecoration(
                        color: pal.card,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: pal.border),
                        boxShadow: const [BoxShadow(color: Color(0x1C000000), blurRadius: 16, offset: Offset(0, 6))],
                      ),
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            _pillTab(0, Icons.home_outlined, Icons.home_rounded, 'Home', !inChatRoom && curTab == 0, pal, acc),
                            const SizedBox(width: 4),
                            _pillTab(1, Icons.people_outline_rounded, Icons.people_alt_rounded, 'Friends', !inChatRoom && curTab == 1, pal, acc),
                            const SizedBox(width: 4),
                            _pillTab(2, Icons.forum_outlined, Icons.forum_rounded, 'Chatrooms', !inChatRoom && curTab == 2, pal, acc),
                            const SizedBox(width: 4),
                            _pillTab(3, Icons.chat_bubble_outline_rounded, Icons.chat_bubble_rounded, 'Chats', !inChatRoom && curTab == 3, pal, acc, hasDot: openRooms.isNotEmpty, dotRed: hasUnreadChats),
                            if (openRooms.isNotEmpty) ...[
                              Container(width: 1, height: 22, margin: const EdgeInsets.symmetric(horizontal: 6), color: pal.border),
                              for (int i = 0; i < openRooms.length; i++)
                                _openRoomPill(app, openRooms[i], activeChat?.room.id == openRooms[i].room.id, pal, acc, i),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),

              // Main Content Area (Either Open Live Chatroom PageView OR 4 Primary Tabs)
              Expanded(
                child: inChatRoom
                    ? PageView.builder(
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
                      )
                    : PageView(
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

  Widget _openRoomPill(AppState app, OpenChatSession sess, bool isCur, MigPalette pal, MigAccent acc, int pageIdx) {
    final title = sess.room.isDm
        ? '@${sess.room.name.replaceFirst(RegExp(r'^@'), '')}'
        : sess.room.name;
    final ic = sess.room.isDm ? '✉️' : sess.room.icon;
    return Container(
      margin: const EdgeInsets.only(right: 5),
      height: 38,
      decoration: BoxDecoration(
        gradient: isCur ? acc.gradient : null,
        color: isCur ? null : pal.raised,
        borderRadius: BorderRadius.circular(999),
        border: isCur ? null : Border.all(color: pal.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          GestureDetector(
            onTap: () {
              app.switchToChat(sess.room.id);
              if (_chatPageCtrl != null && _chatPageCtrl!.hasClients) {
                _chatPageCtrl!.animateToPage(pageIdx, duration: const Duration(milliseconds: 220), curve: Curves.easeOutCubic);
              }
            },
            child: Padding(
              padding: const EdgeInsets.only(left: 10, right: 4),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(ic, style: const TextStyle(fontSize: 13)),
                  const SizedBox(width: 4),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 110),
                    child: Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: isCur ? Colors.white : pal.ink,
                        fontWeight: FontWeight.w800,
                        fontSize: 12.5,
                      ),
                    ),
                  ),
                  if (sess.unread > 0 && !isCur) ...[
                    const SizedBox(width: 4),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                      decoration: BoxDecoration(color: const Color(0xFFEF4444), borderRadius: BorderRadius.circular(999)),
                      child: Text('${sess.unread}', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900)),
                    ),
                  ],
                ],
              ),
            ),
          ),
          GestureDetector(
            onTap: () => app.closeRoom(sess.room.id),
            child: Padding(
              padding: const EdgeInsets.only(left: 2, right: 8, top: 4, bottom: 4),
              child: Icon(Icons.close_rounded, size: 14, color: isCur ? Colors.white70 : pal.muted),
            ),
          ),
        ],
      ),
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
    return GestureDetector(
      onTap: () => _goMainTab(idx),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        height: 40,
        padding: EdgeInsets.symmetric(horizontal: active ? 14 : 12),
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
                Icon(active ? activeIcon : icon, size: 19, color: active ? Colors.white : pal.muted),
                if (active) ...[
                  const SizedBox(width: 6),
                  Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13),
                  ),
                ],
              ],
            ),
            if (hasDot && !active)
              Positioned(
                top: 5,
                right: -2,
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
    );
  }
}

/// Slide-Out Profile & Navigation Drawer (openable from every screen).
class MigDrawer extends StatefulWidget {
  final AppState app;
  final void Function(Widget screen) onNavigate;
  const MigDrawer({super.key, required this.app, required this.onNavigate});

  @override
  State<MigDrawer> createState() => _MigDrawerState();
}

class _MigDrawerState extends State<MigDrawer> {
  final TextEditingController _statusCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _statusCtrl.text = widget.app.me?.statusMessage ?? '';
    widget.app.refreshRewards();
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
    final curStatus = u.status == 'busy' ? 'dnd' : u.status;
    final rw = app.rewardsSummary;
    final rwClaimed = (rw?['dailyClaimed'] as num?)?.toInt() ?? 0;
    final rwMax = (rw?['dailyMax'] as num?)?.toInt() ?? 1000000;
    final rwPct = (rwClaimed / (rwMax <= 0 ? 1 : rwMax)).clamp(0.04, 1.0);
    final rwStreak = (rw?['streak'] is Map) ? ((rw!['streak']['days'] as num?)?.toInt() ?? 1) : 1;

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
                // 4-way Online | DND | Away | Offline bar
                Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(999)),
                  child: Row(
                    children: [
                      ('online', 'Online', const Color(0xFF22C55E)),
                      ('dnd', 'DND', const Color(0xFFEF4444)),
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
                const SizedBox(height: 10),
                InkWell(
                  onTap: () {
                    app.storeInitialTab = 3;
                    widget.onNavigate(Scaffold(
                      appBar: AppBar(title: const Text('Store & Rewards'), backgroundColor: acc.primary),
                      drawer: MigDrawer(app: app, onNavigate: widget.onNavigate),
                      body: StoreScreen(app: app),
                    ));
                  },
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.22)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('☀️ Daily Rewards · 🔥 ${rwStreak}d', style: const TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w800)),
                            Text('$rwClaimed / $rwMax', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w900)),
                          ],
                        ),
                        const SizedBox(height: 5),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(999),
                          child: LinearProgressIndicator(
                            value: rwPct,
                            minHeight: 5,
                            backgroundColor: Colors.white.withValues(alpha: 0.25),
                            valueColor: const AlwaysStoppedAnimation<Color>(Color(0xFFFDE047)),
                          ),
                        ),
                      ],
                    ),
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
                  navRow('🛒', const Color(0xFF0EA5E9), 'Store & Rewards', () {
                    app.storeInitialTab = 3;
                    widget.onNavigate(Scaffold(
                      appBar: AppBar(title: const Text('Store & Rewards'), backgroundColor: acc.primary),
                      drawer: MigDrawer(app: app, onNavigate: widget.onNavigate),
                      body: StoreScreen(app: app),
                    ));
                  },
                      trailing: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(999)),
                        child: Text('💳 ${u.mikCredit}', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: acc.dark)),
                      )),
                  navRow('🎨', const Color(0xFFF97316), 'Avatar Maker', () {
                    app.storeInitialTab = 0;
                    widget.onNavigate(Scaffold(
                      appBar: AppBar(title: const Text('Avatar Maker'), backgroundColor: acc.primary),
                      drawer: MigDrawer(app: app, onNavigate: widget.onNavigate),
                      body: StoreScreen(app: app),
                    ));
                  }),
                  navRow('👥', const Color(0xFF3B82F6), 'Peoples', () => widget.onNavigate(PeoplesScreen(app: app))),
                  navRow('🏆', const Color(0xFFF59E0B), 'Leaderboards', () => widget.onNavigate(LeaderboardsV2Screen(app: app))),
                  navRow('📢', const Color(0xFF14B8A6), 'Announcements', () => widget.onNavigate(AnnouncementsScreen(app: app))),
                ]),
                Padding(padding: const EdgeInsets.fromLTRB(6, 14, 6, 6), child: Text('YOU', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: pal.muted, letterSpacing: 0.7))),
                cardGroup([
                  navRow('👤', const Color(0xFF6366F1), 'My Profile', () => widget.onNavigate(Scaffold(
                    appBar: AppBar(title: const Text('My Profile'), backgroundColor: acc.primary),
                    drawer: MigDrawer(app: app, onNavigate: widget.onNavigate),
                    body: ProfileScreen(app: app),
                  ))),
                  navRow('💳', const Color(0xFF10B981), 'Transfer Credits', () => widget.onNavigate(TransferCreditsScreen(app: app)),
                      trailing: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(color: const Color(0x2010B981), borderRadius: BorderRadius.circular(999)),
                        child: const Text('MPIN', style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: Color(0xFF059669))),
                      )),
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
