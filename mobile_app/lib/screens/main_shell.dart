import 'discover_screen.dart';
import 'live_screen.dart';
import 'events_screen.dart';
import '../widgets/beam_screen.dart';
import '../widgets/leave_room_dialog.dart';
import 'dart:async';
import 'package:flutter/material.dart';
import '../widgets/stickers.dart';
import 'package:flutter/services.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/user_profile_sheet.dart';
import 'chat_screen.dart';
import 'rewards_screen.dart';
import 'chats_screen.dart';
import 'community_screens.dart';
import 'friends_screen.dart';
import 'hub_screen.dart';
import 'me_screen.dart';
import 'rooms_screen.dart';
import 'wallet_screen.dart';
import '../widgets/mig_icons.dart';

/// App bar, bottom navigation (Home, Rooms, Chats, Wallet, Me) and the swipeable open chats.
class MainShell extends StatefulWidget {
  final AppState app;
  const MainShell({super.key, required this.app});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  Offset? _edgeDragStart;
  double _homeOverscroll = 0;
  bool _homeSwipeFired = false;
  // Swipe navigation between the main tabs (Home, Rooms, Chats, Wallet, Me).
  static const _tabOrder = [0, 2, 3, 4, 5];
  PageController? _tabPageCtrl;
  double _chatOverscroll = 0;
  bool _chatSwipeFired = false;

  PageController? _chatPageCtrl;
  final ScrollController _stripCtrl = ScrollController();
  final Map<int, GlobalKey> _pillKeys = {};
  int? _centeredRoomId;
  StreamSubscription? _navSub;

  Future<void> _confirmExit() async {
    final leave = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Exit mig33?'),
        content: const Text('You will leave your chatrooms. To stay in them, press the home button instead.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Stay')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Exit')),
        ],
      ),
    );
    if (leave != true) return;
    await widget.app.leaveAllRooms();
    await SystemNavigator.pop();
  }

  @override
  void initState() {
    super.initState();
    _navSub = widget.app.navEvents.listen(_handleNotificationNav);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final waiting = widget.app.pendingNav;
      widget.app.pendingNav = null;
      if (waiting != null) _handleNotificationNav(waiting);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) maybeShowSpinPopup(context, widget.app);
    });
    widget.app.addListener(_showOfflineDms);
    WidgetsBinding.instance.addPostFrameCallback((_) => _showOfflineDms());
  }

  void _handleNotificationNav(Map<String, dynamic> payload) {
    if (!mounted) return;
    final type = (payload['type'] ?? '').toString();
    final fromId = payload['fromId'] is num ? (payload['fromId'] as num).toInt() : null;
    final eventId = int.tryParse('${payload['eventId'] ?? ''}');
    final buzzId = int.tryParse('${payload['buzzId'] ?? ''}');
    final liveId = '${payload['liveId'] ?? ''}';
    if (liveId.isNotEmpty) {
      _openLive(liveId);
    } else if (buzzId != null) {
      _pushScreen(PostDetailScreen(app: widget.app, postId: buzzId));
    } else if (eventId != null) {
      _pushScreen(EventScreen(app: widget.app, eventId: eventId));
    } else if (type == 'beam_buzz') {
      _pushScreen(BeamScreen(app: widget.app));
    } else if (type == 'announcement') {
      _pushScreen(AnnouncementsScreen(app: widget.app));
    } else if ((type == 'footprint' || type == 'follow' || type == 'friend_accept' || type == 'gift') && fromId != null && fromId > 0) {
      showUserProfileSheet(context, widget.app, fromId);
    } else {
      _pushScreen(NotificationsV2Screen(app: widget.app));
    }
  }

  Future<void> _openLive(String id) async {
    try {
      // Just opened from the notification: give the connection a few seconds to come up.
      var r = await widget.app.liveEmit('live:list');
      for (var i = 0; i < 5 && r['lives'] is! List; i++) {
        await Future<void>.delayed(const Duration(seconds: 2));
        r = await widget.app.liveEmit('live:list');
      }
      final found = ((r['lives'] as List?) ?? []).whereType<Map>().where((l) => '${l['id']}' == id);
      if (!mounted) return;
      if (found.isEmpty) {
        widget.app.showToast('That live has ended.');
      } else {
        await watchLive(context, widget.app, Map<String, dynamic>.from(found.first));
      }
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  void dispose() {
    widget.app.removeListener(_showOfflineDms);
    _navSub?.cancel();
    _chatPageCtrl?.dispose();
    _tabPageCtrl?.dispose();
    _stripCtrl.dispose();
    super.dispose();
  }

  void _pushScreen(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
  }

  void _showOfflineDms() {
    final list = widget.app.offlineDms;
    if (!mounted || list.isEmpty) return;
    widget.app.offlineDms = [];
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Messages while you were away'),
        content: SizedBox(
          width: double.maxFinite,
          child: ListView(
            shrinkWrap: true,
            children: [
              for (final m in list)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('@${m['from'] ?? 'someone'}', style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text(stickerText((m['content'] ?? '').toString()), maxLines: 3, overflow: TextOverflow.ellipsis),
                  trailing: TextButton(
                    onPressed: () {
                      Navigator.pop(ctx);
                      widget.app.openDmWith((m['senderId'] as num).toInt());
                    },
                    child: const Text('Open chat'),
                  ),
                ),
            ],
          ),
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
      ),
    );
  }

  /// The page the chat pager is being moved to by us; pages it passes on the way are not "picked".
  int? _pagerTarget;

  void _showChatPage(int target) {
    _pagerTarget = target;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final c = _chatPageCtrl;
      if (c == null || !c.hasClients || _pagerTarget != target) return;
      // Go straight to the chosen chat: sliding there flashes another open chat first.
      c.jumpToPage(target);
      if (_pagerTarget == target) _pagerTarget = null;
    });
  }

  void _syncChatController(List<OpenChatSession> openRooms, int activeIdx) {
    if (openRooms.isEmpty) {
      _chatPageCtrl?.dispose();
      _chatPageCtrl = null;
      _pagerTarget = null;
      return;
    }
    final target = activeIdx.clamp(0, openRooms.length - 1);
    if (_chatPageCtrl == null || !_chatPageCtrl!.hasClients) {
      // The chat pager is not on screen (user was on a tab). Start it on the
      // right page so it never flashes the previously open chat first.
      _chatPageCtrl?.dispose();
      _chatPageCtrl = PageController(initialPage: target, keepPage: false);
      _pagerTarget = null;
    } else if (_chatPageCtrl!.page?.round() != target && _pagerTarget != target) {
      _showChatPage(target);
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
        }

        // UNIFIED SHELL: Curved Header + Horizontal Pill Bar (Home|Friends|Chatrooms|Chats + Open Rooms) + Same Main Area
        final curTab = app.bottomTab;
        final hasUnreadChats = openRooms.any((r) => r.unread > 0);
        final inChatRoom = activeChat != null && _chatPageCtrl != null;

        return PopScope(
          canPop: false,
          onPopInvokedWithResult: (didPop, _) {
            if (didPop) return;
            if (inChatRoom || curTab != 0) {
              app.selectBottomTab(inChatRoom ? 2 : 0);
            } else {
              _confirmExit();
            }
          },
          child: Scaffold(
            backgroundColor: pal.bg,
            body: Stack(children: [
             Column(
              children: [
                AnnotatedRegion<SystemUiOverlayStyle>(
                  value: pal.isDark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
                  child: Container(
                  decoration: BoxDecoration(color: pal.card, border: Border(bottom: BorderSide(color: pal.border))),
                  padding: EdgeInsets.fromLTRB(14, MediaQuery.of(context).padding.top + 8, 14, 8),
                  child: Column(
                    children: [
                      if (inChatRoom)
                        Row(
                          children: [
                            _roundButton(pal, Icon(Icons.arrow_back_rounded, size: 20, color: pal.ink), () => app.selectBottomTab(2)),
                            const SizedBox(width: 6),
                            _roundButton(pal, MigIcon('menu', size: 20, color: pal.ink), () => openSideMenu(context, app)),
                            const SizedBox(width: 8),
                            Expanded(child: _roomStrip(app, openRooms, activeChat, pal, acc)),
                            const SizedBox(width: 6),
                            Badge(
                              isLabelVisible: app.unreadAlerts > 0,
                              label: Text(app.unreadAlerts > 99 ? '99+' : '${app.unreadAlerts}'),
                              child: _roundButton(pal, MigIcon('bell', size: 20, color: pal.ink), () => _pushScreen(NotificationsV2Screen(app: app))),
                            ),
                          ],
                        )
                      else
                        Row(
                          children: [
                            _roundButton(pal, MigIcon('menu', size: 21, color: pal.ink), () => openSideMenu(context, app)),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                const ['mig33', 'Friends', 'Rooms', 'Chats', 'Wallet', 'Me'][curTab],
                                style: TextStyle(fontFamily: 'SpaceGrotesk', fontVariations: const [FontVariation('wght', 700)], fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: -0.5, color: pal.ink),
                              ),
                            ),
                            Badge(
                              isLabelVisible: app.unreadAlerts > 0,
                              label: Text(app.unreadAlerts > 99 ? '99+' : '${app.unreadAlerts}'),
                              child: _roundButton(pal, MigIcon('bell', size: 21, color: pal.ink), () => _pushScreen(NotificationsV2Screen(app: app))),
                            ),
                          ],
                        ),
                      if (!inChatRoom && (curTab == 1 || curTab == 3)) ...[
                        const SizedBox(height: 8),
                        _segment(app, pal),
                      ],
                      if (!inChatRoom && openRooms.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        _roomStrip(app, openRooms, activeChat, pal, acc),
                      ],
                    ],
                  ),
                )),
                Expanded(
                  child: inChatRoom
                      ? NotificationListener<ScrollNotification>(
                          onNotification: (n) {
                            // Dragging right past the first open chat goes back to the Rooms list.
                            if (n.metrics.axis != Axis.horizontal) return false;
                            if (n is OverscrollNotification) {
                              _chatOverscroll += n.overscroll;
                            } else if (n is ScrollUpdateNotification) {
                              // Bouncing physics report a negative pixel offset instead of overscroll.
                              _chatOverscroll = n.metrics.pixels < n.metrics.minScrollExtent ? n.metrics.pixels - n.metrics.minScrollExtent : 0;
                            }
                            if (n is ScrollEndNotification) {
                              _chatOverscroll = 0;
                              _chatSwipeFired = false;
                            } else if (!_chatSwipeFired && _chatOverscroll < -70) {
                              _chatSwipeFired = true;
                              HapticFeedback.selectionClick();
                              app.selectBottomTab(2);
                            }
                            return false;
                          },
                          child: PageView.builder(
                          controller: _chatPageCtrl,
                          // Always draggable, so a single open chat can still be swiped back to Rooms.
                          physics: const AlwaysScrollableScrollPhysics(parent: PageScrollPhysics()),
                          itemCount: openRooms.length,
                          onPageChanged: (idx) {
                            if (_pagerTarget != null && idx != _pagerTarget) return;
                            if (idx >= 0 && idx < openRooms.length) {
                              final nextRoomId = openRooms[idx].room.id;
                              if (app.activeChatRoomId != nextRoomId) app.switchToChat(nextRoomId);
                            }
                          },
                          itemBuilder: (_, idx) {
                            final sess = openRooms[idx];
                            return ChatScreen(key: ValueKey('chat_${sess.room.id}'), app: app, session: sess);
                          },
                        ))
                      : NotificationListener<ScrollNotification>(
                          onNotification: (n) {
                            // Right swipe past the first page (Home) opens the side menu.
                            if (curTab != 0 || n.metrics.axis != Axis.horizontal) return false;
                            if (n is OverscrollNotification) {
                              _homeOverscroll += n.overscroll;
                            } else if (n is ScrollUpdateNotification) {
                              _homeOverscroll = n.metrics.pixels < n.metrics.minScrollExtent ? n.metrics.pixels - n.metrics.minScrollExtent : 0;
                            }
                            if (n is ScrollEndNotification) {
                              _homeOverscroll = 0;
                              _homeSwipeFired = false;
                            } else if (!_homeSwipeFired && _homeOverscroll < -50) {
                              _homeSwipeFired = true;
                              HapticFeedback.selectionClick();
                              openSideMenu(context, app);
                            }
                            return false;
                          },
                          child: _swipeTabs(app, curTab),
                        ),
                ),
              ],
            ),
             // Swipe in from the left edge to open the side bar from anywhere (chat included).
             Positioned(
               left: 0,
               top: 120,
               bottom: 90,
               width: 44,
               child: Listener(
                 behavior: HitTestBehavior.translucent,
                 onPointerDown: (e) => _edgeDragStart = e.position,
                 onPointerUp: (e) {
                   final s = _edgeDragStart;
                   _edgeDragStart = null;
                   if (s != null && e.position.dx - s.dx > 70 && (e.position.dy - s.dy).abs() < 60) openSideMenu(context, app);
                 },
                 onPointerCancel: (_) => _edgeDragStart = null,
               ),
             ),
            ]),
            bottomNavigationBar: inChatRoom ? null : _bottomBar(app, curTab, pal, acc, openRooms.isNotEmpty, hasUnreadChats),
          ),
        );
      },
    );
  }

  /// The main tabs as pages that follow the finger, like the open chats do; swipe anywhere on
  /// a tab to slide to the next or previous one. The bottom bar animates the same pager.
  Widget _swipeTabs(AppState app, int curTab) {
    final idx = _tabOrder.indexOf(curTab == 1 ? 3 : curTab).clamp(0, _tabOrder.length - 1);
    final ctrl = _tabPageCtrl ??= PageController(initialPage: idx);
    // Never pull the page back while a finger (or the settle animation) is still moving it.
    if (ctrl.hasClients && !ctrl.position.isScrollingNotifier.value) {
      final shown = (ctrl.page ?? idx.toDouble()).round();
      if (shown != idx) {
        // Changed from the bottom bar (or elsewhere): slide to it, or jump if it is far away.
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted || !ctrl.hasClients) return;
          if ((ctrl.page ?? idx.toDouble()).round() == idx) return;
          if ((shown - idx).abs() == 1) {
            ctrl.animateToPage(idx, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
          } else {
            ctrl.jumpToPage(idx);
          }
        });
      }
    }
    return NotificationListener<ScrollEndNotification>(
      // The tab is selected once the page has settled: doing it halfway rebuilt the whole
      // app in the middle of the swipe.
      onNotification: (n) {
        if (n.depth != 0 || !ctrl.hasClients) return false;
        final tab = _tabOrder[ctrl.page!.round()];
        final now = app.bottomTab;
        if (tab != now && !(tab == 3 && now == 1)) {
          HapticFeedback.selectionClick();
          app.selectBottomTab(tab);
        }
        return false;
      },
      child: PageView.builder(
        controller: ctrl,
        physics: const PageScrollPhysics(),
        // The next tab is ready before the finger reaches it.
        allowImplicitScrolling: true,
        itemCount: _tabOrder.length,
        itemBuilder: (_, i) {
          final tab = _tabOrder[i];
          final body = tab == 3 && curTab == 1 ? 1 : tab;
          return _KeptPage(key: ValueKey('tab_$body'), active: i == idx, builder: () => _tabBody(app, body));
        },
      ),
    );
  }

  Widget _tabBody(AppState app, int tab) {
    switch (tab) {
      case 1:
        return FriendsScreen(app: app, onOpenAlerts: () => _pushScreen(NotificationsV2Screen(app: app)));
      case 2:
        return RoomsScreen(app: app);
      case 3:
        return ChatsScreen(app: app);
      case 4:
        return WalletScreen(app: app);
      case 5:
        return MeScreen(app: app);
      default:
        return HubScreen(
          app: app,
          onOpenWorld: () => _pushScreen(LeaderboardsV2Screen(app: app)),
          onOpenAlerts: () => _pushScreen(NotificationsV2Screen(app: app)),
        );
    }
  }

  Widget _roundButton(MigPalette pal, Widget icon, VoidCallback onTap) => Material(
        color: pal.raised,
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: SizedBox(width: 40, height: 40, child: Center(child: icon)),
        ),
      );

  /// Friends lives inside the Chats section.
  Widget _segment(AppState app, MigPalette pal) => Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(14)),
        child: Row(
          children: [
            for (final s in const [(1, 'Friends'), (3, 'Chats')])
              Expanded(
                child: GestureDetector(
                  onTap: () => app.selectBottomTab(s.$1),
                  child: Container(
                    height: 32,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: app.bottomTab == s.$1 ? pal.card : Colors.transparent, borderRadius: BorderRadius.circular(11)),
                    child: Text(s.$2, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: app.bottomTab == s.$1 ? pal.ink : pal.muted)),
                  ),
                ),
              ),
          ],
        ),
      );

  // The open-room tabs scroll sideways; keep the active one in the middle.
  Widget _roomStrip(AppState app, List<OpenChatSession> openRooms, OpenChatSession? activeChat, MigPalette pal, MigAccent acc) {
    final activeId = activeChat?.room.id;
    if (activeId != null && activeId != _centeredRoomId) {
      _centeredRoomId = activeId;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final ctx = _pillKeys[activeId]?.currentContext;
        if (ctx != null && mounted) {
          Scrollable.ensureVisible(ctx, alignment: 0.5, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
        }
      });
    }
    _pillKeys.removeWhere((id, _) => !openRooms.any((s) => s.room.id == id));
    return SizedBox(
      height: 38,
      child: SingleChildScrollView(
        controller: _stripCtrl,
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            for (var i = 0; i < openRooms.length; i++)
              KeyedSubtree(
                key: _pillKeys.putIfAbsent(openRooms[i].room.id, () => GlobalKey()),
                child: _openRoomPill(app, openRooms[i], activeId == openRooms[i].room.id, pal, acc, i),
              ),
          ],
        ),
      ),
    );
  }

  Widget _bottomBar(AppState app, int tab, MigPalette pal, MigAccent acc, bool hasOpen, bool unread) {
    const items = [(0, 'home', 'Buzz Feed'), (2, 'rooms', 'Rooms'), (3, 'chats', 'Chats'), (4, 'wallet', 'Wallet'), (5, 'user', 'Me')];
    final selected = items.indexWhere((e) => e.$1 == (tab == 1 ? 3 : tab));
    return NavigationBar(
      height: 66,
      backgroundColor: pal.card,
      indicatorColor: acc.soft,
      selectedIndex: selected < 0 ? 0 : selected,
      onDestinationSelected: (i) {
        final t = items[i].$1;
        // Chats opens on Friends; keep the Friends|Chats choice when already inside that section.
        app.selectBottomTab(t == 3 && tab != 3 ? 1 : t);
      },
      destinations: [
        for (final e in items)
          NavigationDestination(
            icon: Badge(
              isLabelVisible: e.$1 == 3 && hasOpen,
              smallSize: 8,
              backgroundColor: unread ? const Color(0xFFEF4444) : const Color(0xFF22C55E),
              child: MigIcon(e.$2, size: 23, color: pal.muted),
            ),
            selectedIcon: MigIcon(e.$2, size: 23, color: acc.primary),
            label: e.$3,
          ),
      ],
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
        color: isCur ? null : pal.raised,
        gradient: isCur ? acc.gradient : null,
        borderRadius: BorderRadius.circular(999),
        border: isCur ? null : Border.all(color: pal.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          GestureDetector(
            onTap: () {
              if (_chatPageCtrl != null && _chatPageCtrl!.hasClients) _showChatPage(pageIdx);
              app.switchToChat(sess.room.id);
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
            onTap: () => confirmLeaveRoom(context, app, sess.room.id),
            child: Padding(
              padding: const EdgeInsets.only(left: 2, right: 8, top: 4, bottom: 4),
              child: Icon(Icons.close_rounded, size: 14, color: isCur ? Colors.white : pal.muted),
            ),
          ),
        ],
      ),
    );
  }
}

/// A tab that stays built after you swipe away, so coming back doesn't load it again.
/// While it is off screen it isn't rebuilt either.
class _KeptPage extends StatefulWidget {
  final bool active;
  final Widget Function() builder;
  const _KeptPage({super.key, required this.active, required this.builder});

  @override
  State<_KeptPage> createState() => _KeptPageState();
}

class _KeptPageState extends State<_KeptPage> with AutomaticKeepAliveClientMixin {
  Widget? _child;

  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (widget.active || _child == null) _child = widget.builder();
    return _child!;
  }
}
