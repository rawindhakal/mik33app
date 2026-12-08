import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';

/// Friends Tab — exact layout from Screenshot 3 in mig33 theme:
/// Search bar, Mail / Groups / Find friends pills, ONLINE NOW strip, FRIENDS list with live @RoomName!
class FriendsScreen extends StatefulWidget {
  final AppState app;
  final VoidCallback onOpenAlerts;
  const FriendsScreen({super.key, required this.app, required this.onOpenAlerts});

  @override
  State<FriendsScreen> createState() => _FriendsScreenState();
}

class _FriendsScreenState extends State<FriendsScreen> {
  String _query = '';
  Map<int, String> _roomMap = {};

  @override
  void initState() {
    super.initState();
    _loadPresence();
  }

  Future<void> _loadPresence() async {
    try {
      final res = await widget.app.api.get('/community/friends-presence');
      final raw = (res['roomMap'] as Map?) ?? {};
      if (!mounted) return;
      setState(() {
        _roomMap = {
          for (final e in raw.entries)
            if (int.tryParse(e.key.toString()) != null && e.value is Map)
              int.parse(e.key.toString()): (e.value['roomName'] ?? '').toString(),
        };
      });
    } catch (_) {}
  }

  void _showFindFriendsSheet() {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final ctrl = TextEditingController();
    List<Map<String, dynamic>> results = [];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: pal.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SizedBox(
            height: 420,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Find Friends on mig33', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900, color: pal.ink)),
                const SizedBox(height: 10),
                TextField(
                  controller: ctrl,
                  autofocus: true,
                  decoration: const InputDecoration(hintText: 'Search by @username…', prefixIcon: Icon(Icons.search_rounded)),
                  onChanged: (v) async {
                    if (v.trim().isEmpty) {
                      setModal(() => results = []);
                      return;
                    }
                    try {
                      final res = await widget.app.api.get('/friends/search?q=${Uri.encodeComponent(v.trim())}');
                      setModal(() {
                        results = ((res['users'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
                      });
                    } catch (_) {}
                  },
                ),
                const SizedBox(height: 10),
                Expanded(
                  child: results.isEmpty
                      ? Center(child: Text('Type a username to search', style: TextStyle(color: pal.muted)))
                      : ListView.builder(
                          itemCount: results.length,
                          itemBuilder: (_, i) {
                            final u = results[i];
                            final rel = (u['relation'] ?? 'none').toString();
                            final uid = (u['id'] as num).toInt();
                            return ListTile(
                              leading: MigAvatar(avatar: u['avatar'] is Map ? Map<String, dynamic>.from(u['avatar']) : const {}, name: (u['username'] ?? '?').toString(), size: 38),
                              title: Text('@${u['username']}', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                              subtitle: Text('Level ${u['level'] ?? 1}', style: TextStyle(fontSize: 12, color: pal.muted)),
                              trailing: rel == 'friend'
                                  ? TextButton(onPressed: () { Navigator.pop(ctx); widget.app.openDmWith(uid); }, child: const Text('Chat'))
                                  : rel == 'pending'
                                      ? Text('Pending', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w700))
                                      : ElevatedButton(
                                          onPressed: () async {
                                            try {
                                              await widget.app.api.post('/friends/request', {'userId': uid});
                                              widget.app.showToast('Friend request sent!');
                                              setModal(() => u['relation'] = 'pending');
                                            } catch (e) {
                                              widget.app.showToast(e.toString(), isError: true);
                                            }
                                          },
                                          style: ElevatedButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white, shape: const StadiumBorder()),
                                          child: const Text('+ Add'),
                                        ),
                            );
                          },
                        ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    final term = _query.trim().toLowerCase();

    final sorted = [...app.friends]..sort((a, b) {
        if (a.online != b.online) return b.online ? 1 : -1;
        return a.username.toLowerCase().compareTo(b.username.toLowerCase());
      });
    final onlineNow = sorted.where((f) => f.online).toList();
    final filtered = sorted.where((f) {
      if (term.isEmpty) return true;
      final rm = _roomMap[f.id] ?? '';
      return f.username.toLowerCase().contains(term) || f.statusMessage.toLowerCase().contains(term) || rm.toLowerCase().contains(term);
    }).toList();
    final unreadMail = app.unreadAlerts + app.incomingRequests.length;

    return RefreshIndicator(
      onRefresh: () async {
        await app.refreshFriends();
        await _loadPresence();
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 30),
        children: [
          // Search pill
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
            child: TextField(
              onChanged: (v) => setState(() => _query = v),
              style: TextStyle(color: pal.ink, fontSize: 14),
              decoration: InputDecoration(
                icon: Icon(Icons.search_rounded, color: pal.muted, size: 20),
                hintText: 'Search friends and chats',
                hintStyle: TextStyle(color: pal.muted, fontSize: 14),
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                filled: false,
              ),
            ),
          ),
          const SizedBox(height: 10),

          // 3 Quick Pills: Mail [N] | Groups | Find friends
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _qPill(pal, '✉️', 'Mail', widget.onOpenAlerts, badge: unreadMail),
                const SizedBox(width: 8),
                _qPill(pal, '👥', 'Groups', () => app.selectBottomTab(2)),
                const SizedBox(width: 8),
                _qPill(pal, '👤+', 'Find friends', _showFindFriendsSheet),
              ],
            ),
          ),

          // Incoming requests if any
          if (app.incomingRequests.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text('FRIEND REQUESTS ${app.incomingRequests.length}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: pal.muted)),
            const SizedBox(height: 6),
            Container(
              decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
              child: Column(
                children: app.incomingRequests.map((r) {
                  final reqId = (r['reqId'] as num).toInt();
                  return ListTile(
                    leading: MigAvatar(avatar: r['avatar'] is Map ? Map<String, dynamic>.from(r['avatar']) : const {}, name: (r['username'] ?? '?').toString(), size: 40),
                    title: Text((r['username'] ?? '').toString(), style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                    subtitle: Text('Wants to be your friend', style: TextStyle(fontSize: 12, color: pal.muted)),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        ElevatedButton(
                          onPressed: () => app.respondFriendRequest(reqId, true),
                          style: ElevatedButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white, shape: const StadiumBorder(), padding: const EdgeInsets.symmetric(horizontal: 12), minimumSize: const Size(0, 32)),
                          child: const Text('Accept', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                        ),
                        IconButton(icon: Icon(Icons.close_rounded, color: pal.muted, size: 18), onPressed: () => app.respondFriendRequest(reqId, false)),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ),
          ],

          // ONLINE NOW horizontal avatar strip
          if (onlineNow.isNotEmpty) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                Text('ONLINE NOW ', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: pal.muted)),
                Text('${onlineNow.length}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFF16A34A))),
              ],
            ),
            const SizedBox(height: 8),
            SizedBox(
              height: 82,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: onlineNow.length,
                separatorBuilder: (_, _) => const SizedBox(width: 12),
                itemBuilder: (_, i) {
                  final f = onlineNow[i];
                  return GestureDetector(
                    onTap: () => app.openDmWith(f.id),
                    child: SizedBox(
                      width: 60,
                      child: Column(
                        children: [
                          MigAvatar(avatar: f.avatar, name: f.username, size: 52, activeFrame: f.activeFrame, presenceStatus: f.status, isOnline: true),
                          const SizedBox(height: 4),
                          Text(
                            f.username,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: f.role)),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],

          // FRIENDS N + New group
          const SizedBox(height: 12),
          Row(
            children: [
              Text('👥 FRIENDS ${filtered.length}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: pal.muted)),
              const Spacer(),
              GestureDetector(
                onTap: _showCreateGroupDialog,
                child: Text('+ New group', style: TextStyle(color: acc.primary, fontWeight: FontWeight.w800, fontSize: 13)),
              ),
            ],
          ),
          const SizedBox(height: 8),

          Container(
            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
            child: filtered.isEmpty
                ? Padding(padding: const EdgeInsets.all(22), child: Center(child: Text('No friends yet — tap Find friends above!', style: TextStyle(color: pal.muted))))
                : Column(
                    children: [
                      for (int i = 0; i < filtered.length; i++) ...[
                        if (i > 0) Divider(height: 1, color: pal.border),
                        ListTile(
                          onTap: () => app.openDmWith(filtered[i].id),
                          leading: GestureDetector(
                            onTap: () => showUserProfileSheet(context, app, filtered[i].id),
                            child: MigAvatar(
                              avatar: filtered[i].avatar,
                              name: filtered[i].username,
                              size: 44,
                              activeFrame: filtered[i].activeFrame,
                              presenceStatus: filtered[i].status,
                              isOnline: filtered[i].online,
                            ),
                          ),
                          title: Text(
                            filtered[i].username,
                            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: MigColors.usernameColor(role: filtered[i].role)),
                          ),
                          subtitle: Text(
                            (filtered[i].online && _roomMap.containsKey(filtered[i].id))
                                ? '@${_roomMap[filtered[i].id]}'
                                : (filtered[i].statusMessage.isNotEmpty ? filtered[i].statusMessage : 'No status'),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12.5,
                              color: (filtered[i].online && _roomMap.containsKey(filtered[i].id)) ? acc.dark : pal.muted,
                              fontWeight: (filtered[i].online && _roomMap.containsKey(filtered[i].id)) ? FontWeight.w700 : FontWeight.w500,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  void _showCreateGroupDialog() {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create New Group'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Group Name')),
            const SizedBox(height: 8),
            TextField(controller: descCtrl, decoration: const InputDecoration(labelText: 'Topic / Description')),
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
                  'icon': '👥',
                });
                if (ctx.mounted) Navigator.pop(ctx);
                if (res['room'] is Map) {
                  widget.app.openRoom(MigRoom.fromJson(Map<String, dynamic>.from(res['room'])));
                }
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

  Widget _qPill(MigPalette pal, String ic, String label, VoidCallback onTap, {int badge = 0}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(ic, style: const TextStyle(fontSize: 14)),
            const SizedBox(width: 6),
            Text(label, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: pal.ink)),
            if (badge > 0) ...[
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                decoration: BoxDecoration(color: const Color(0xFFEF4444), borderRadius: BorderRadius.circular(999)),
                child: Text(badge > 99 ? '99+' : '$badge', style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w900)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
