import 'safety_sheets.dart';
import 'package:flutter/material.dart';
import 'package:mig33_app/widgets/mig_widgets.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../screens/community_screens.dart';
import '../screens/discover_screen.dart';
import '../screens/me_screen.dart';
import 'buzz_social.dart' show showPeopleSheet;
import 'done_card.dart';
import 'duel_ui.dart';
import 'level_mascot.dart';
import 'profile_details.dart';

/// A person's profile as its own full page — yours and everyone else's look the same.
Future<void> showUserProfileSheet(BuildContext context, AppState app, int userId) async {
  await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ProfilePage(app: app, userId: userId)));
}

class ProfilePage extends StatefulWidget {
  final AppState app;
  final int userId;
  const ProfilePage({super.key, required this.app, required this.userId});

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  bool _busy = false;
  bool _sureUnfollow = false;
  bool _about = false;
  String? _error;
  MigUser? _user;
  Map _data = const {};
  Map _social = const {};
  List<GridNote>? _posts;

  bool get _own => widget.userId == widget.app.me?.id;
  Map get _rel => (_social['relation'] as Map?) ?? const {};

  @override
  void initState() {
    super.initState();
    _load();
    _loadPosts();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/users/${widget.userId}');
      final social = await widget.app.api.get('/social/profile/${widget.userId}');
      _user = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
      _data = res as Map;
      _social = social as Map;
      _error = null;
    } catch (e) {
      _error = e.toString().replaceFirst('Exception: ', '');
    }
    if (mounted) setState(() {});
  }

  Future<void> _loadPosts() async {
    try {
      final res = await widget.app.api.get('/buzz/user/${widget.userId}?limit=60&layout=grid');
      _posts = ((res['items'] as List?) ?? const []).whereType<Map>().map((m) => GridNote.fromJson(Map<String, dynamic>.from(m))).toList();
    } catch (_) {
      _posts = const [];
    }
    if (mounted) setState(() {});
  }

  /// Run a follow, mute or block action, then show the profile as it now stands.
  Future<void> _act(Future<dynamic> Function() request, [String Function()? done]) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await request();
      await widget.app.refreshFriends();
      await _load();
      if (done != null) widget.app.showToast(done());
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  String get _followLabel {
    if (_sureUnfollow) return 'Tap again to unfollow';
    if (_rel['friend'] == true) return '🤝 Friends';
    if (_rel['following'] == true) return '✓ Following';
    return _rel['followedBy'] == true ? '＋ Follow back' : '＋ Follow';
  }

  void _follow(MigUser u) {
    final following = _rel['following'] == true;
    if (following && !_sureUnfollow) {
      setState(() => _sureUnfollow = true);
      Future.delayed(const Duration(seconds: 3), () {
        if (mounted && _sureUnfollow) setState(() => _sureUnfollow = false);
      });
      return;
    }
    _sureUnfollow = false;
    _act(() => following ? widget.app.api.delete('/social/follow/${u.id}') : widget.app.api.post('/social/follow/${u.id}'),
        () => following ? 'Unfollowed @${u.username}' : _rel['friend'] == true ? 'You and @${u.username} are friends now 🎉' : 'Following @${u.username}');
  }

  Widget _pill(String label, VoidCallback? onTap, {Color? color, Color? textColor}) {
    final pal = MigPalette.of(context);
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4),
        child: FilledButton(
          style: FilledButton.styleFrom(backgroundColor: color ?? pal.surfaceSoft, foregroundColor: textColor ?? (color == null ? pal.ink : Colors.white), padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12)),
          onPressed: _busy ? null : onTap,
          child: FittedBox(fit: BoxFit.scaleDown, child: Text(label, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 14))),
        ),
      ),
    );
  }

  Widget _round(String emoji, String tooltip, VoidCallback onTap) {
    final pal = MigPalette.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 4),
      child: IconButton(tooltip: tooltip, onPressed: onTap, style: IconButton.styleFrom(backgroundColor: pal.surfaceSoft), icon: Text(emoji, style: const TextStyle(fontSize: 17))),
    );
  }

  Widget _count(Object? n, String label, [String? list]) {
    final pal = MigPalette.of(context);
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: list == null ? null : () => showPeopleSheet(context, widget.app, widget.userId, list),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Column(children: [
            Text(compactCount(n), style: TextStyle(color: pal.ink, fontSize: 19, fontWeight: FontWeight.w900)),
            Text(label, style: TextStyle(color: pal.muted, fontSize: 11.5, fontWeight: FontWeight.w700)),
          ]),
        ),
      ),
    );
  }

  Widget _tab(String label, bool about) {
    final pal = MigPalette.of(context);
    final on = _about == about;
    return InkWell(
      onTap: () => setState(() => _about = about),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(border: Border(bottom: BorderSide(color: on ? kActionColor : Colors.transparent, width: 3))),
        child: Text(label, style: TextStyle(color: on ? pal.ink : pal.muted, fontSize: 15, fontWeight: FontWeight.w800)),
      ),
    );
  }

  void _menu(MigUser u) {
    final api = widget.app.api;
    final muted = _rel['muted'] == true;
    final blocked = _data['isBlocked'] == true;
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (_rel['official'] != true)
            ListTile(
              leading: Icon(muted ? Icons.notifications_active_outlined : Icons.notifications_off_outlined),
              title: Text(muted ? 'Show their posts' : 'Mute their posts'),
              onTap: () {
                Navigator.pop(ctx);
                _act(() => muted ? api.delete('/social/mute/${u.id}') : api.post('/social/mute/${u.id}'), () => muted ? 'Unmuted' : 'Their posts are muted');
              },
            ),
          ListTile(
            leading: const Icon(Icons.flag_outlined),
            title: Text('Report @${u.username}'),
            onTap: () {
              final nav = Navigator.of(ctx);
              final outer = nav.context;
              nav.pop();
              reportThing(outer, widget.app, 'user', u.id, 'Report @${u.username}');
            },
          ),
          ListTile(
            leading: const Icon(Icons.block_rounded, color: Color(0xFFDC2626)),
            title: Text(blocked ? 'Unblock @${u.username}' : 'Block @${u.username}', style: const TextStyle(color: Color(0xFFDC2626))),
            onTap: () {
              Navigator.pop(ctx);
              _act(() => blocked ? api.delete('/community/blocks/${u.id}') : api.post('/community/blocks', {'userId': u.id}), () => blocked ? 'Unblocked @${u.username}' : 'Blocked @${u.username}');
            },
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final u = _user;
    return Scaffold(
      backgroundColor: pal.raised,
      appBar: AppBar(
        title: Text(u == null ? '' : '@${u.username}', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: u == null ? null : MigColors.usernameColor(userId: u.id, username: u.username, role: u.role))),
        backgroundColor: pal.card,
        foregroundColor: pal.ink,
        elevation: 0,
        actions: [if (u != null && !_own) IconButton(tooltip: 'More', icon: const Icon(Icons.more_horiz_rounded), onPressed: () => _menu(u))],
      ),
      body: u == null
          ? Center(child: _error == null ? const CircularProgressIndicator() : Text(_error!, style: TextStyle(color: pal.muted)))
          : RefreshIndicator(
              onRefresh: () async {
                await _load();
                await _loadPosts();
              },
              child: ListView(padding: const EdgeInsets.only(bottom: 30), children: [
                _header(u),
                Container(
                  color: pal.card,
                  child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [_tab('Posts', false), const SizedBox(width: 18), _tab('About', true)]),
                ),
                Padding(padding: const EdgeInsets.all(10), child: _about ? _aboutPane(u) : _postsPane()),
              ]),
            ),
    );
  }

  Widget _header(MigUser u) {
    final pal = MigPalette.of(context);
    final blocked = _data['isBlocked'] == true;
    final friend = _rel['friend'] == true;
    final canMessage = !_own && (friend || u.isBot || (widget.app.me?.isStaff ?? false));
    final note = _own || blocked || u.isBot || _rel['official'] == true
        ? ''
        : friend
            ? 'You follow each other — you can message and see friends-only posts.'
            : _rel['following'] == true
                ? 'Waiting for @${u.username} to follow you back to unlock messages.'
                : _rel['followedBy'] == true
                    ? '@${u.username} follows you. Follow back to become friends.'
                    : '';
    final bio = u.bio.isNotEmpty ? u.bio : u.statusMessage;
    return Container(
      color: pal.card,
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Stack(alignment: Alignment.topCenter, children: [
          ProfileCover(u.username),
          Padding(
            padding: const EdgeInsets.only(top: 50),
            child: MigAvatar(avatar: u.avatar, name: u.username, size: 90, activeFrame: u.activeFrame, presenceStatus: u.status, isOnline: u.online),
          ),
        ]),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(u.displayName.isNotEmpty ? u.displayName : u.username,
                textAlign: TextAlign.center, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: MigColors.usernameColor(userId: u.id, role: u.role, isBot: u.isBot))),
            const SizedBox(height: 4),
            Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, children: [
              Text('@${u.username}', style: TextStyle(color: pal.muted, fontSize: 13)),
              RoleBadgeWidget(userId: u.id, role: u.role, isBot: u.isBot, full: true),
              Text(u.online ? 'Online' : 'Offline', style: TextStyle(color: u.online ? const Color(0xFF16A34A) : pal.muted, fontSize: 12)),
            ]),
            if (bio.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(bio, textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontSize: 14, height: 1.4)),
            ],
            const SizedBox(height: 10),
            Row(children: [
              _count(_social['posts'], 'Posts'),
              _count(_social['followers'], 'Followers', 'followers'),
              _count(_social['following'], 'Following', 'following'),
              _count(_social['friends'], 'Friends'),
            ]),
            const SizedBox(height: 10),
            Row(children: _own
                ? [
                    _pill('✏️ Edit profile', () async {
                      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => EditProfileScreen(app: widget.app)));
                      await _load();
                    }),
                    _pill('🔖 Saved', () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CollectionsScreen(app: widget.app)))),
                  ]
                : blocked
                    ? [_pill('Unblock', () => _act(() => widget.app.api.delete('/community/blocks/${u.id}'), () => 'Unblocked @${u.username}'), color: kActionColor)]
                    : [
                        _pill(_followLabel, _rel['official'] == true ? null : () => _follow(u), color: _rel['following'] == true ? null : kActionColor),
                        if (canMessage && widget.app.isOn('dms')) _pill('💬 Message', () => widget.app.openDmWith(u.id), color: pal.ink, textColor: pal.card),
                        if (widget.app.isOn('transfer')) _round('💳', 'Send credits', () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TransferCreditsScreen(app: widget.app, prefillUsername: u.username)))),
                        if (!u.isBot && widget.app.isOn('duels')) _round('⚔️', 'Challenge', () => showChallengeSheet(context, widget.app, userId: u.id, name: u.displayName.isNotEmpty ? u.displayName : u.username)),
                      ]),
            if (note.isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 6), child: Text(note, textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 12))),
          ]),
        ),
      ]),
    );
  }

  Widget _postsPane() {
    final pal = MigPalette.of(context);
    final posts = _posts;
    if (posts == null) return const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator()));
    if (posts.isEmpty) {
      return Padding(padding: const EdgeInsets.all(30), child: Text(_own ? 'You haven’t posted yet. Tap ＋ on the feed to share something!' : 'No posts to show yet.', textAlign: TextAlign.center, style: TextStyle(color: pal.muted)));
    }
    return NotesGrid(app: widget.app, notes: posts);
  }

  Widget _aboutPane(MigUser u) {
    final pal = MigPalette.of(context);
    final raw = _data['user'] as Map;
    final progress = (raw['progress'] as Map?) ?? const {};
    final rooms = ((_data['joinedRooms'] as List?) ?? const []).cast<Map>();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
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
            child: LinearProgressIndicator(value: ((progress['percent'] as num? ?? 0) / 100).clamp(0.03, 1.0).toDouble(), minHeight: 8, backgroundColor: pal.surfaceSoft, color: const Color(0xFF8B5CF6)),
          ),
        ),
      ]),
      if (rooms.isNotEmpty)
        Wrap(alignment: WrapAlignment.center, spacing: 6, children: [
          for (final r in rooms) ActionChip(label: Text('In ${r['icon'] ?? '💬'} ${r['name']}', style: const TextStyle(fontSize: 11.5)), onPressed: () => widget.app.openRoomById((r['id'] as num).toInt())),
        ]),
      const SizedBox(height: 10),
      ProfileDetails(app: widget.app, data: _data, baseUrl: widget.app.api.baseUrl, own: _own, posts: false, onPerson: (id) => showUserProfileSheet(context, widget.app, id)),
    ]);
  }
}
