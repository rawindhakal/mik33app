import 'level_mascot.dart';
import 'package:flutter/material.dart';
import 'duel_ui.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../screens/community_screens.dart';
import 'profile_details.dart';
import 'package:mig33_app/widgets/mig_widgets.dart';

Future<void> showUserProfileSheet(BuildContext context, AppState app, int userId) async {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    clipBehavior: Clip.antiAlias,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (ctx) => _UserProfileSheetBody(app: app, userId: userId),
  );
}

class _UserProfileSheetBody extends StatefulWidget {
  final AppState app;
  final int userId;
  const _UserProfileSheetBody({required this.app, required this.userId});

  @override
  State<_UserProfileSheetBody> createState() => _UserProfileSheetBodyState();
}

class _UserProfileSheetBodyState extends State<_UserProfileSheetBody> {
  bool _busy = false;
  bool _sureUnfriend = false;
  String? _error;
  MigUser? _user;
  Map _data = const {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/users/${widget.userId}');
      _user = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
      _data = res as Map;
    } catch (e) {
      _error = e.toString();
    }
    if (mounted) setState(() {});
  }

  /// Run a friend or block action, then show the profile as it now stands.
  Future<void> _act(Future<dynamic> Function() request, [String? done]) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await request();
      if (done != null) widget.app.showToast(done);
      await widget.app.refreshFriends();
      await _load();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    if (_user == null) {
      return SizedBox(height: 220, child: Center(child: _error == null ? const CircularProgressIndicator() : Text(_error!)));
    }
    final pal = MigPalette.of(context);
    final u = _user!;
    final api = widget.app.api;
    final raw = _data['user'] as Map;
    final progress = (raw['progress'] as Map?) ?? const {};
    final relation = (_data['relation'] ?? 'none').toString();
    final requestId = _data['incomingRequestId'];
    final blocked = _data['isBlocked'] == true;
    final rooms = ((_data['joinedRooms'] as List?) ?? const []).cast<Map>();

    Widget button(String label, IconData icon, VoidCallback? onPressed, {bool filled = false, Color? color}) {
      final child = FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 16),
          const SizedBox(width: 6),
          Text(label, style: const TextStyle(fontWeight: FontWeight.w800)),
        ]),
      );
      return Expanded(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: filled
              ? FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: color, foregroundColor: Colors.white),
                  onPressed: _busy ? null : onPressed,
                  child: child,
                )
              : OutlinedButton(
                  style: OutlinedButton.styleFrom(foregroundColor: color),
                  onPressed: _busy ? null : onPressed,
                  child: child,
                ),
        ),
      );
    }

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.88),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Stack(
              alignment: Alignment.topCenter,
              children: [
                ProfileCover(u.username),
                Padding(
                  padding: const EdgeInsets.only(top: 50),
                  child: MigAvatar(avatar: u.avatar, name: u.username, size: 84, activeFrame: u.activeFrame, presenceStatus: u.status, isOnline: u.online),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    u.displayName.isNotEmpty ? u.displayName : u.username,
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: MigColors.usernameColor(role: u.role, isBot: u.isBot)),
                  ),
                  const SizedBox(height: 4),
                  Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    children: [
                      Text('@${u.username}', style: TextStyle(color: pal.muted, fontSize: 13)),
                      RoleBadgeWidget(role: u.role, isBot: u.isBot, full: true),
                      Text(u.online ? 'Online' : 'Offline', style: TextStyle(color: u.online ? const Color(0xFF16A34A) : pal.muted, fontSize: 12)),
                    ],
                  ),
                  if (u.statusMessage.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text('“${u.statusMessage}”', textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontStyle: FontStyle.italic)),
                  ],
                  if (u.bio.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(u.bio, textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontSize: 13)),
                  ],
                  const SizedBox(height: 10),
                  ProfileChips(raw),
                  const SizedBox(height: 10),
                  Row(children: [
                    LevelMascot(level: u.level, size: 36),
                    const SizedBox(width: 4),
                    Text('Level ${u.level}', style: TextStyle(color: pal.ink, fontSize: 12, fontWeight: FontWeight.w800)),
                    const SizedBox(width: 8),
                    Expanded(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(99),
                        child: LinearProgressIndicator(
                          value: ((progress['percent'] as num? ?? 0) / 100).clamp(0.03, 1.0).toDouble(),
                          minHeight: 8,
                          backgroundColor: pal.surfaceSoft,
                          color: const Color(0xFF8B5CF6),
                        ),
                      ),
                    ),
                  ]),
                  if (relation != 'self') ...[
                    const SizedBox(height: 12),
                    Row(children: [
                      if (!u.isBot && !blocked) ...[
                        if (relation == 'friend')
                          button(_sureUnfriend ? 'Tap to unfriend' : 'Friends', Icons.check_rounded, () {
                            if (!_sureUnfriend) {
                              setState(() => _sureUnfriend = true);
                              return;
                            }
                            _sureUnfriend = false;
                            _act(() => api.post('/friends/remove', {'userId': u.id}), 'Removed @${u.username}');
                          })
                        else if (requestId != null) ...[
                          button('Accept', Icons.check_rounded, () => _act(() => api.post('/friends/request/$requestId/respond', {'accept': true}), 'You are now friends'),
                              filled: true, color: const Color(0xFF16A34A)),
                          button('Decline', Icons.close_rounded, () => _act(() => api.post('/friends/request/$requestId/respond', {'accept': false}))),
                        ] else if (relation == 'pending')
                          button('Request sent', Icons.schedule_rounded, null)
                        else
                          button('Add Friend', Icons.person_add_rounded,
                              () => _act(() => api.post('/friends/request', {'userId': u.id}), 'Friend request sent to @${u.username}'),
                              filled: true, color: const Color(0xFF16A34A)),
                      ],
                      if (relation == 'friend' || u.isBot || (widget.app.me?.isStaff ?? false))
                        button('Message', Icons.chat_rounded, () {
                          Navigator.pop(context);
                          widget.app.openDmWith(u.id);
                        }, filled: true, color: const Color(0xFFF97316)),
                    ]),
                    if (!(relation == 'friend' || u.isBot || (widget.app.me?.isStaff ?? false)))
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text('Add as a friend to send messages', textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 12)),
                      ),
                    if (!u.isBot)
                      Row(children: [
                        button('Challenge', Icons.sports_esports_rounded, () {
                          final nav = Navigator.of(context);
                          nav.pop();
                          showChallengeSheet(nav.context, widget.app, userId: u.id, name: u.displayName.isNotEmpty ? u.displayName : u.username);
                        }, filled: true, color: const Color(0xFF7C3AED)),
                      ]),
                    Row(children: [
                      button('Send Credits', Icons.payments_outlined, () {
                        Navigator.pop(context);
                        Navigator.of(context).push(MaterialPageRoute(builder: (_) => TransferCreditsScreen(app: widget.app, prefillUsername: u.username)));
                      }),
                      button(blocked ? 'Unblock' : 'Block', blocked ? Icons.lock_open_rounded : Icons.block_rounded, () {
                        _act(() => blocked ? api.delete('/community/blocks/${u.id}') : api.post('/community/blocks', {'userId': u.id}),
                            blocked ? 'Unblocked @${u.username}' : 'Blocked @${u.username}');
                      }, color: const Color(0xFFDC2626)),
                    ]),
                  ],
                  if (rooms.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Wrap(
                      alignment: WrapAlignment.center,
                      spacing: 6,
                      children: [
                        for (final r in rooms)
                          ActionChip(
                            label: Text('In ${r['icon'] ?? '💬'} ${r['name']}', style: const TextStyle(fontSize: 11.5)),
                            onPressed: () {
                              Navigator.pop(context);
                              widget.app.openRoomById((r['id'] as num).toInt());
                            },
                          ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 10),
                  ProfileDetails(
                    app: widget.app,
                    data: _data,
                    baseUrl: api.baseUrl,
                    onPerson: (id) {
                      final navigator = Navigator.of(context);
                      navigator.pop();
                      showUserProfileSheet(navigator.context, widget.app, id);
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
