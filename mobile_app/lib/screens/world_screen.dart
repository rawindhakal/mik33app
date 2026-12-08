import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';

/// migWorld: Discover People + Leaderboards (Levels, Games, Gifts).
class WorldScreen extends StatefulWidget {
  final AppState app;
  const WorldScreen({super.key, required this.app});

  @override
  State<WorldScreen> createState() => _WorldScreenState();
}

class _WorldScreenState extends State<WorldScreen> with SingleTickerProviderStateMixin {
  late TabController _tabs;
  bool _loading = true;
  List<MigUser> _nearby = [];
  List<Map<String, dynamic>> _leaders = [];
  List<Map<String, dynamic>> _activeBoard = [];
  List<Map<String, dynamic>> _gameBoard = [];
  List<Map<String, dynamic>> _giftSenders = [];
  List<Map<String, dynamic>> _giftReceivers = [];

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 4, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await Future.wait([
        widget.app.api.get('/users/discover/nearby'),
        widget.app.api.get('/users/board/leaderboard'),
        widget.app.api.get('/users/board/active'),
        widget.app.api.get('/users/board/games'),
        widget.app.api.get('/users/board/gifts'),
      ]);
      _nearby = ((res[0]['users'] as List?) ?? []).whereType<Map>().map((e) => MigUser.fromJson(Map<String, dynamic>.from(e))).toList();
      _leaders = ((res[1]['leaders'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _activeBoard = ((res[2]['leaders'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _gameBoard = ((res[3]['leaders'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _giftSenders = ((res[4]['senders'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _giftReceivers = ((res[4]['receivers'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('migWorld & Leaders'),
        bottom: TabBar(
          controller: _tabs,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          indicatorColor: MigColors.orangeTop,
          tabs: const [
            Tab(text: 'Discover'),
            Tab(text: 'Top Levels'),
            Tab(text: 'Most Active'),
            Tab(text: 'Games & Gifts'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabs,
              children: [
                _buildDiscover(),
                _buildLevels(),
                _buildActive(),
                _buildGamesAndGifts(),
              ],
            ),
    );
  }

  Widget _buildDiscover() {
    final pal = MigPalette.of(context);
    if (_nearby.isEmpty) {
      return Center(child: Text('No users to discover right now.', style: TextStyle(color: pal.muted)));
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        itemCount: _nearby.length,
        separatorBuilder: (_, _) => Divider(height: 1, color: pal.divider),
        itemBuilder: (_, i) {
          final u = _nearby[i];
          return Material(
            color: pal.card,
            child: ListTile(
              leading: MigAvatar(avatar: u.avatar, name: u.username, size: 42, activeFrame: u.activeFrame, isOnline: u.online),
              title: Row(
                children: [
                  RoleBadgeWidget(role: u.role),
                  const SizedBox(width: 6),
                  Text(u.username, style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: u.role))),
                ],
              ),
              subtitle: Text('Level ${u.level}${u.country.isNotEmpty ? ' · ${u.country}' : ''}', style: TextStyle(color: pal.muted)),
              trailing: ElevatedButton(
                onPressed: () {
                  Navigator.pop(context);
                  widget.app.openDmWith(u.id);
                },
                child: const Text('Chat'),
              ),
              onTap: () => showUserProfileSheet(context, widget.app, u.id),
            ),
          );
        },
      ),
    );
  }

  Widget _buildLevels() {
    final pal = MigPalette.of(context);
    if (_leaders.isEmpty) {
      return Center(child: Text('No players yet.', style: TextStyle(color: pal.muted)));
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        itemCount: _leaders.length,
        separatorBuilder: (_, _) => Divider(height: 1, color: pal.divider),
        itemBuilder: (_, i) {
          final m = _leaders[i];
          final u = MigUser.fromJson(m);
          final streak = (m['streak'] is num) ? (m['streak'] as num).toInt() : u.loginStreak;
          return Material(
            color: pal.card,
            child: ListTile(
              leading: CircleAvatar(
                backgroundColor: i < 3 ? MigColors.orange : pal.surfaceSoft,
                child: Text(
                  i < 3 ? ['🥇', '🥈', '🥉'][i] : '#${i + 1}',
                  style: TextStyle(fontWeight: FontWeight.w900, fontSize: i < 3 ? 16 : 12, color: i < 3 ? Colors.white : pal.brandText),
                ),
              ),
              title: Row(
                children: [
                  RoleBadgeWidget(role: u.role),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      '@${u.username}',
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: u.role)),
                    ),
                  ),
                ],
              ),
              subtitle: Text('${u.xp} XP${streak > 1 ? ' · 🔥 ${streak}d streak' : ''}', style: TextStyle(color: pal.muted)),
              trailing: Text('Lv.${u.level}', style: TextStyle(fontWeight: FontWeight.w900, color: pal.brandText)),
              onTap: () => showUserProfileSheet(context, widget.app, u.id),
            ),
          );
        },
      ),
    );
  }

  Widget _buildActive() {
    final pal = MigPalette.of(context);
    if (_activeBoard.isEmpty) {
      return Center(child: Text('No active chatters yet.', style: TextStyle(color: pal.muted)));
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        itemCount: _activeBoard.length,
        separatorBuilder: (_, _) => Divider(height: 1, color: pal.divider),
        itemBuilder: (_, i) {
          final m = _activeBoard[i];
          final u = MigUser.fromJson(m);
          final msgs = (m['messages'] is num) ? (m['messages'] as num).toInt() : 0;
          final streak = (m['streak'] is num) ? (m['streak'] as num).toInt() : u.loginStreak;
          return Material(
            color: pal.card,
            child: ListTile(
              leading: CircleAvatar(
                backgroundColor: i < 3 ? MigColors.brand : pal.surfaceSoft,
                child: Text(
                  i < 3 ? ['🥇', '🥈', '🥉'][i] : '#${i + 1}',
                  style: TextStyle(fontWeight: FontWeight.w900, fontSize: i < 3 ? 16 : 12, color: i < 3 ? Colors.white : pal.brandText),
                ),
              ),
              title: Row(
                children: [
                  RoleBadgeWidget(role: u.role),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      '@${u.username}',
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: u.role)),
                    ),
                  ),
                ],
              ),
              subtitle: Text('Level ${u.level}${streak > 0 ? ' · 🔥 ${streak}d streak' : ''}', style: TextStyle(color: pal.muted)),
              trailing: Text('💬 $msgs', style: TextStyle(fontWeight: FontWeight.w900, color: pal.brandText)),
              onTap: () => showUserProfileSheet(context, widget.app, u.id),
            ),
          );
        },
      ),
    );
  }

  Widget _buildGamesAndGifts() {
    final pal = MigPalette.of(context);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Text('🏆 Top Game Winners', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
          const SizedBox(height: 6),
          if (_gameBoard.isEmpty)
            Card(child: Padding(padding: const EdgeInsets.all(14), child: Text('No game winners yet.', style: TextStyle(color: pal.muted))))
          else
            ..._gameBoard.take(15).map((g) {
              final uid = (g['id'] is num) ? (g['id'] as num).toInt() : 0;
              return Card(
                margin: const EdgeInsets.only(bottom: 6),
                child: ListTile(
                  dense: true,
                  title: Text('@${g['username'] ?? ''}', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                  subtitle: Text('${g['games'] ?? 0} games · ${g['winRate'] ?? 0}% win rate', style: TextStyle(color: pal.muted)),
                  trailing: Text('🏆 ${g['wins'] ?? 0} wins', style: const TextStyle(fontWeight: FontWeight.w900, color: MigColors.online)),
                  onTap: uid > 0 ? () => showUserProfileSheet(context, widget.app, uid) : null,
                ),
              );
            }),
          const SizedBox(height: 14),
          Text('💝 Top Gift Senders', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
          const SizedBox(height: 6),
          if (_giftSenders.isEmpty)
            Card(child: Padding(padding: const EdgeInsets.all(14), child: Text('No gift senders yet.', style: TextStyle(color: pal.muted))))
          else
            ..._giftSenders.take(10).map((g) {
              final uid = (g['id'] is num) ? (g['id'] as num).toInt() : 0;
              return Card(
                margin: const EdgeInsets.only(bottom: 6),
                child: ListTile(
                  dense: true,
                  title: Text('@${g['username'] ?? ''}', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                  subtitle: Text('Level ${g['level'] ?? 1}', style: TextStyle(color: pal.muted)),
                  trailing: Text('🎁 ${g['cnt'] ?? 0} sent', style: const TextStyle(fontWeight: FontWeight.w800, color: MigColors.orange)),
                  onTap: uid > 0 ? () => showUserProfileSheet(context, widget.app, uid) : null,
                ),
              );
            }),
          const SizedBox(height: 14),
          Text('🏅 Top Gift Receivers', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
          const SizedBox(height: 6),
          if (_giftReceivers.isEmpty)
            Card(child: Padding(padding: const EdgeInsets.all(14), child: Text('No gift receivers yet.', style: TextStyle(color: pal.muted))))
          else
            ..._giftReceivers.take(10).map((g) {
              final uid = (g['id'] is num) ? (g['id'] as num).toInt() : 0;
              return Card(
                margin: const EdgeInsets.only(bottom: 6),
                child: ListTile(
                  dense: true,
                  title: Text('@${g['username'] ?? ''}', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                  subtitle: Text('Level ${g['level'] ?? 1}', style: TextStyle(color: pal.muted)),
                  trailing: Text('🎁 ${g['cnt'] ?? 0} received', style: const TextStyle(fontWeight: FontWeight.w800, color: MigColors.orange)),
                  onTap: uid > 0 ? () => showUserProfileSheet(context, widget.app, uid) : null,
                ),
              );
            }),
        ],
      ),
    );
  }
}

/// Fully interactive migAlerts Notifications screen.
class AlertsScreen extends StatefulWidget {
  final AppState app;
  const AlertsScreen({super.key, required this.app});

  @override
  State<AlertsScreen> createState() => _AlertsScreenState();
}

class _AlertsScreenState extends State<AlertsScreen> {
  String _filter = 'all';

  static const _filters = [
    ('all', 'All'),
    ('unread', 'Unread'),
    ('friends', 'Friends'),
    ('economy', 'Gifts & Coins'),
    ('activity', 'Activity'),
  ];

  @override
  void initState() {
    super.initState();
    widget.app.refreshAlerts();
  }

  bool _matches(MigAlert a) {
    switch (_filter) {
      case 'unread':
        return !a.isRead;
      case 'friends':
        return ['friend_request', 'friend_accept', 'dm'].contains(a.type);
      case 'economy':
        return ['gift', 'credit'].contains(a.type);
      case 'activity':
        return ['mention', 'footprint', 'buzz_like', 'level_up', 'system'].contains(a.type);
      default:
        return true;
    }
  }

  String _iconFor(MigAlert a) {
    final gi = a.body['giftIcon']?.toString();
    if (gi != null && gi.isNotEmpty) return gi;
    switch (a.type) {
      case 'friend_request':
        return '👋';
      case 'friend_accept':
        return '🤝';
      case 'gift':
        return '🎁';
      case 'credit':
        return '💳';
      case 'mention':
        return '💬';
      case 'dm':
        return '✉️';
      case 'footprint':
        return '👣';
      case 'buzz_like':
        return '❤️';
      case 'level_up':
        return '⭐';
      default:
        return '📣';
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Scaffold(
      backgroundColor: pal.bg,
      appBar: AppBar(
        title: const Text('migAlerts'),
        actions: [
          IconButton(
            tooltip: 'Mark all read',
            icon: const Icon(Icons.done_all_rounded),
            onPressed: () async {
              await widget.app.markAlertsRead();
              widget.app.showToast('All alerts marked read');
            },
          ),
          IconButton(
            tooltip: 'Clear read alerts',
            icon: const Icon(Icons.delete_sweep_rounded),
            onPressed: () async {
              await widget.app.clearAlerts(all: false);
              widget.app.showToast('Cleared read alerts');
            },
          ),
        ],
      ),
      body: AnimatedBuilder(
        animation: widget.app,
        builder: (_, _) {
          final all = widget.app.alerts;
          final list = all.where(_matches).toList();

          return Column(
            children: [
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                child: Row(
                  children: _filters.map((f) {
                    final selected = _filter == f.$1;
                    return Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text(f.$2, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: selected ? Colors.white : pal.ink)),
                        selected: selected,
                        selectedColor: MigColors.brand,
                        backgroundColor: pal.card,
                        side: BorderSide(color: selected ? MigColors.brand : pal.border),
                        onSelected: (_) => setState(() => _filter = f.$1),
                      ),
                    );
                  }).toList(),
                ),
              ),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: widget.app.refreshAlerts,
                  child: list.isEmpty
                      ? ListView(
                          children: [
                            const SizedBox(height: 80),
                            Center(
                              child: Text(
                                _filter == 'unread' ? 'All caught up — no unread alerts!' : 'No alerts yet.',
                                style: TextStyle(color: pal.muted, fontWeight: FontWeight.w600),
                              ),
                            ),
                          ],
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(12, 6, 12, 20),
                          itemCount: list.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final a = list[i];
                            final b = a.body;
                            final msg = (b['message'] ?? a.type).toString();
                            final fromId = (b['fromId'] is num) ? (b['fromId'] as num).toInt() : null;
                            final reqId = (b['reqId'] is num) ? (b['reqId'] as num).toInt() : null;
                            final roomId = (b['roomId'] is num) ? (b['roomId'] as num).toInt() : null;
                            final pending = b['pending'] == true;

                            return Dismissible(
                              key: ValueKey('alert_${a.id}'),
                              direction: DismissDirection.endToStart,
                              onDismissed: (_) => widget.app.deleteAlert(a.id),
                              background: Container(
                                alignment: Alignment.centerRight,
                                padding: const EdgeInsets.only(right: 18),
                                decoration: BoxDecoration(color: const Color(0xFFDC2626), borderRadius: BorderRadius.circular(14)),
                                child: const Icon(Icons.delete_outline_rounded, color: Colors.white),
                              ),
                              child: Material(
                                color: a.isRead ? pal.card : (pal.isDark ? const Color(0xFF1F2B42) : const Color(0xFFF0F9FF)),
                                borderRadius: BorderRadius.circular(14),
                                child: InkWell(
                                  borderRadius: BorderRadius.circular(14),
                                  onTap: () => widget.app.markAlertRead(a.id),
                                  child: Container(
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(14),
                                      border: Border.all(
                                        color: a.isRead ? pal.border : MigColors.brand.withValues(alpha: 0.45),
                                      ),
                                    ),
                                    child: Row(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Container(
                                          width: 38,
                                          height: 38,
                                          alignment: Alignment.center,
                                          decoration: BoxDecoration(
                                            color: MigColors.orange.withValues(alpha: 0.14),
                                            borderRadius: BorderRadius.circular(11),
                                          ),
                                          child: GiftIconWidget(
                                            icon: _iconFor(a),
                                            size: 24,
                                            baseUrl: widget.app.api.baseUrl,
                                          ),
                                        ),
                                        const SizedBox(width: 11),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(msg, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: pal.ink)),
                                              const SizedBox(height: 3),
                                              Row(
                                                children: [
                                                  Text(a.createdAt, style: TextStyle(fontSize: 11, color: pal.muted)),
                                                  if (!a.isRead) ...[
                                                    const SizedBox(width: 8),
                                                    const Text('● New', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: MigColors.brand)),
                                                  ],
                                                ],
                                              ),
                                              const SizedBox(height: 8),
                                              Wrap(
                                                spacing: 6,
                                                runSpacing: 6,
                                                children: [
                                                  if (a.type == 'friend_request' && pending && reqId != null) ...[
                                                    _actBtn('✓ Accept', MigColors.online, () async {
                                                      try {
                                                        await widget.app.api.post('/friends/accept', {'reqId': reqId});
                                                        await widget.app.markAlertRead(a.id);
                                                        await widget.app.refreshFriends();
                                                        await widget.app.refreshAlerts();
                                                        widget.app.showToast('Friend added 🤝');
                                                      } catch (e) {
                                                        widget.app.showToast(e.toString(), isError: true);
                                                      }
                                                    }),
                                                    if (fromId != null)
                                                      _actBtn('✕ Decline', pal.muted, () async {
                                                        try {
                                                          await widget.app.api.post('/friends/remove', {'userId': fromId});
                                                          await widget.app.markAlertRead(a.id);
                                                          await widget.app.refreshFriends();
                                                          await widget.app.refreshAlerts();
                                                          widget.app.showToast('Request declined');
                                                        } catch (e) {
                                                          widget.app.showToast(e.toString(), isError: true);
                                                        }
                                                      }, outlined: true, pal: pal),
                                                  ],
                                                  if ((a.type == 'friend_accept' || a.type == 'dm') && fromId != null)
                                                    _actBtn('💬 Message', MigColors.brand, () {
                                                      widget.app.markAlertRead(a.id);
                                                      Navigator.pop(context);
                                                      widget.app.openDmWith(fromId);
                                                    }),
                                                  if ((a.type == 'gift' || a.type == 'mention') && roomId != null)
                                                    _actBtn('💬 Open Room', MigColors.brand, () {
                                                      widget.app.markAlertRead(a.id);
                                                      Navigator.pop(context);
                                                      widget.app.openRoomById(roomId);
                                                    }),
                                                  if (a.type == 'credit' || a.type == 'level_up')
                                                    _actBtn(a.type == 'credit' ? '💳 Wallet' : '🏅 Profile', MigColors.brand, () {
                                                      widget.app.markAlertRead(a.id);
                                                      Navigator.pop(context);
                                                      widget.app.selectBottomTab(6);
                                                    }),
                                                  if (a.type == 'buzz_like')
                                                    _actBtn('⚡ Buzz', MigColors.orange, () {
                                                      widget.app.markAlertRead(a.id);
                                                      Navigator.pop(context);
                                                      widget.app.selectBottomTab(2);
                                                    }),
                                                  if (fromId != null)
                                                    _actBtn('👤 Profile', pal.brandText, () {
                                                      widget.app.markAlertRead(a.id);
                                                      showUserProfileSheet(context, widget.app, fromId);
                                                    }, outlined: true, pal: pal),
                                                ],
                                              ),
                                            ],
                                          ),
                                        ),
                                        IconButton(
                                          visualDensity: VisualDensity.compact,
                                          icon: Icon(Icons.close_rounded, size: 17, color: pal.muted),
                                          onPressed: () => widget.app.deleteAlert(a.id),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _actBtn(String label, Color color, VoidCallback onTap, {bool outlined = false, MigPalette? pal}) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: outlined ? (pal?.surfaceSoft ?? Colors.transparent) : color,
          borderRadius: BorderRadius.circular(999),
          border: outlined ? Border.all(color: pal?.border ?? color) : null,
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
            color: outlined ? (pal?.ink ?? color) : Colors.white,
          ),
        ),
      ),
    );
  }
}
