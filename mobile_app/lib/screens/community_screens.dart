import '../widgets/safety_sheets.dart';
import 'package:url_launcher/url_launcher.dart';
import 'discover_screen.dart';
import 'events_screen.dart';
import '../widgets/done_card.dart';
import '../widgets/beam_screen.dart';
import '../widgets/chat_strip.dart';
import '../widgets/emojis.dart';
import '../widgets/level_mascot.dart';
import 'package:flutter/material.dart';
import '../core/fx.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/notification_service.dart';
import '../core/theme.dart';
import '../core/version.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';
import 'me_screen.dart';
import 'store_screen.dart';
import '../widgets/entry_fx.dart';

/// Shared header for secondary screens.
class MigCurvedHeader extends StatelessWidget {
  final AppState app;
  final String title;
  final List<Widget> actions;
  final Widget? floatingBar;

  const MigCurvedHeader({
    super.key,
    required this.app,
    required this.title,
    this.actions = const [],
    this.floatingBar,
  });

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(color: pal.card, border: Border(bottom: BorderSide(color: pal.border))),
      padding: EdgeInsets.fromLTRB(12, MediaQuery.of(context).padding.top + 8, 12, 10),
      child: Column(
        children: [
          Row(
            children: [
              headerActionBtn(Icons.arrow_back_rounded, () => Navigator.of(context).pop(), padLeft: 0),
              if (title != 'Notifications') headerActionBtn(Icons.menu_rounded, () => openSideMenu(context, app)),
              const SizedBox(width: 10),
              Expanded(
                child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 18, fontWeight: FontWeight.w900)),
              ),
              ...actions,
              if (title != 'Notifications') ...shellActions(context, app, menu: false),
            ],
          ),
          if (floatingBar != null) ...[const SizedBox(height: 10), floatingBar!],
          ChatStrip(app: app),
        ],
      ),
    );
  }
}

Widget headerActionBtn(IconData icon, VoidCallback onTap, {double padLeft = 6}) {
  return Padding(
    padding: EdgeInsets.only(left: padLeft),
    child: Builder(
      builder: (context) {
        final pal = MigPalette.of(context);
        return Material(
          color: pal.raised,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: SizedBox(width: 36, height: 36, child: Icon(icon, color: pal.ink, size: 20)),
          ),
        );
      },
    ),
  );
}

/// Text button for a header (Read all, Clear): a rounded square, same as the web.
Widget headerTextBtn(String label, VoidCallback onTap, {bool danger = false, double padLeft = 6}) {
  return Padding(
    padding: EdgeInsets.only(left: padLeft),
    child: Builder(
      builder: (context) {
        final pal = MigPalette.of(context);
        return Material(
          color: pal.raised,
          borderRadius: BorderRadius.circular(12),
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: onTap,
            child: Container(
              height: 36,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              alignment: Alignment.center,
              child: Text(label, style: TextStyle(color: danger ? const Color(0xFFE5484D) : pal.ink, fontSize: 12.5, fontWeight: FontWeight.w800)),
            ),
          ),
        );
      },
    ),
  );
}

// ============================================================================
// 1. NOTIFICATIONS & NOTIFICATION SETTINGS (Screenshots 11, 12, 13)
// ============================================================================
class NotificationsV2Screen extends StatefulWidget {
  final AppState app;
  const NotificationsV2Screen({super.key, required this.app});

  @override
  State<NotificationsV2Screen> createState() => _NotificationsV2ScreenState();
}

class _NotificationsV2ScreenState extends State<NotificationsV2Screen> {
  String _filter = 'all';

  static const _filters = <(String, String, List<String>)>[
    ('all', 'All', []),
    ('likes', 'Likes', ['buzz_like']),
    ('comments', 'Comments', ['buzz_comment', 'mention', 'buzz_repost']),
    ('follows', 'Follows', ['follow', 'friend_request', 'friend_accept', 'footprint']),
    ('rewards', 'Rewards', ['gift', 'credit', 'level_up', 'achievement', 'tournament', 'event']),
    ('system', 'System', ['system', 'announcement']),
  ];
  static const _badges = <String, (String, Color)>{
    'follow': ('➕', Color(0xFF0EA5E9)),
    'friend_request': ('➕', Color(0xFF0EA5E9)),
    'friend_accept': ('🤝', Color(0xFF0EA5E9)),
    'footprint': ('👁', Color(0xFF14B8A6)),
    'buzz_like': ('❤️', Color(0xFFEF4444)),
    'buzz_comment': ('💬', Color(0xFF6366F1)),
    'buzz_repost': ('🔁', Color(0xFF10B981)),
    'mention': ('@', Color(0xFF8B5CF6)),
    'gift': ('🎁', Color(0xFFEC4899)),
    'dm': ('✉️', Color(0xFF0284C7)),
    'beam_buzz': ('⚡', Color(0xFF14B8A6)),
    'beam_accept': ('⚡', Color(0xFF14B8A6)),
    'credit': ('💳', Color(0xFFF59E0B)),
  };
  static const _icons = {'level_up': '🎉', 'achievement': '🏆', 'credit': '💳', 'announcement': '📣', 'tournament': '🏆', 'gift': '🎁', 'event': '🎟️'};
  static final _lead = RegExp(r'^[^\p{L}\p{N}@#"“]+', unicode: true);
  static final _mention = RegExp(r'@[A-Za-z0-9_]{2,24}');

  @override
  void initState() {
    super.initState();
    widget.app.refreshAlerts();
  }

  bool _matches(MigAlert a, String filter) {
    for (final f in _filters) {
      if (f.$1 == filter) return f.$3.isEmpty || f.$3.contains(a.type);
    }
    return true;
  }

  DateTime? _when(String raw) => DateTime.tryParse(raw.contains('T') ? raw : '${raw.replaceFirst(' ', 'T')}Z')?.toLocal();

  String _ago(String raw) {
    final t = _when(raw);
    if (t == null) return '';
    final d = DateTime.now().difference(t);
    if (d.inSeconds < 60) return 'Just now';
    if (d.inMinutes < 60) return '${d.inMinutes}m';
    if (d.inHours < 24) return '${d.inHours}h';
    if (d.inDays < 7) return '${d.inDays}d';
    return '${t.day}/${t.month}/${t.year}';
  }

  int? _int(Object? v) => v is num && v > 0 ? v.toInt() : null;

  /// "Ram and 12 others liked your post" instead of thirteen separate rows.
  List<_Note> _group(List<MigAlert> list) {
    final out = <_Note>[];
    final byKey = <String, _Note>{};
    for (final a in list) {
      final post = const ['buzz_like', 'buzz_comment', 'buzz_repost'].contains(a.type) && a.body['buzzId'] != null;
      final key = a.type == 'footprint' ? '${a.type}:${a.isRead}' : (post ? '${a.type}:${a.body['buzzId']}' : null);
      final name = (a.body['fromName'] ?? a.body['username'] ?? '').toString();
      final existing = key == null ? null : byKey[key];
      if (existing == null) {
        final n = _Note(a)..unread = !a.isRead;
        if (name.isNotEmpty) n.names.add(name);
        out.add(n);
        if (key != null) byKey[key] = n;
      } else {
        existing.ids.add(a.id);
        if (name.isNotEmpty && !existing.names.contains(name)) existing.names.add(name);
        if (!a.isRead) existing.unread = true;
      }
    }
    return out;
  }

  String _text(_Note n) {
    const verbs = {'footprint': 'visited your profile', 'buzz_like': 'liked your post', 'buzz_comment': 'commented on your post', 'buzz_repost': 'reposted your post'};
    if (n.names.length > 1 && verbs.containsKey(n.a.type)) {
      final rest = n.names.length - 2;
      final who = rest == 0 ? '@${n.names[0]} and @${n.names[1]}' : '@${n.names[0]}, @${n.names[1]} and $rest other${rest == 1 ? '' : 's'}';
      return '$who ${verbs[n.a.type]}';
    }
    final raw = (n.a.body['message'] ?? n.a.body['text'] ?? n.a.type).toString();
    final cut = raw.replaceFirst(_lead, '');
    return cut.isEmpty ? raw : cut;
  }

  /// @names in bold.
  List<InlineSpan> _spans(String text) {
    final out = <InlineSpan>[];
    var at = 0;
    for (final m in _mention.allMatches(text)) {
      if (m.start > at) out.add(TextSpan(text: text.substring(at, m.start)));
      out.add(TextSpan(text: m[0], style: const TextStyle(fontWeight: FontWeight.w900)));
      at = m.end;
    }
    if (at < text.length) out.add(TextSpan(text: text.substring(at)));
    return out;
  }

  void _seen(_Note n) {
    for (final id in n.ids) {
      widget.app.markAlertRead(id);
    }
  }

  /// Tapping a row goes to the thing it is about.
  void _open(_Note n) {
    _seen(n);
    final a = n.a;
    final fromId = _int(a.body['fromId']);
    final roomId = _int(a.body['roomId']);
    final buzzId = _int(a.body['buzzId']);
    final eventId = _int(a.body['eventId']);
    final nav = Navigator.of(context);
    if (eventId != null) {
      nav.push(MaterialPageRoute(builder: (_) => EventScreen(app: widget.app, eventId: eventId)));
    } else if (buzzId != null) {
      nav.push(MaterialPageRoute(builder: (_) => PostDetailScreen(app: widget.app, postId: buzzId)));
    } else if (a.type == 'announcement') {
      nav.push(MaterialPageRoute(builder: (_) => AnnouncementsScreen(app: widget.app)));
    } else if (a.type == 'beam_buzz') {
      nav.push(MaterialPageRoute(builder: (_) => BeamScreen(app: widget.app)));
    } else if ((a.type == 'dm' || a.type == 'beam_accept') && fromId != null) {
      nav.pop();
      widget.app.openDmWith(fromId);
    } else if (roomId != null) {
      nav.pop();
      widget.app.openRoomById(roomId);
    } else if (fromId != null) {
      showUserProfileSheet(context, widget.app, fromId);
    }
  }

  Future<void> _followBack(_Note n, int fromId) async {
    try {
      final friends = await widget.app.follow(fromId);
      _seen(n);
      widget.app.showToast(friends ? 'You are friends now 🎉' : 'Following');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Widget _row(_Note n, bool archived, MigPalette pal, MigAccent acc) {
    final a = n.a;
    final name = (a.body['fromName'] ?? a.body['username'] ?? '').toString();
    final fromId = _int(a.body['fromId']);
    final gift = a.body['giftIcon']?.toString() ?? '';
    final badge = _badges[a.type];
    final lead = (_lead.firstMatch((a.body['message'] ?? '').toString())?[0] ?? '').trim();
    final isFollow = const ['follow', 'friend_request', 'friend_accept'].contains(a.type) && fromId != null;
    var text = _text(n);
    var quote = '';
    final q = a.type == 'gift' ? RegExp(r':\s*"([^"]+)"').firstMatch(text) : null;
    if (q != null) {
      quote = q[1]!;
      text = text.replaceFirst(q[0]!, '');
    }

    Widget? action;
    if (archived) {
      action = TextButton(onPressed: () => widget.app.unarchiveAlert(a.id), child: const Text('Restore', style: TextStyle(fontWeight: FontWeight.w800)));
    } else if (isFollow) {
      action = a.body['followingBack'] == true
          ? Text('Following', style: TextStyle(color: pal.muted, fontSize: 12.5, fontWeight: FontWeight.w800))
          : FilledButton(
              style: FilledButton.styleFrom(backgroundColor: kActionColor, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8), minimumSize: Size.zero),
              onPressed: () => _followBack(n, fromId),
              child: const Text('Follow back', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800)),
            );
    } else if (a.type == 'gift' && gift.isNotEmpty) {
      action = GiftIconWidget(icon: gift, size: 34, baseUrl: widget.app.api.baseUrl);
    }

    final row = InkWell(
      onTap: () => _open(n),
      child: Container(
        color: n.unread && !archived ? acc.primary.withValues(alpha: 0.07) : null,
        padding: const EdgeInsets.fromLTRB(12, 11, 12, 11),
        child: Row(children: [
          GestureDetector(
            onTap: fromId == null
                ? null
                : () {
                    _seen(n);
                    showUserProfileSheet(context, widget.app, fromId);
                  },
            child: SizedBox(
              width: 46,
              height: 46,
              child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
                if (name.isNotEmpty)
                  MigAvatar(avatar: const {}, name: name, size: 44)
                else
                  Container(
                    width: 44,
                    height: 44,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: pal.surfaceSoft, shape: BoxShape.circle),
                    child: Text(_icons[a.type] ?? (lead.isNotEmpty ? lead : '🔔'), style: const TextStyle(fontSize: 21)),
                  ),
                if (name.isNotEmpty && badge != null)
                  Positioned(
                    right: -3,
                    bottom: -3,
                    child: Container(
                      width: 20,
                      height: 20,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: badge.$2, shape: BoxShape.circle, border: Border.all(color: pal.card, width: 2)),
                      child: Text(badge.$1, style: const TextStyle(fontSize: 9, height: 1, color: Colors.white, fontWeight: FontWeight.w900)),
                    ),
                  ),
              ]),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text.rich(
                TextSpan(style: TextStyle(fontSize: 14, height: 1.3, color: pal.ink, fontWeight: FontWeight.w500), children: withEmojis(_spans(text), size: 17)),
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
              ),
              if (quote.isNotEmpty) Text('“$quote”', style: TextStyle(fontSize: 13, fontStyle: FontStyle.italic, color: pal.muted)),
              const SizedBox(height: 2),
              Row(children: [
                Text(_ago(a.createdAt), style: TextStyle(fontSize: 12, color: pal.muted)),
                if (n.unread && !archived) Padding(padding: const EdgeInsets.only(left: 6), child: Icon(Icons.circle, size: 7, color: acc.primary)),
              ]),
            ]),
          ),
          if (action != null) Padding(padding: const EdgeInsets.only(left: 8), child: action),
        ]),
      ),
    );
    if (archived) return row;
    return Dismissible(
      key: ValueKey('alert_${a.id}'),
      direction: DismissDirection.endToStart,
      background: Container(color: const Color(0xFFF59E0B), alignment: Alignment.centerRight, padding: const EdgeInsets.only(right: 20), child: const Icon(Icons.archive_outlined, color: Colors.white)),
      onDismissed: (_) {
        for (final id in n.ids) {
          widget.app.archiveAlert(id);
        }
      },
      child: row,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: widget.app,
      builder: (_, _) {
        final app = widget.app;
        final pal = MigPalette.of(context);
        final acc = MigAccent.of(app.accentKey);
        final archived = _filter == 'archived';
        final shown = archived ? [for (final a in app.archivedAlerts) _Note(a)] : _group(app.alerts.where((a) => _matches(a, _filter)).toList());
        bool today(_Note n) => _when(n.a.createdAt)?.day == DateTime.now().day && DateTime.now().difference(_when(n.a.createdAt)!).inHours < 24;
        final sections = [
          ('New', shown.where((n) => !archived && n.unread).toList()),
          ('Today', shown.where((n) => (archived || !n.unread) && today(n)).toList()),
          ('Earlier', shown.where((n) => (archived || !n.unread) && !today(n)).toList()),
        ].where((s) => s.$2.isNotEmpty).toList();

        return Scaffold(
          backgroundColor: pal.bg,
          body: Column(children: [
            MigCurvedHeader(
              app: app,
              title: archived ? 'Archived' : 'Notifications',
              actions: [
                if (!archived && app.unreadAlerts > 0)
                  headerActionBtn(Icons.done_all_rounded, () async {
                    await app.markAlertsRead();
                    app.showToast('All marked as read');
                  }),
                PopupMenuButton<String>(
                  tooltip: 'More',
                  padding: EdgeInsets.zero,
                  icon: Container(width: 36, height: 36, decoration: BoxDecoration(color: pal.raised, shape: BoxShape.circle), child: Icon(Icons.more_horiz_rounded, color: pal.ink, size: 20)),
                  onSelected: (v) async {
                    if (v == 'settings') {
                      Navigator.of(context).push(MaterialPageRoute(builder: (_) => NotificationSettingsScreen(app: app)));
                    } else if (v == 'archived') {
                      setState(() => _filter = archived ? 'all' : 'archived');
                    } else {
                      await app.clearAlerts(all: false);
                      app.showToast('Cleared the ones you have read');
                    }
                  },
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: 'settings', child: Text('⚙️  Settings')),
                    PopupMenuItem(value: 'archived', child: Text(archived ? '📥  Back to notifications' : '📥  Archived')),
                    if (!archived && app.alerts.any((a) => a.isRead)) const PopupMenuItem(value: 'clear', child: Text('🗑  Clear read')),
                  ],
                ),
              ],
            ),
            if (!archived)
              SizedBox(
                height: 52,
                child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(12, 8, 12, 6), children: [
                  for (final f in _filters)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Builder(builder: (_) {
                        final on = _filter == f.$1;
                        final unread = f.$1 == 'all' ? 0 : app.alerts.where((a) => !a.isRead && f.$3.contains(a.type)).length;
                        return InkWell(
                          borderRadius: BorderRadius.circular(99),
                          onTap: () => setState(() => _filter = f.$1),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(color: on ? pal.ink : pal.card, borderRadius: BorderRadius.circular(99)),
                            child: Row(mainAxisSize: MainAxisSize.min, children: [
                              Text(f.$2, style: TextStyle(color: on ? pal.card : pal.muted, fontSize: 13, fontWeight: FontWeight.w800)),
                              if (unread > 0)
                                Container(
                                  margin: const EdgeInsets.only(left: 6),
                                  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                  decoration: BoxDecoration(color: kActionColor, borderRadius: BorderRadius.circular(9)),
                                  child: Text(unread > 99 ? '99+' : '$unread', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800)),
                                ),
                            ]),
                          ),
                        );
                      }),
                    ),
                ]),
              ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: app.refreshAlerts,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 24),
                  children: [
                    if (sections.isEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 100),
                        child: Column(children: [
                          Text(archived ? '📥' : '🔔', style: const TextStyle(fontSize: 42)),
                          const SizedBox(height: 10),
                          Text(archived ? 'Nothing archived' : 'You’re all caught up', style: TextStyle(color: pal.ink, fontSize: 15, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 4),
                          Text(archived ? 'Archived notifications are kept here.' : 'Likes, comments and new followers show up here.', style: TextStyle(color: pal.muted, fontSize: 12.5)),
                        ]),
                      ),
                    for (final (title, notes) in sections) ...[
                      Padding(padding: const EdgeInsets.fromLTRB(6, 12, 6, 6), child: Text(title, style: TextStyle(color: pal.muted, fontSize: 13, fontWeight: FontWeight.w800))),
                      Material(
                        color: pal.card,
                        borderRadius: BorderRadius.circular(18),
                        clipBehavior: Clip.antiAlias,
                        child: Column(children: [
                          for (var i = 0; i < notes.length; i++) ...[
                            if (i > 0) Divider(height: 1, color: pal.border),
                            _row(notes[i], archived, pal, acc),
                          ],
                        ]),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ]),
        );
      },
    );
  }
}

/// One row of the list: an alert, or several of the same kind shown as one.
class _Note {
  final MigAlert a;
  final List<int> ids;
  final List<String> names = [];
  bool unread;
  _Note(this.a)
      : ids = [a.id],
        unread = !a.isRead;
}

class NotificationSettingsScreen extends StatefulWidget {
  final AppState app;
  const NotificationSettingsScreen({super.key, required this.app});

  @override
  State<NotificationSettingsScreen> createState() => _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState extends State<NotificationSettingsScreen> {
  Map<String, dynamic> _prefs = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    await widget.app.refreshNotificationPrefs();
    _prefs = Map<String, dynamic>.from(widget.app.notificationPrefs);
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _toggle(String key, bool val) async {
    setState(() => _prefs[key] = val);
    await widget.app.updateNotificationPref(key, val);
  }

  Widget _row(MigPalette pal, MigAccent acc, String key, String icon, Color bg, String title, [String sub = '']) {
    final val = _prefs[key] != false;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      child: Row(
        children: [
          Container(
            width: 36,
            height: 36,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(11)),
            child: Text(icon, style: const TextStyle(fontSize: 17)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                if (sub.isNotEmpty) Text(sub, style: TextStyle(fontSize: 12, color: pal.muted)),
              ],
            ),
          ),
          Switch(
            value: val,
            activeTrackColor: acc.primary,
            onChanged: (v) => _toggle(key, v),
          ),
        ],
      ),
    );
  }

  Widget _group(MigPalette pal, List<Widget> rows) {
    return Container(
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
      child: Column(
        children: [
          for (int i = 0; i < rows.length; i++) ...[
            if (i > 0) Divider(height: 1, color: pal.border),
            rows[i],
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(app: widget.app, title: 'Notification Settings'),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.fromLTRB(14, 14, 14, 30),
                    children: [
                      _group(pal, [
                        _row(pal, acc, 'push_enabled', '🔔', const Color(0xFFE0F2FE), 'Push Notifications', 'Turn off to keep your phone quiet; this list still fills'),
                        ListTile(
                          onTap: () async {
                            await NotificationService.instance.showTestNotification();
                            widget.app.showToast('Test notification sent!');
                          },
                          leading: Container(
                            width: 36,
                            height: 36,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(11)),
                            child: const Text('🧪', style: TextStyle(fontSize: 17)),
                          ),
                          title: Text('Send Test Notification', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                          subtitle: Text('Verify sound & status-bar alerts on this device', style: TextStyle(fontSize: 12, color: pal.muted)),
                          trailing: Icon(Icons.send_rounded, size: 18, color: acc.primary),
                        ),
                      ]),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
                        child: Text('Choose what mivoo notifies you about. These apply to your account on every device.', style: TextStyle(fontSize: 12.5, color: pal.muted)),
                      ),
                      _secTitle('Gifts & coins', pal),
                      _group(pal, [_row(pal, acc, 'gifts_received', '🎁', const Color(0xFFFCE7F3), 'Gifts received')]),
                      _secTitle('Social', pal),
                      _group(pal, [
                        _row(pal, acc, 'new_followers', '👤', const Color(0xFFDBEAFE), 'New followers'),
                        _row(pal, acc, 'profile_visits', '👁', const Color(0xFFCCFBF1), 'Profile visits'),
                      ]),
                      _secTitle('Posts', pal),
                      _group(pal, [
                        _row(pal, acc, 'comment_like', '❤️', const Color(0xFFFEE2E2), 'Likes'),
                        _row(pal, acc, 'post_comments', '💬', const Color(0xFFDCFCE7), 'Comments'),
                        _row(pal, acc, 'live_started', '🔴', const Color(0xFFFEE2E2), 'Live video', 'When someone you follow goes live'),
                        _row(pal, acc, 'post_suggestions', '✨', const Color(0xFFFEF9C3), 'Posts you may like', 'Now and then, when you have been away'),
                        _row(pal, acc, 'post_reposts', '🔁', const Color(0xFFDCFCE7), 'Reposts'),
                        _row(pal, acc, 'mentions', '@', const Color(0xFFEDE9FE), 'Mentions'),
                      ]),
                      _secTitle('Achievements', pal),
                      _group(pal, [_row(pal, acc, 'achievements', '🏆', const Color(0xFFFEF9C3), 'Levels and achievements')]),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 14),
                        child: Text('Coins you receive and direct messages always come through. Those cannot be switched off.', style: TextStyle(fontSize: 12, color: pal.muted)),
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _secTitle(String t, MigPalette pal) => Padding(
        padding: const EdgeInsets.fromLTRB(6, 14, 6, 7),
        child: Text(t, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: pal.muted)),
      );
}

// ============================================================================
// 2. PEOPLES DIRECTORY (Screenshot 14)
// ============================================================================
class PeoplesScreen extends StatefulWidget {
  final AppState app;
  const PeoplesScreen({super.key, required this.app});

  @override
  State<PeoplesScreen> createState() => _PeoplesScreenState();
}

class _PeoplesScreenState extends State<PeoplesScreen> {
  Map<String, List<Map<String, dynamic>>> _lists = {};
  String _tab = 'mostActive';
  String _query = '';
  bool _loading = true;

  static const _tabs = [('mostActive', 'Most active'), ('onlineNow', 'Online'), ('newMembers', 'New'), ('team', 'Team')];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/community/peoples');
      _lists = {
        for (final k in ['mostActive', 'onlineNow', 'newMembers', 'staff', 'admins', 'moderators'])
          k: ((res[k] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList(),
      };
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  List<Map<String, dynamic>> _filtered(String key) => (_lists[key] ?? const [])
      .where((u) => (u['username'] ?? '').toString().toLowerCase().contains(_query))
      .toList();

  Widget _group(String title, List<Map<String, dynamic>> list, MigPalette pal, MigAccent acc) {
    if (list.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 14, 4, 8),
          child: Row(
            children: [
              Text(title, style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2),
                decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(999)),
                child: Text('${list.length}', style: TextStyle(color: acc.dark, fontSize: 12, fontWeight: FontWeight.w900)),
              ),
            ],
          ),
        ),
        Container(
          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
          child: Column(
            children: [
              for (int i = 0; i < list.length; i++) ...[
                if (i > 0) Divider(height: 1, color: pal.border),
                ListTile(
                  onTap: () => showUserProfileSheet(context, widget.app, (list[i]['id'] as num).toInt()),
                  leading: MigAvatar(
                    avatar: list[i]['avatar'] is Map ? Map<String, dynamic>.from(list[i]['avatar']) : const {},
                    name: (list[i]['username'] ?? 'u').toString(),
                    size: 44,
                    isOnline: list[i]['online'] == true,
                  ),
                  title: Row(
                    children: [
                      RoleBadgeWidget(role: (list[i]['role'] ?? 'user').toString()),
                      const SizedBox(width: 5),
                      Expanded(
                        child: Text(
                          (list[i]['username'] ?? '').toString(),
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 14.5,
                            color: MigColors.usernameColor(role: list[i]['role']?.toString(), username: '${list[i]['username']}'),
                          ),
                        ),
                      ),
                    ],
                  ),
                  subtitle: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [LevelMascot(level: (list[i]['level'] as num?)?.toInt() ?? 1, size: 18), const SizedBox(width: 4), Flexible(child: Text('Lv. ${list[i]['level'] ?? 1}${list[i]['score'] != null ? ' · ⚡ ${list[i]['score']} this week' : ''}${(list[i]['country'] ?? '').toString().isNotEmpty ? ' · ${list[i]['country']}' : ''}', style: TextStyle(fontSize: 12, color: pal.muted)))]),
                      if ((list[i]['statusMessage'] ?? '').toString().isNotEmpty)
                        Text(list[i]['statusMessage'].toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: pal.ink)),
                    ],
                  ),
                  trailing: IconButton(
                    // Opening a chat closes this page by itself (AppState.closePages).
                    onPressed: () => widget.app.openDmWith((list[i]['id'] as num).toInt()),
                    style: IconButton.styleFrom(backgroundColor: acc.soft),
                    icon: Icon(Icons.chat_bubble_outline_rounded, size: 18, color: acc.dark),
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(app: widget.app, title: 'Peoples'),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.fromLTRB(14, 6, 14, 30),
                    children: [
                      TextField(
                        onChanged: (v) => setState(() => _query = v.trim().toLowerCase()),
                        decoration: const InputDecoration(hintText: 'Find someone…', prefixIcon: Icon(Icons.search_rounded), isDense: true),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 7,
                        children: [
                          for (final t in _tabs)
                            ChoiceChip(
                              label: Text(t.$2, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: _tab == t.$1 ? Colors.white : pal.ink)),
                              selected: _tab == t.$1,
                              showCheckmark: false,
                              selectedColor: acc.primary,
                              backgroundColor: pal.card,
                              onSelected: (_) => setState(() => _tab = t.$1),
                            ),
                        ],
                      ),
                      if (_tab == 'team') ...[
                        _group('Staff', _filtered('staff'), pal, acc),
                        _group('Admins', _filtered('admins'), pal, acc),
                        _group('Moderators', _filtered('moderators'), pal, acc),
                      ] else
                        _group(_tabs.firstWhere((t) => t.$1 == _tab).$2, _filtered(_tab), pal, acc),
                      if (_tab != 'team' && _filtered(_tab).isEmpty)
                        Padding(
                          padding: const EdgeInsets.all(24),
                          child: Center(child: Text('Nobody here yet.', style: TextStyle(color: pal.muted))),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// 3. LEADERBOARDS & DETAIL PODIUM (Screenshots 15 & 16)
// ============================================================================
class LeaderboardsV2Screen extends StatefulWidget {
  final AppState app;
  const LeaderboardsV2Screen({super.key, required this.app});

  @override
  State<LeaderboardsV2Screen> createState() => _LeaderboardsV2ScreenState();
}

class _LeaderboardsV2ScreenState extends State<LeaderboardsV2Screen> {
  String _period = 'daily';
  String _catFilter = 'all';
  Map<String, dynamic> _boards = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await widget.app.api.get('/community/leaderboards?period=$_period');
      _boards = Map<String, dynamic>.from((res['boards'] as Map?) ?? {});
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  void _openDetail(String boardId) {
    final b = _boards[boardId];
    if (b is! Map) return;
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => LeaderboardDetailScreen(app: widget.app, board: Map<String, dynamic>.from(b), initialPeriod: _period),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final featured = (_boards['top_gift_senders'] is Map && (((_boards['top_gift_senders'] as Map)['items'] as List?)?.isNotEmpty ?? false))
        ? Map<String, dynamic>.from(_boards['top_gift_senders'])
        : (_boards['top_chatrooms'] is Map ? Map<String, dynamic>.from(_boards['top_chatrooms']) : null);

    Widget catRow(String key, String icon, Color bg) {
      final b = _boards[key];
      if (b is! Map) return const SizedBox.shrink();
      final items = (b['items'] as List?) ?? [];
      return ListTile(
        onTap: () => _openDetail(key),
        leading: Container(
          width: 38,
          height: 38,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(11)),
          child: Text(icon, style: const TextStyle(fontSize: 18)),
        ),
        title: Text((b['title'] ?? key).toString(), style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
        subtitle: Text(items.isEmpty ? 'No one yet' : '${items.length} ranked', style: TextStyle(fontSize: 12, color: pal.muted)),
        trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
      );
    }

    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(
            app: widget.app,
            title: 'Leaderboards',
            actions: [headerActionBtn(Icons.refresh_rounded, _load)],
            floatingBar: Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: pal.card,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: pal.border),
                boxShadow: const [BoxShadow(color: Color(0x18000000), blurRadius: 14, offset: Offset(0, 4))],
              ),
              child: Row(
                children: [('daily', 'Daily'), ('weekly', 'Weekly'), ('monthly', 'Monthly')].map((p) {
                  final active = _period == p.$1;
                  return Expanded(
                    child: GestureDetector(
                      onTap: () {
                        setState(() => _period = p.$1);
                        _load();
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        decoration: BoxDecoration(gradient: active ? acc.gradient : null, borderRadius: BorderRadius.circular(999)),
                        alignment: Alignment.center,
                        child: Text(p.$2, style: TextStyle(color: active ? Colors.white : pal.muted, fontWeight: FontWeight.w800, fontSize: 13)),
                      ),
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.fromLTRB(14, 10, 14, 30),
                    children: [
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [('all', '⊞ All'), ('gifts_rooms', 'Gifts & rooms'), ('games', 'Games'), ('levels', 'Levels')].map((f) {
                            final active = _catFilter == f.$1;
                            return Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: GestureDetector(
                                onTap: () => setState(() => _catFilter = f.$1),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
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
                      const SizedBox(height: 12),
                      if (featured != null)
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text((featured['title'] ?? 'Top').toString(), style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.ink)),
                                  ),
                                  GestureDetector(
                                    onTap: () => _openDetail(featured['id'].toString()),
                                    child: Text('See all ›', style: TextStyle(color: acc.primary, fontWeight: FontWeight.w800, fontSize: 13)),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 12),
                              _PodiumWidget(board: featured, app: widget.app, pal: pal, acc: acc),
                            ],
                          ),
                        ),
                      if (_catFilter == 'all' || _catFilter == 'gifts_rooms') ...[
                        const SizedBox(height: 14),
                        Text('Gifts & chatrooms', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: pal.ink)),
                        const SizedBox(height: 8),
                        Container(
                          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                          child: Column(
                            children: [
                              catRow('top_chatrooms', '🚪', const Color(0xFFE0F2FE)),
                              Divider(height: 1, color: pal.border),
                              catRow('top_gift_senders', '➤', const Color(0xFFEDE9FE)),
                              Divider(height: 1, color: pal.border),
                              catRow('top_gift_receivers', '🎁', const Color(0xFFE0F2FE)),
                            ],
                          ),
                        ),
                      ],
                      if (_catFilter == 'all' || _catFilter == 'games') ...[
                        const SizedBox(height: 14),
                        Text('Chatroom games', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: pal.ink)),
                        const SizedBox(height: 8),
                        Container(
                          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                          child: Column(
                            children: [
                              catRow('top_game_players', '🎮', const Color(0xFFEDE9FE)),
                              Divider(height: 1, color: pal.border),
                              catRow('top_game_winners', '🏆', const Color(0xFFEDE9FE)),
                              Divider(height: 1, color: pal.border),
                              catRow('top_royale', '⚔️', const Color(0xFFFEE2E2)),
                              Divider(height: 1, color: pal.border),
                              catRow('top_lowcard', '🃏', const Color(0xFFFEF3C7)),
                              Divider(height: 1, color: pal.border),
                              catRow('top_dice', '🎲', const Color(0xFFFEE2E2)),
                              Divider(height: 1, color: pal.border),
                              catRow('top_teenpatti', '👑', const Color(0xFFFFEDD5)),
                            ],
                          ),
                        ),
                      ],
                      if (_catFilter == 'all' || _catFilter == 'levels') ...[
                        const SizedBox(height: 14),
                        Text('Community Levels', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: pal.ink)),
                        const SizedBox(height: 8),
                        Container(
                          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                          child: catRow('top_levels', '⭐', const Color(0xFFDCFCE7)),
                        ),
                      ],
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

class _PodiumWidget extends StatelessWidget {
  final Map<String, dynamic> board;
  final AppState app;
  final MigPalette pal;
  final MigAccent acc;

  const _PodiumWidget({required this.board, required this.app, required this.pal, required this.acc});

  @override
  Widget build(BuildContext context) {
    final items = ((board['items'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    if (items.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Text('No rankings yet for this period', style: TextStyle(color: pal.muted)),
      );
    }
    final isRoom = board['isRoom'] == true;
    final slots = [items.length > 1 ? items[1] : null, items[0], items.length > 2 ? items[2] : null];
    const ranks = [2, 1, 3];
    const colors = [Color(0xFF94A3B8), Color(0xFFF59E0B), Color(0xFFD97706)];

    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: List.generate(3, (idx) {
        final it = slots[idx];
        final rk = ranks[idx];
        if (it == null) return const Expanded(child: SizedBox());
        return Expanded(
          child: GestureDetector(
            onTap: () {
              final id = (it['id'] as num?)?.toInt();
              if (id == null) return;
              if (isRoom) {
                Navigator.of(context).popUntil((r) => r.isFirst);
                app.openRoomById(id);
              } else {
                showUserProfileSheet(context, app, id);
              }
            },
            child: Column(
              children: [
                Text(rk == 1 ? '👑' : '', style: const TextStyle(fontSize: 18)),
                Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.bottomCenter,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(3),
                      decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: colors[idx], width: 3)),
                      child: isRoom
                          ? CircleAvatar(radius: rk == 1 ? 26 : 21, backgroundColor: acc.soft, child: Text((it['icon'] ?? '🚪').toString(), style: const TextStyle(fontSize: 22)))
                          : MigAvatar(
                              avatar: it['avatar'] is Map ? Map<String, dynamic>.from(it['avatar']) : const {},
                              name: (it['username'] ?? '?').toString(),
                              size: rk == 1 ? 52 : 42,
                            ),
                    ),
                    Positioned(
                      bottom: -8,
                      child: Container(
                        width: 20,
                        height: 20,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: colors[idx], shape: BoxShape.circle, border: Border.all(color: pal.card, width: 2)),
                        child: Text('$rk', style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w900)),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  (isRoom ? it['name'] : it['username'] ?? '').toString(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontWeight: FontWeight.w900, fontSize: 12.5, color: pal.ink),
                ),
                Text(
                  (it['scoreLabel'] ?? '${it['score']}').toString(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: acc.dark),
                ),
              ],
            ),
          ),
        );
      }),
    );
  }
}

class LeaderboardDetailScreen extends StatelessWidget {
  final AppState app;
  final Map<String, dynamic> board;
  final String initialPeriod;
  const LeaderboardDetailScreen({super.key, required this.app, required this.board, required this.initialPeriod});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    final items = ((board['items'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    final rest = items.length > 3 ? items.sublist(3) : <Map<String, dynamic>>[];
    final isRoom = board['isRoom'] == true;

    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(app: app, title: (board['title'] ?? 'Rankings').toString()),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 30),
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                  child: _PodiumWidget(board: board, app: app, pal: pal, acc: acc),
                ),
                const SizedBox(height: 14),
                Text('Rankings', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 8),
                Container(
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                  child: rest.isEmpty
                      ? Padding(padding: const EdgeInsets.all(20), child: Center(child: Text('Top 3 shown on podium above!', style: TextStyle(color: pal.muted))))
                      : Column(
                          children: [
                            for (int i = 0; i < rest.length; i++) ...[
                              if (i > 0) Divider(height: 1, color: pal.border),
                              ListTile(
                                leading: CircleAvatar(
                                  radius: 14,
                                  backgroundColor: acc.soft,
                                  child: Text('${rest[i]['rank'] ?? (i + 4)}', style: TextStyle(color: acc.dark, fontWeight: FontWeight.w900, fontSize: 12)),
                                ),
                                title: Text((isRoom ? rest[i]['name'] : rest[i]['username'] ?? '').toString(), style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                subtitle: Text(isRoom ? 'by @${rest[i]['ownerName'] ?? 'mivoo'}' : 'Level ${rest[i]['level'] ?? 1}', style: TextStyle(fontSize: 12, color: pal.muted)),
                                trailing: Text((rest[i]['scoreLabel'] ?? '${rest[i]['score']}').toString(), style: TextStyle(fontWeight: FontWeight.w900, fontSize: 13, color: pal.ink)),
                              ),
                            ],
                          ],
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

// ============================================================================
// 4. ANNOUNCEMENTS SCREEN (Live-updating from Admin Panel)
// ============================================================================
class AnnouncementsScreen extends StatefulWidget {
  final AppState app;
  const AnnouncementsScreen({super.key, required this.app});

  @override
  State<AnnouncementsScreen> createState() => _AnnouncementsScreenState();
}

class _AnnouncementsScreenState extends State<AnnouncementsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  int _lastRev = -1;

  @override
  void initState() {
    super.initState();
    _lastRev = widget.app.announcementsRevision;
    widget.app.addListener(_onAppChanged);
    _load();
  }

  @override
  void dispose() {
    widget.app.removeListener(_onAppChanged);
    super.dispose();
  }

  void _onAppChanged() {
    if (widget.app.announcementsRevision != _lastRev) {
      _lastRev = widget.app.announcementsRevision;
      _load();
    }
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/community/announcements');
      _items = ((res['announcements'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(
            app: widget.app,
            title: 'Announcements',
            actions: [headerActionBtn(Icons.refresh_rounded, _load)],
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _load,
                    child: _items.isEmpty
                        ? ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: [
                              const SizedBox(height: 120),
                              Center(child: Text('No announcements yet.', style: TextStyle(color: pal.muted, fontSize: 14))),
                            ],
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.fromLTRB(14, 14, 14, 30),
                            itemCount: _items.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 12),
                            itemBuilder: (_, i) {
                              final a = _items[i];
                              return Container(
                                padding: const EdgeInsets.all(15),
                                decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Container(
                                          width: 38,
                                          height: 38,
                                          alignment: Alignment.center,
                                          decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(11)),
                                          child: Text((a['icon'] ?? '📢').toString(), style: const TextStyle(fontSize: 18)),
                                        ),
                                        const SizedBox(width: 11),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text((a['title'] ?? '').toString(), style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14.5, color: pal.ink)),
                                              Text('Posted ${a['created_at'] ?? ''}', style: TextStyle(fontSize: 11.5, color: pal.muted)),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    Text((a['body'] ?? '').toString(), style: TextStyle(fontSize: 13.5, color: pal.ink, height: 1.5)),
                                  ],
                                ),
                              );
                            },
                          ),
                  ),
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// 6. SETTINGS SCREEN (Screenshots 19 & 20)
// ============================================================================
class SettingsV2Screen extends StatefulWidget {
  final AppState app;
  const SettingsV2Screen({super.key, required this.app});

  @override
  State<SettingsV2Screen> createState() => _SettingsV2ScreenState();
}

class _SettingsV2ScreenState extends State<SettingsV2Screen> {
  Map<String, dynamic> _priv = {};
  Map<String, dynamic> _sec = {};
  bool _hasPin = false;
  Map<String, dynamic> _silent = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/community/settings');
      _priv = Map<String, dynamic>.from((res['privacy'] as Map?) ?? {});
      _sec = Map<String, dynamic>.from((res['security'] as Map?) ?? {});
      _hasPin = res['hasTransferPin'] == true;
      _silent = Map<String, dynamic>.from((res['silentEntry'] as Map?) ?? {});
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _setPriv(String key, bool val) async {
    setState(() => _priv[key] = val);
    try {
      await widget.app.api.patch('/community/settings', {'privacy': {key: val}});
    } catch (_) {}
  }

  Future<void> _setSilent(bool val) async {
    setState(() => _silent['enabled'] = val);
    try {
      await widget.app.api.patch('/community/settings', {'silentEntry': val});
      widget.app.showToast(val ? 'Silent entry on' : 'Silent entry off');
    } catch (_) {
      if (mounted) setState(() => _silent['enabled'] = !val);
      widget.app.showToast('Could not change silent entry');
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: widget.app,
      builder: (_, _) {
        final pal = MigPalette.of(context);
        final acc = MigAccent.of(widget.app.accentKey);

        Widget sw(String k, String ic, Color bg, String t, String s) => Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(
                children: [
                  Container(width: 36, height: 36, alignment: Alignment.center, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(11)), child: Text(ic, style: const TextStyle(fontSize: 17))),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(t, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                      Text(s, style: TextStyle(fontSize: 12, color: pal.muted)),
                    ]),
                  ),
                  Switch(value: _priv[k] != false, activeTrackColor: acc.primary, onChanged: (v) => _setPriv(k, v)),
                ],
              ),
            );

        return Scaffold(
          backgroundColor: pal.bg,
          body: Column(
            children: [
              MigCurvedHeader(app: widget.app, title: 'Settings'),
              Expanded(
                child: _loading
                    ? const Center(child: CircularProgressIndicator())
                    : ListView(
                        padding: const EdgeInsets.fromLTRB(14, 14, 14, 34),
                        children: [
                          Container(
                            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                            child: Column(
                              children: [
                                ListTile(
                                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => NotificationSettingsScreen(app: widget.app))),
                                  leading: _icBox('🔔', const Color(0xFFDBEAFE)),
                                  title: Text('Notification Settings', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text('Manage push notifications', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                                ),
                              ],
                            ),
                          ),
                          _lbl('Privacy', pal),
                          Container(
                            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                            child: Column(
                              children: [
                                sw('messages_from_non_friends', '💬', const Color(0xFFDBEAFE), 'Messages from non-friends', "Let people who aren't your friend message you."),
                                Divider(height: 1, color: pal.border),
                                sw('tagging_from_coin_transfers', '🏷️', const Color(0xFFFEF3C7), 'Tagging from coin transfers', 'Allow mentors and friends to tag you with coins.'),
                                Divider(height: 1, color: pal.border),
                                sw('mentions_in_posts', '@', const Color(0xFFEDE9FE), 'Mentions in posts & comments', 'Allow anyone (not just friends) to @mention you.'),
                                Divider(height: 1, color: pal.border),
                                sw('find_by_phone', '📇', const Color(0xFFDCFCE7), 'Let people find me by my number', 'People who have your number in their contacts see your profile. Add it under Friends › From contacts.'),
                                sw('show_joined_chatrooms', '🚪', const Color(0xFFCCFBF1), 'Show joined chatrooms on profile', "Display rooms you're currently in on your profile."),
                              ],
                            ),
                          ),
                          if (_silent['allowed'] == true) ...[
                            _lbl('Chatroom presence', pal),
                            Container(
                              decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                              child: SwitchListTile(
                                value: _silent['enabled'] == true,
                                activeTrackColor: acc.primary,
                                title: Text('Silent entry', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                subtitle: Text('Enter and leave rooms without an announcement', style: TextStyle(fontSize: 12, color: pal.muted)),
                                onChanged: _setSilent,
                              ),
                            ),
                          ],
                          _lbl('Entry effect', pal),
                          EntryFxPicker(
                            app: widget.app,
                            onShop: () => Navigator.of(context).push<void>(MaterialPageRoute(
                              builder: (_) => Scaffold(appBar: AppBar(title: const Text('Store')), body: withChatStrip(widget.app, StoreScreen(app: widget.app, initialTab: 2))),
                            )),
                          ),
                          _lbl('Sound & vibration', pal),
                          Container(
                            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                            child: ListenableBuilder(
                              listenable: widget.app,
                              builder: (context, _) => Column(
                                children: [
                                  for (final item in [
                                    ('Game sounds', 'Cards, bets, your turn and wins', Fx.gameSounds, (bool v) => widget.app.setGaPref('sounds', v), 'win'),
                                    ('Notification sound', 'New messages and alerts', Fx.notifySound, (bool v) => widget.app.setFxPref('notify', v), 'notify'),
                                    ('Vibration', 'Buzz on game events and alerts', Fx.vibration, (bool v) => widget.app.setFxPref('vibrate', v), 'turn'),
                                  ])
                                    SwitchListTile(
                                      value: item.$3,
                                      title: Text(item.$1, style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                      subtitle: Text(item.$2, style: TextStyle(fontSize: 12, color: pal.muted)),
                                      onChanged: (v) async {
                                        await item.$4(v);
                                        if (v) Fx.play(item.$5);
                                      },
                                    ),
                                  SwitchListTile(
                                    value: widget.app.backgroundConnection,
                                    title: Text('Notifications while minimized', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                    subtitle: Text('Stay connected in the background so messages and alerts still arrive (shows a small ongoing notice)', style: TextStyle(fontSize: 12, color: pal.muted)),
                                    onChanged: (v) => widget.app.setBackgroundConnection(v),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          _lbl('Appearance', pal),
                          Container(
                            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text('Theme Color', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                                      const SizedBox(height: 12),
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: MigAccent.all.map((a) {
                                          final sel = widget.app.accentKey == a.key;
                                          return GestureDetector(
                                            onTap: () => widget.app.setAccentKey(a.key),
                                            child: Column(
                                              children: [
                                                Container(
                                                  padding: const EdgeInsets.all(3),
                                                  decoration: BoxDecoration(
                                                    shape: BoxShape.circle,
                                                    border: Border.all(color: sel ? a.primary : Colors.transparent, width: 2.5),
                                                  ),
                                                  child: CircleAvatar(radius: 16, backgroundColor: a.primary),
                                                ),
                                                const SizedBox(height: 4),
                                                Text(a.name, style: TextStyle(fontSize: 11.5, fontWeight: sel ? FontWeight.w900 : FontWeight.w600, color: sel ? pal.ink : pal.muted)),
                                              ],
                                            ),
                                          );
                                        }).toList(),
                                      ),
                                    ],
                                  ),
                                ),
                                Divider(height: 1, color: pal.border),
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text('Theme', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                                      const SizedBox(height: 8),
                                      SizedBox(
                                        width: double.infinity,
                                        child: SegmentedButton<ThemeMode>(
                                          showSelectedIcon: false,
                                          segments: const [
                                            ButtonSegment(value: ThemeMode.light, label: Text('☀️ Light')),
                                            ButtonSegment(value: ThemeMode.dark, label: Text('🌙 Night')),
                                            ButtonSegment(value: ThemeMode.system, label: Text('🔄 Auto')),
                                          ],
                                          selected: {widget.app.themeMode},
                                          onSelectionChanged: (v) => widget.app.setThemeMode(v.first),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Divider(height: 1, color: pal.border),
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text('Text size', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                                      const SizedBox(height: 8),
                                      SizedBox(
                                        width: double.infinity,
                                        child: SegmentedButton<double>(
                                          showSelectedIcon: false,
                                          segments: const [
                                            ButtonSegment(value: 0.9, label: Text('Small')),
                                            ButtonSegment(value: 1.0, label: Text('Normal')),
                                            ButtonSegment(value: 1.12, label: Text('Large')),
                                          ],
                                          selected: {widget.app.textScale <= 0.95 ? 0.9 : widget.app.textScale >= 1.06 ? 1.12 : 1.0},
                                          onSelectionChanged: (v) => widget.app.setTextScale(v.first),
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      SwitchListTile(
                                        contentPadding: EdgeInsets.zero,
                                        title: Text('Eye comfort', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                                        subtitle: Text('Warm, softer light for long chats', style: TextStyle(fontSize: 12, color: pal.muted)),
                                        value: widget.app.eyeComfort,
                                        onChanged: (v) => widget.app.setEyeComfort(v),
                                      ),
                                      SwitchListTile(
                                        contentPadding: EdgeInsets.zero,
                                        title: Text('Usage analytics', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                                        subtitle: Text('Screen, language, time zone and approximate city', style: TextStyle(fontSize: 12, color: pal.muted)),
                                        value: widget.app.analyticsAllowed,
                                        onChanged: (v) => widget.app.setAnalytics(v),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          _lbl('Security', pal),
                          Container(
                            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                            child: Column(
                              children: [
                                ListTile(
                                  leading: _icBox('🛡️', const Color(0xFFDCFCE7)),
                                  title: Text('Two-factor authentication', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text(_sec['two_factor_enabled'] == true ? 'Enabled' : 'Protect login with email or authenticator', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: _softPill(_sec['two_factor_enabled'] == true ? 'Disable' : 'Enable', acc, () async {
                                    final next = _sec['two_factor_enabled'] != true;
                                    setState(() => _sec['two_factor_enabled'] = next);
                                    await widget.app.api.patch('/community/settings', {'security': {'two_factor_enabled': next}});
                                  }),
                                ),
                                Divider(height: 1, color: pal.border),
                                ListTile(
                                  leading: _icBox('🔢', const Color(0xFFFEF3C7)),
                                  title: Text('MPIN', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text(_hasPin ? 'MPIN is set' : 'Protect coin transfers with a PIN', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: _softPill(_hasPin ? 'Change' : 'Set', acc, _showMpinDialog),
                                ),
                                Divider(height: 1, color: pal.border),
                                ListTile(
                                  leading: _icBox('❓', const Color(0xFFCCFBF1)),
                                  title: Text('Security Questions', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text(_sec['security_answer_set'] == true ? 'Security question is set' : 'Add a recovery question', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: _softPill(_sec['security_answer_set'] == true ? 'Change' : 'Set', acc, _showSecQuestionDialog),
                                ),
                                Divider(height: 1, color: pal.border),
                                ListTile(
                                  leading: _icBox('🔒', const Color(0xFFE0E7FF)),
                                  title: Text('Password', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text('Change your account password', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: _softPill('Change', acc, _showPasswordDialog),
                                ),
                              ],
                            ),
                          ),
                          _lbl('Safety & Legal', pal),
                          Container(
                            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                            child: Column(
                              children: [
                                ListTile(
                                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AccountSafetyScreen(app: widget.app))),
                                  leading: _icBox('📱', const Color(0xFFF1F5F9)),
                                  title: Text('Devices, reports and data', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text('Sign out other devices, see your reports, copy your data', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                                ),
                                Divider(height: 1, color: pal.border),
                                ListTile(
                                  onTap: _showBlockedDialog,
                                  leading: _icBox('🚫', const Color(0xFFFEE2E2)),
                                  title: Text('Blocked Users', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text('See and unblock the people you have blocked', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                                ),
                                Divider(height: 1, color: pal.border),
                                ListTile(
                                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => LegalDocScreen(app: widget.app, kind: 'terms'))),
                                  leading: _icBox('📄', const Color(0xFFF1F5F9)),
                                  title: Text('Terms of Use (EULA)', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text('Zero tolerance for objectionable content', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                                ),
                                Divider(height: 1, color: pal.border),
                                ListTile(
                                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => LegalDocScreen(app: widget.app, kind: 'privacy'))),
                                  leading: _icBox('🛡️', const Color(0xFFF1F5F9)),
                                  title: Text('Privacy Policy', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                                  subtitle: Text('How we handle your data', style: TextStyle(fontSize: 12, color: pal.muted)),
                                  trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                                ),
                              ],
                            ),
                          ),
                          _lbl('Account', pal),
                          Container(
                            padding: const EdgeInsets.all(15),
                            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(children: [_icBox('🗑️', const Color(0xFFFEE2E2)), const SizedBox(width: 10), const Text('Delete Account', style: TextStyle(color: Color(0xFFDC2626), fontWeight: FontWeight.w900, fontSize: 15))]),
                                const SizedBox(height: 10),
                                Text('Delete your mivoo account and your content. It is hidden straight away and erased for good 7 days later — logging back in during those 7 days cancels it.', style: TextStyle(fontSize: 12.5, color: pal.muted, height: 1.4)),
                                const SizedBox(height: 12),
                                SizedBox(
                                  width: double.infinity,
                                  child: TextButton(
                                    onPressed: _toggleDeleteAccount,
                                    style: TextButton.styleFrom(backgroundColor: const Color(0x1FEF4444), foregroundColor: const Color(0xFFDC2626), padding: const EdgeInsets.symmetric(vertical: 12)),
                                    child: Text(
                                      _sec['delete_requested_at'] != null ? '↩ Cancel scheduled deletion' : 'Delete my account',
                                      style: const TextStyle(fontWeight: FontWeight.w900),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
              ),
            ],
          ),
        );
      },
    );
  }

  void _showMpinDialog() {
    final pw = TextEditingController();
    final pin = TextEditingController();
    String? errTxt;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: Text(_hasPin ? 'Change MPIN' : 'Set MPIN'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: pw, obscureText: true, decoration: const InputDecoration(labelText: 'Account Password')),
              const SizedBox(height: 10),
              TextField(controller: pin, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'New 4–6 Digit MPIN')),
              if (errTxt != null) ...[
                const SizedBox(height: 6),
                Text(errTxt!, style: const TextStyle(color: Color(0xFFDC2626), fontSize: 12, fontWeight: FontWeight.w700)),
              ],
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                try {
                  await widget.app.api.post('/credits/pin', {'currentPassword': pw.text, 'pin': pin.text.trim()});
                  if (mounted) setState(() => _hasPin = true);
                  await widget.app.refreshMe();
                  if (ctx.mounted) Navigator.pop(ctx);
                } catch (e) {
                  setD(() => errTxt = e.toString());
                }
              },
              child: const Text('Save MPIN'),
            ),
          ],
        ),
      ),
    );
  }

  void _showSecQuestionDialog() {
    String q = 'What was the name of your first pet?';
    final ans = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: const Text('Security Question'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: q,
                isExpanded: true,
                items: const [
                  DropdownMenuItem(value: 'What was the name of your first pet?', child: Text('First pet name?')),
                  DropdownMenuItem(value: 'What city were you born in?', child: Text('City you were born in?')),
                  DropdownMenuItem(value: 'What was your first chatroom name?', child: Text('First chatroom name?')),
                ],
                onChanged: (v) => setD(() => q = v ?? q),
              ),
              const SizedBox(height: 10),
              TextField(controller: ans, decoration: const InputDecoration(labelText: 'Secret Answer')),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                if (ans.text.trim().length < 2) return;
                try {
                  await widget.app.api.patch('/community/settings', {
                    'security': {'security_question': q, 'security_answer_set': true},
                  });
                  if (mounted) setState(() => _sec['security_answer_set'] = true);
                  if (ctx.mounted) Navigator.pop(ctx);
                  widget.app.showToast('Security question saved!');
                } catch (e) {
                  widget.app.showToast(e.toString(), isError: true);
                }
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
  }

  void _showPasswordDialog() {
    final oldPw = TextEditingController();
    final newPw = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Change Password'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: oldPw, obscureText: true, decoration: const InputDecoration(labelText: 'Current Password')),
            const SizedBox(height: 10),
            TextField(controller: newPw, obscureText: true, decoration: const InputDecoration(labelText: 'New Password (min 6 chars)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              try {
                await widget.app.api.patch('/users/me/password', {'currentPassword': oldPw.text, 'newPassword': newPw.text});
                if (ctx.mounted) Navigator.pop(ctx);
                widget.app.showToast('Password updated!');
              } catch (e) {
                widget.app.showToast(e.toString(), isError: true);
              }
            },
            child: const Text('Update'),
          ),
        ],
      ),
    );
  }

  Future<void> _showBlockedDialog() async {
    try {
      final res = await widget.app.api.get('/community/blocks');
      final list = ((res['blocked'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      if (!mounted) return;
      showDialog(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setD) => AlertDialog(
            title: const Text('Blocked Users'),
            content: SizedBox(
              width: 300,
              child: list.isEmpty
                  ? const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Text('You have not blocked anyone.'))
                  : ListView.builder(
                      shrinkWrap: true,
                      itemCount: list.length,
                      itemBuilder: (_, i) {
                        final u = list[i];
                        final uid = (u['id'] as num).toInt();
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text('@${u['username']}', style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(userId: uid, username: '${u['username']}'))),
                          trailing: TextButton(
                            onPressed: () async {
                              await widget.app.api.delete('/community/blocks/$uid');
                              setD(() => list.removeAt(i));
                              widget.app.showToast('Unblocked @${u['username']}');
                            },
                            child: const Text('Unblock'),
                          ),
                        );
                      },
                    ),
            ),
            actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
          ),
        ),
      );
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _toggleDeleteAccount() async {
    if (_sec['delete_requested_at'] != null) {
      await widget.app.api.patch('/community/settings', {'security': {'delete_requested_at': null}});
      if (mounted) setState(() => _sec['delete_requested_at'] = null);
      widget.app.showToast('Account deletion cancelled');
      return;
    }
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Account?'),
        content: const Text('Your mivoo account will be erased after a waiting period of at least 7 days. Signing in again during that time cancels it.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFDC2626), foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Schedule Deletion'),
          ),
        ],
      ),
    );
    if (ok == true) {
      final now = DateTime.now().toIso8601String();
      await widget.app.api.patch('/community/settings', {'security': {'delete_requested_at': now}});
      if (mounted) setState(() => _sec['delete_requested_at'] = now);
    }
  }

  Widget _icBox(String ic, Color bg) => Container(width: 36, height: 36, alignment: Alignment.center, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(11)), child: Text(ic, style: const TextStyle(fontSize: 17)));
  Widget _lbl(String t, MigPalette pal) => Padding(padding: const EdgeInsets.fromLTRB(6, 14, 6, 7), child: Text(t, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: pal.muted)));
  Widget _softPill(String lbl, MigAccent acc, VoidCallback onTap) => TextButton(
        onPressed: onTap,
        style: TextButton.styleFrom(backgroundColor: acc.soft, foregroundColor: acc.dark, shape: const StadiumBorder(), padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6), minimumSize: Size.zero),
        child: Text(lbl, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
      );
}

// ============================================================================
// 7. HELP & SUPPORT SCREEN (Screenshot 21)
// ============================================================================
class HelpSupportScreen extends StatefulWidget {
  final AppState app;
  const HelpSupportScreen({super.key, required this.app});

  @override
  State<HelpSupportScreen> createState() => _HelpSupportScreenState();
}

class _HelpSupportScreenState extends State<HelpSupportScreen> {
  String _tab = 'help';
  String _q = '';

  static const _faqs = [
    ('🔒', "I can't log in", 'Check your lowercase username/email and password. Contact Staff in Peoples if you need a reset.'),
    ('🪙', "Coins didn't arrive", 'Pull to refresh your profile wallet — all credit grants sync live via Socket.IO.'),
    ('🧾', 'Gift or balance looks wrong', 'Check Credit History in Profile → Wallet. Bets deduct immediately when placed.'),
    ('⏱️', 'App is slow or frozen', 'Close extra inactive chatroom tabs or update to the latest mivoo Beta APK.'),
    ('🔄', 'Messages missing or late', 'Public chatrooms are ephemeral for speed; Private DMs keep full history.'),
    ('🛑', 'Someone is scamming or harassing me', 'Long-press any message or message a Staff/Admin from Peoples.'),
  ];

  static const _guides = [
    ('⚔️', 'Game Arena', 'Continuous 24/7 card showdown! Bet Red vs Blue or bonus hands (Jutt, Color, Run, Double Run, Tirel).'),
    ('🃏', 'LowCard', 'Type /lowcard <bet> in any room (min 20K in Big Game). Join with !j and draw with !d — lowest card drops!'),
    ('🎲', 'Dice', 'Type /dice <bet> to start. Players join (!j) and roll 2d6 (!r) — highest total wins the pot.'),
    ('👑', 'Teen Patti', 'Type /teenpatti <bet> for a 3-card poker showdown with See, Bet, Raise, Show & Pack controls.'),
    ('🏏', 'Cricket', 'Type /cricket <bet> for a 1-Over (6 balls) challenge. Use !bat to swing for 1–6 runs and dodge wickets!'),
    ('🐤', 'Flappy Run', 'Type /flappy <bet> (you set the bet, everyone joins at it), then tap to flap through the pipes. Highest score wins the pot!'),
  ];

  static const _cmds = [
    ('/gift @user <code|name>', 'Send a virtual gift to someone in the room'),
    ('/g all <code|name>', 'Gift Shower — send a gift to everyone in the room'),
    ('/lowcard <bet>', 'Start a LowCard game (!j join, !d draw)'),
    ('/dice <bet>', 'Start a Dice game (!j join, !r roll)'),
    ('/teenpatti <bet>', 'Start a Teen Patti 3-card showdown'),
    ('/cricket <bet>', 'Start a 1-Over Cricket match (!j join, !bat swing)'),
    ('/flappy <bet>', 'Start Flappy Run — everyone joins at your bet, highest score wins'),
    ('/royalebattle', 'Launch the 24/7 Game Arena'),
    ('/baccarat', 'Open a Speed Baccarat table (always open in the Baccarat room)'),
    ('/me <action>', 'Send a styled emote action line'),
    ('/kick / /mute / /lock', 'Room moderation commands for Room Admin & Mods'),
  ];

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final term = _q.trim().toLowerCase();

    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(
            app: widget.app,
            title: 'Help & Support',
            floatingBar: Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: pal.card,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: pal.border),
                boxShadow: const [BoxShadow(color: Color(0x18000000), blurRadius: 14, offset: Offset(0, 4))],
              ),
              child: Row(
                children: [('help', 'Help'), ('guides', 'Game guides'), ('commands', 'Commands')].map((t) {
                  final active = _tab == t.$1;
                  return Expanded(
                    child: GestureDetector(
                      onTap: () => setState(() => _tab = t.$1),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        decoration: BoxDecoration(gradient: active ? acc.gradient : null, borderRadius: BorderRadius.circular(999)),
                        alignment: Alignment.center,
                        child: Text(t.$2, style: TextStyle(color: active ? Colors.white : pal.muted, fontWeight: FontWeight.w800, fontSize: 12.5)),
                      ),
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 30),
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
                  child: TextField(
                    onChanged: (v) => setState(() => _q = v),
                    style: TextStyle(color: pal.ink),
                    decoration: InputDecoration(
                      icon: Icon(Icons.search_rounded, color: pal.muted, size: 20),
                      hintText: 'Search help and guides',
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      filled: false,
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                if (_tab == 'help') ...[
                  Text('How can we help?', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900, color: pal.ink)),
                  Text('Try a quick fix, browse a topic or get in touch.', style: TextStyle(fontSize: 13, color: pal.muted)),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => SupportScreen(app: widget.app))),
                    icon: const Icon(Icons.headset_mic_outlined),
                    label: const Text('Contact support'),
                  ),
                  TextButton(
                    onPressed: () => launchUrl(Uri.parse('${widget.app.api.baseUrl}/child-safety.html'), mode: LaunchMode.externalApplication),
                    child: const Text('Child safety standards'),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                    child: Column(
                      children: _faqs
                          .where((f) => term.isEmpty || f.$2.toLowerCase().contains(term) || f.$3.toLowerCase().contains(term))
                          .map((f) => ExpansionTile(
                                leading: Text(f.$1, style: const TextStyle(fontSize: 20)),
                                title: Text(f.$2, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: pal.ink)),
                                children: [Padding(padding: const EdgeInsets.fromLTRB(18, 0, 18, 14), child: Text(f.$3, style: TextStyle(fontSize: 13, color: pal.muted, height: 1.45)))],
                              ))
                          .toList(),
                    ),
                  ),
                ] else if (_tab == 'guides')
                  ..._guides.where((g) => term.isEmpty || g.$2.toLowerCase().contains(term) || g.$3.toLowerCase().contains(term)).map((g) => Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [Text(g.$1, style: const TextStyle(fontSize: 22)), const SizedBox(width: 8), Text(g.$2, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.ink))]),
                            const SizedBox(height: 6),
                            Text(g.$3, style: TextStyle(fontSize: 13, color: pal.muted, height: 1.45)),
                          ],
                        ),
                      ))
                else
                  Container(
                    decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                    child: Column(
                      children: _cmds
                          .where((c) => term.isEmpty || c.$1.toLowerCase().contains(term) || c.$2.toLowerCase().contains(term))
                          .map((c) => ListTile(
                                title: Text(c.$1, style: TextStyle(fontWeight: FontWeight.w900, color: acc.dark, fontSize: 13.5, fontFamily: 'JetBrainsMono')),
                                subtitle: Text(c.$2, style: TextStyle(fontSize: 12.5, color: pal.muted)),
                              ))
                          .toList(),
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

// ============================================================================
// 8. ABOUT SCREEN (Screenshot 22)
// ============================================================================
class AboutV2Screen extends StatelessWidget {
  final AppState app;
  const AboutV2Screen({super.key, required this.app});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(app: app, title: 'About'),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(14, 16, 14, 30),
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
                  decoration: BoxDecoration(gradient: acc.gradient, borderRadius: BorderRadius.circular(22)),
                  child: Column(
                    children: [
                      const MigLogoMark(scale: 1.15),
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
                        decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.22), borderRadius: BorderRadius.circular(999)),
                        child: const Text(
                          'Version ${AppVersion.version} (${AppVersion.buildNumber})',
                          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                  child: Text(
                    'mivoo is a social chat platform where you can connect with friends, join chatrooms, play games, send gifts, and much more.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 14, height: 1.5, color: pal.ink),
                  ),
                ),
                const SizedBox(height: 16),
                Padding(
                  padding: const EdgeInsets.only(left: 6, bottom: 7),
                  child: Text('Legal', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: pal.muted)),
                ),
                Container(
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Text('📄', style: TextStyle(fontSize: 20)),
                        title: Text('Terms of Use (EULA)', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                        trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => LegalDocScreen(app: app, kind: 'terms'))),
                      ),
                      Divider(height: 1, color: pal.border),
                      ListTile(
                        leading: const Text('🛡️', style: TextStyle(fontSize: 20)),
                        title: Text('Privacy Policy', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                        trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => LegalDocScreen(app: app, kind: 'privacy'))),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),
                Center(child: Text('2026 mivoo. All rights reserved.', style: TextStyle(fontSize: 12.5, color: pal.muted))),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// SEPARATE TERMS OF USE & PRIVACY POLICY WINDOW (Synced from Admin Panel)
// ============================================================================
class LegalDocScreen extends StatefulWidget {
  final AppState app;
  final String kind; // 'terms' | 'privacy'
  const LegalDocScreen({super.key, required this.app, required this.kind});

  @override
  State<LegalDocScreen> createState() => _LegalDocScreenState();
}

class _LegalDocScreenState extends State<LegalDocScreen> {
  bool _loading = true;
  String _text = '';
  String? _updatedAt;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/community/legal');
      if (!mounted) return;
      setState(() {
        _text = widget.kind == 'terms'
            ? (res['terms'] ?? '').toString()
            : (res['privacy'] ?? '').toString();
        _updatedAt = res['updatedAt']?.toString();
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _text = widget.kind == 'terms'
              ? 'mivoo has zero tolerance for harassment, scams, impersonation, hate speech, or illegal content. Accounts violating community rules may be muted or permanently suspended.'
              : 'mivoo stores only your account profile, private DM messages, virtual items, and preferences needed to operate chatrooms, games, and alerts. We never sell your personal data.';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final isTerms = widget.kind == 'terms';
    final title = isTerms ? 'Terms of Use (EULA)' : 'Privacy Policy';
    return Scaffold(
      backgroundColor: pal.bg,
      body: Column(
        children: [
          MigCurvedHeader(app: widget.app, title: title),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(14, 14, 14, 34),
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: pal.card,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: pal.border),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Text(isTerms ? '📜' : '🛡️', style: const TextStyle(fontSize: 22)),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: pal.ink)),
                                    if (_updatedAt != null && _updatedAt!.isNotEmpty)
                                      Text('Updated $_updatedAt', style: TextStyle(fontSize: 11.5, color: pal.muted)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          SelectableText(
                            _text,
                            style: TextStyle(fontSize: 14, height: 1.6, color: pal.ink),
                          ),
                        ],
                      ),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// CREDIT TRANSFER (DAILY LIMIT) + MANDATORY MPIN SAFETY SCREEN
// ============================================================================
class TransferCreditsScreen extends StatefulWidget {
  final AppState app;
  final String? prefillUsername;
  const TransferCreditsScreen({super.key, required this.app, this.prefillUsername});

  @override
  State<TransferCreditsScreen> createState() => _TransferCreditsScreenState();
}

class _TransferCreditsScreenState extends State<TransferCreditsScreen> {
  final _toCtrl = TextEditingController();
  final _amtCtrl = TextEditingController();
  final _pinCtrl = TextEditingController();
  final _setupPwCtrl = TextEditingController();
  final _setupPinCtrl = TextEditingController();

  bool _busy = false;
  bool _setupBusy = false;
  String? _statusMsg;
  bool _statusOk = false;
  String? _setupMsg;
  bool _setupOk = false;

  @override
  void initState() {
    super.initState();
    if (widget.prefillUsername != null && widget.prefillUsername!.isNotEmpty) {
      _toCtrl.text = widget.prefillUsername!.replaceFirst(RegExp(r'^@'), '');
    }
  }

  @override
  void dispose() {
    _toCtrl.dispose();
    _amtCtrl.dispose();
    _pinCtrl.dispose();
    _setupPwCtrl.dispose();
    _setupPinCtrl.dispose();
    super.dispose();
  }

  Future<void> _saveMpin() async {
    final pin = _setupPinCtrl.text.trim();
    if (!RegExp(r'^\d{4,6}$').hasMatch(pin)) {
      setState(() { _setupMsg = 'MPIN must be 4 to 6 digits.'; _setupOk = false; });
      return;
    }
    setState(() { _setupBusy = true; _setupMsg = null; });
    try {
      await widget.app.api.post('/credits/pin', {'currentPassword': _setupPwCtrl.text, 'pin': pin});
      await widget.app.refreshMe();
      if (mounted) {
        setState(() {
          _setupMsg = 'MPIN enabled! You can now transfer credits safely.';
          _setupOk = true;
          _setupPwCtrl.clear();
          _setupPinCtrl.clear();
        });
      }
    } catch (e) {
      if (mounted) setState(() { _setupMsg = e.toString(); _setupOk = false; });
    } finally {
      if (mounted) setState(() => _setupBusy = false);
    }
  }

  Future<void> _sendTransfer() async {
    final username = _toCtrl.text.trim().replaceFirst(RegExp(r'^@'), '');
    final amount = int.tryParse(_amtCtrl.text.trim()) ?? 0;
    final pin = _pinCtrl.text.trim();
    if (username.isEmpty) {
      setState(() { _statusMsg = 'Enter a recipient username.'; _statusOk = false; });
      return;
    }
    if (amount < 1) {
      setState(() { _statusMsg = 'Enter a positive amount.'; _statusOk = false; });
      return;
    }
    if (!RegExp(r'^\d{4,6}$').hasMatch(pin)) {
      setState(() { _statusMsg = 'Enter your 4–6 digit MPIN.'; _statusOk = false; });
      return;
    }
    setState(() { _busy = true; _statusMsg = null; });
    try {
      await widget.app.api.post('/credits/transfer', {
        'username': username,
        'amount': amount,
        'pin': pin,
      });
      await widget.app.refreshMe();
      if (mounted) {
        setState(() {
          _statusMsg = 'Sent $amount mivooCredit to @$username!';
          _statusOk = true;
          _amtCtrl.clear();
          _pinCtrl.clear();
        });
      }
    } catch (e) {
      if (mounted) setState(() { _statusMsg = e.toString(); _statusOk = false; });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: widget.app,
      builder: (_, _) {
        final pal = MigPalette.of(context);
        final acc = MigAccent.of(widget.app.accentKey);
        final u = widget.app.me;
        final hasPin = u?.hasTransferPin ?? false;
        final bal = u?.mikCredit ?? 0;

        return Scaffold(
          backgroundColor: pal.bg,
          body: Column(
            children: [
              MigCurvedHeader(app: widget.app, title: 'Transfer Credits'),
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 34),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Available Balance', style: TextStyle(fontSize: 12, color: pal.muted, fontWeight: FontWeight.w700)),
                                  const SizedBox(height: 2),
                                  Text('💳 $bal mivooCredit', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: pal.ink)),
                                  const SizedBox(height: 2),
                                  Text('Daily limit · MPIN protected · no cash value', style: TextStyle(fontSize: 11.5, color: pal.muted)),
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                              decoration: BoxDecoration(
                                color: hasPin ? const Color(0x2010B981) : const Color(0x20F59E0B),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                hasPin ? 'MPIN Active' : 'Set MPIN',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: hasPin ? const Color(0xFF059669) : const Color(0xFFB45309),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),

                      if (!hasPin) ...[
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: pal.card,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: const Color(0x66F59E0B)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              const Text('Set your 4–6 digit MPIN first', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14.5, color: Color(0xFFB45309))),
                              const SizedBox(height: 4),
                              Text('For your safety, all credit transfers require your MPIN.', style: TextStyle(fontSize: 12, color: pal.muted)),
                              const SizedBox(height: 10),
                              TextField(controller: _setupPwCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Account Password')),
                              const SizedBox(height: 8),
                              TextField(controller: _setupPinCtrl, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'Choose 4–6 Digit MPIN', counterText: '')),
                              if (_setupMsg != null) ...[
                                const SizedBox(height: 8),
                                Text(_setupMsg!, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _setupOk ? const Color(0xFF15803D) : const Color(0xFFDC2626))),
                              ],
                              const SizedBox(height: 10),
                              ElevatedButton(
                                onPressed: _setupBusy ? null : _saveMpin,
                                style: ElevatedButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white),
                                child: Text(_setupBusy ? 'Saving…' : 'Save MPIN'),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],

                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text('Send Credits', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: pal.ink)),
                            const SizedBox(height: 10),
                            TextField(controller: _toCtrl, decoration: const InputDecoration(labelText: 'Recipient Username')),
                            const SizedBox(height: 8),
                            TextField(controller: _amtCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Amount (No Limit)')),
                            const SizedBox(height: 8),
                            TextField(controller: _pinCtrl, obscureText: true, keyboardType: TextInputType.number, maxLength: 6, enabled: hasPin, decoration: const InputDecoration(labelText: '🔒 4–6 Digit MPIN', counterText: '')),
                            if (_statusMsg != null) ...[
                              const SizedBox(height: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                                decoration: BoxDecoration(
                                  color: _statusOk ? const Color(0x1A22C55E) : const Color(0x1AEF4444),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  _statusMsg!,
                                  style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: _statusOk ? const Color(0xFF15803D) : const Color(0xFFDC2626)),
                                ),
                              ),
                            ],
                            const SizedBox(height: 12),
                            ElevatedButton(
                              onPressed: (!hasPin || _busy) ? null : _sendTransfer,
                              style: ElevatedButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 13)),
                              child: Text(_busy ? 'Sending…' : 'Transfer Credits', style: const TextStyle(fontWeight: FontWeight.w800)),
                            ),
                          ],
                        ),
                      ),

                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
