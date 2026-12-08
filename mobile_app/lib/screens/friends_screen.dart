import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';

class FriendsScreen extends StatefulWidget {
  final AppState app;
  final VoidCallback onOpenAlerts;

  const FriendsScreen({
    super.key,
    required this.app,
    required this.onOpenAlerts,
  });

  @override
  State<FriendsScreen> createState() => _FriendsScreenState();
}

class _FriendsScreenState extends State<FriendsScreen> {
  bool _onlineExpanded = true;
  bool _offlineExpanded = true;

  void _editStatusDialog() {
    final u = widget.app.me!;
    final ctrl = TextEditingController(text: u.statusMessage);
    String picked = u.status;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: const Text('Status & Mood'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: ['online', 'away', 'busy', 'dnd'].map((st) {
                  final sel = picked == st;
                  return ChoiceChip(
                    selected: sel,
                    label: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 9,
                          height: 9,
                          decoration: BoxDecoration(
                            color: MigColors.presenceColor(st),
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(st.toUpperCase(), style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                      ],
                    ),
                    onSelected: (_) => setS(() => picked = st),
                  );
                }).toList(),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: ctrl,
                maxLength: 80,
                decoration: const InputDecoration(
                  labelText: 'Status message',
                  hintText: 'What are you up to?',
                ),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                try {
                  await widget.app.api.patch('/users/me/status', {
                    'status': picked,
                    'statusMessage': ctrl.text.trim(),
                  });
                  await widget.app.refreshMe();
                  if (ctx.mounted) Navigator.pop(ctx);
                } catch (e) {
                  widget.app.showToast(e.toString(), isError: true);
                }
              },
              child: const Text('Update'),
            ),
          ],
        ),
      ),
    );
  }

  void _showAddFriendSheet() {
    final ctrl = TextEditingController();
    List<MigUser> results = [];
    bool searching = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('Add Friend', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: ctrl,
                      decoration: const InputDecoration(
                        hintText: 'Search username...',
                        prefixIcon: Icon(Icons.search_rounded),
                      ),
                      onSubmitted: (_) async {
                        final q = ctrl.text.trim();
                        if (q.isEmpty) return;
                        setS(() => searching = true);
                        try {
                          final res = await widget.app.api.get('/friends/search?q=${Uri.encodeComponent(q)}');
                          results = ((res['users'] as List?) ?? [])
                              .whereType<Map>()
                              .map((e) => MigUser.fromJson(Map<String, dynamic>.from(e)))
                              .toList();
                        } catch (e) {
                          widget.app.showToast(e.toString(), isError: true);
                        }
                        setS(() => searching = false);
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  MigGlossyButton(
                    label: 'Find',
                    cyan: true,
                    loading: searching,
                    onPressed: () async {
                      final q = ctrl.text.trim();
                      if (q.isEmpty) return;
                      setS(() => searching = true);
                      try {
                        final res = await widget.app.api.get('/friends/search?q=${Uri.encodeComponent(q)}');
                        results = ((res['users'] as List?) ?? [])
                            .whereType<Map>()
                            .map((e) => MigUser.fromJson(Map<String, dynamic>.from(e)))
                            .toList();
                      } catch (e) {
                        widget.app.showToast(e.toString(), isError: true);
                      }
                      setS(() => searching = false);
                    },
                  ),
                ],
              ),
              const SizedBox(height: 12),
              if (results.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  child: Text('Type a mig33 username to find friends.', textAlign: TextAlign.center, style: TextStyle(color: MigPalette.of(ctx).muted)),
                )
              else
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 280),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: results.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (_, i) {
                      final u = results[i];
                      return ListTile(
                        leading: MigAvatar(avatar: u.avatar, name: u.username, size: 38, activeFrame: u.activeFrame),
                        title: Row(
                          children: [
                            RoleBadgeWidget(role: u.role, isBot: u.isBot),
                            const SizedBox(width: 5),
                            Text(u.username, style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: u.role))),
                          ],
                        ),
                        subtitle: Text('Level ${u.level}'),
                        trailing: ElevatedButton(
                          onPressed: () async {
                            try {
                              await widget.app.api.post('/friends/request', {'userId': u.id});
                              widget.app.showToast('Friend request sent to @${u.username}');
                              await widget.app.refreshFriends();
                            } catch (e) {
                              widget.app.showToast(e.toString(), isError: true);
                            }
                          },
                          child: const Text('Add'),
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final u = widget.app.me!;
    final onlineFriends = widget.app.friends.where((f) => f.online).toList();
    final offlineFriends = widget.app.friends.where((f) => !f.online).toList();

    return Container(
      color: pal.bg,
      child: RefreshIndicator(
        onRefresh: () async {
          await widget.app.refreshMe();
          await widget.app.refreshFriends();
          await widget.app.refreshAlerts();
        },
        child: ListView(
          children: [
          // Classic mig33 Vivid Orange User Banner (Image 2 style)
          Container(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [MigColors.orangeTop, MigColors.orangeBottom],
              ),
            ),
            child: Row(
              children: [
                GestureDetector(
                  onTap: () => widget.app.selectBottomTab(6),
                  child: Container(
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(11),
                    ),
                    child: MigAvatar(
                      avatar: u.avatar,
                      name: u.username,
                      size: 48,
                      activeFrame: u.activeFrame,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: GestureDetector(
                    onTap: _editStatusDialog,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 11,
                              height: 11,
                              decoration: BoxDecoration(
                                color: MigColors.presenceColor(u.status),
                                shape: BoxShape.circle,
                                border: Border.all(color: Colors.white, width: 1.5),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                u.username,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800),
                              ),
                            ),
                            const SizedBox(width: 5),
                            RoleBadgeWidget(role: u.role),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          u.statusMessage.isNotEmpty ? u.statusMessage : '<Tap to set your status...>',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.92),
                            fontSize: 12.5,
                            fontStyle: u.statusMessage.isEmpty ? FontStyle.italic : FontStyle.normal,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                GestureDetector(
                  onTap: () => widget.app.selectBottomTab(6),
                  child: MigEggBadge(level: u.level),
                ),
              ],
            ),
          ),

          // Quick action rows (migAlerts + Add Friend)
          Material(
            color: pal.card,
            child: Column(
              children: [
                ListTile(
                  dense: true,
                  leading: Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: MigColors.orange,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: const Icon(Icons.priority_high_rounded, color: Colors.white, size: 18),
                  ),
                  title: Text(
                    'migAlerts (${widget.app.unreadAlerts})',
                    style: TextStyle(
                      color: pal.isDark ? MigColors.orangeTop : MigColors.orangeBottom,
                      fontWeight: FontWeight.w800,
                      fontSize: 14.5,
                    ),
                  ),
                  trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
                  onTap: widget.onOpenAlerts,
                ),
                Divider(height: 1, color: pal.border),
                ListTile(
                  dense: true,
                  leading: Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: MigColors.brand,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: const Icon(Icons.person_add_rounded, color: Colors.white, size: 17),
                  ),
                  title: Text(
                    'Add Friend',
                    style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 14.5),
                  ),
                  trailing: const Icon(Icons.search_rounded, color: MigColors.brand),
                  onTap: _showAddFriendSheet,
                ),
              ],
            ),
          ),

          // Pending incoming friend requests
          if (widget.app.incomingRequests.isNotEmpty) ...[
            _sectionHeader('Friend Requests (${widget.app.incomingRequests.length})', true, () {}),
            ...widget.app.incomingRequests.map((req) {
              final rid = (req['id'] is num) ? (req['id'] as num).toInt() : 0;
              final uname = (req['username'] ?? '').toString();
              return Material(
                color: const Color(0xFFFFFBEB),
                child: Column(
                  children: [
                    ListTile(
                      dense: true,
                      title: Text('@$uname wants to be your friend', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          TextButton(
                            onPressed: () async {
                              await widget.app.api.post('/friends/remove', {'userId': rid});
                              await widget.app.refreshFriends();
                            },
                            child: Text('Decline', style: TextStyle(color: pal.muted)),
                          ),
                          ElevatedButton(
                            style: ElevatedButton.styleFrom(backgroundColor: MigColors.online, foregroundColor: Colors.white),
                            onPressed: () async {
                              await widget.app.api.post('/friends/accept', {'userId': rid});
                              widget.app.showToast('You are now friends with @$uname');
                              await widget.app.refreshFriends();
                            },
                            child: const Text('Accept'),
                          ),
                        ],
                      ),
                    ),
                    const Divider(height: 1),
                  ],
                ),
              );
            }),
          ],

          // Online Friends collapsible group
          _sectionHeader(
            'Online Friends (${onlineFriends.length}/${widget.app.friends.length})',
            _onlineExpanded,
            () => setState(() => _onlineExpanded = !_onlineExpanded),
          ),
          if (_onlineExpanded)
            if (onlineFriends.isEmpty)
              Material(
                color: pal.card,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text('No friends online right now.', style: TextStyle(color: pal.muted, fontSize: 13)),
                ),
              )
            else
              ...onlineFriends.map((f) => _friendRow(f, pal)),

          // Offline Friends collapsible group
          _sectionHeader(
            'Offline (${offlineFriends.length})',
            _offlineExpanded,
            () => setState(() => _offlineExpanded = !_offlineExpanded),
          ),
          if (_offlineExpanded)
            if (offlineFriends.isEmpty)
              Material(
                color: pal.card,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text('No offline friends.', style: TextStyle(color: pal.muted, fontSize: 13)),
                ),
              )
            else
              ...offlineFriends.map((f) => _friendRow(f, pal)),
        ],
      ),
      ),
    );
  }

  Widget _sectionHeader(String title, bool expanded, VoidCallback onTap) {
    final pal = MigPalette.of(context);
    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          gradient: pal.isDark
              ? const LinearGradient(colors: [Color(0xFF202A3D), Color(0xFF1A2232)])
              : LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: pal.isDark ? const [Color(0xFF212B40), Color(0xFF1A2233)] : const [MigColors.iceTop, MigColors.iceBottom],
                ),
          border: Border(
            top: BorderSide(color: pal.border),
            bottom: BorderSide(color: pal.border),
          ),
        ),
        child: Row(
          children: [
            Icon(expanded ? Icons.remove : Icons.add, size: 16, color: pal.ink),
            const SizedBox(width: 8),
            Text(
              title,
              style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13.5),
            ),
          ],
        ),
      ),
    );
  }

  Widget _friendRow(MigUser f, MigPalette pal) {
    return Material(
      color: pal.card,
      child: Column(
        children: [
          ListTile(
            dense: true,
            leading: MigAvatar(
              avatar: f.avatar,
              name: f.username,
              size: 38,
              activeFrame: f.activeFrame,
              presenceStatus: f.status,
              isOnline: f.online,
            ),
            title: Row(
              children: [
                RoleBadgeWidget(role: f.role, isBot: f.isBot),
                const SizedBox(width: 5),
                Flexible(
                  child: Text(
                    f.username,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 14.5,
                      color: pal.isDark ? pal.ink : MigColors.usernameColor(role: f.role, isBot: f.isBot),
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                Text('Lv.${f.level}', style: TextStyle(fontSize: 11, color: pal.muted, fontWeight: FontWeight.w700)),
              ],
            ),
            subtitle: f.statusMessage.isNotEmpty
                ? Text(f.statusMessage, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: pal.muted))
                : null,
            trailing: IconButton(
              tooltip: 'Private Chat',
              icon: const Icon(Icons.chat_bubble_outline_rounded, color: MigColors.brand, size: 20),
              onPressed: () => widget.app.openDmWith(f.id),
            ),
            onTap: () => widget.app.openDmWith(f.id),
            onLongPress: () => showUserProfileSheet(context, widget.app, f.id),
          ),
          Divider(height: 1, color: pal.border),
        ],
      ),
    );
  }
}
