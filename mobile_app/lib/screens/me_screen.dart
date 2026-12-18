import '../widgets/level_mascot.dart';
import 'dart:async';
import 'package:flutter/material.dart';
import '../core/countries.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import '../widgets/profile_details.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_icons.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';
import 'camera_screen.dart';
import 'community_screens.dart';
import 'rewards_screen.dart';
import 'store_screen.dart';
import 'tournament_screen.dart';

void _push(BuildContext context, Widget screen) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));

void _storeScreen(BuildContext context, AppState app, {bool maker = false}) {
  _push(context, Scaffold(appBar: AppBar(title: Text(maker ? 'Avatar Maker' : 'Store')), body: StoreScreen(app: app, maker: maker)));
}

/// Opens the slide-in side bar. Works from any screen (Me, chat, tabs).
List<(String, List<_MenuItem>)> _menuSections(BuildContext context, AppState app) {
  return <(String, List<_MenuItem>)>[
    ('Social', [
      _MenuItem('friends', 'Friends', '', () => app.selectBottomTab(1)),
      _MenuItem('globe', 'Discover people', 'Most active right now', () => _push(context, PeoplesScreen(app: app))),
      _MenuItem('trophy', 'Leaderboards', '', () => _push(context, LeaderboardsV2Screen(app: app))),
      _MenuItem('swords', 'Room tournament', 'Weekly room vs room', () => _push(context, TournamentScreen(app: app))),
      _MenuItem('megaphone', 'Announcements', '', () => _push(context, AnnouncementsScreen(app: app))),
      _MenuItem('bell', 'Notifications', app.unreadAlerts > 0 ? '${app.unreadAlerts} unread' : '', () => _push(context, NotificationsV2Screen(app: app))),
    ]),
    ('Style', [
      _MenuItem('palette', 'Avatar maker', '', () => _storeScreen(context, app, maker: true)),
      _MenuItem('gift', 'Daily rewards', 'Spin, streak & missions', () => _push(context, RewardsScreen(app: app))),
      _MenuItem('store', 'Store', 'Frames, emotes and wardrobe', () => _storeScreen(context, app)),
    ]),
    ('App', [
      _MenuItem('settings', 'Settings', 'Appearance, privacy, MPIN, password', () => _push(context, SettingsV2Screen(app: app))),
      _MenuItem('help', 'Help & support', '', () => _push(context, HelpSupportScreen(app: app))),
      _MenuItem('scroll', 'About & legal', '', () => _push(context, AboutV2Screen(app: app))),
      _MenuItem('link', 'Invite & earn', 'Friends get you credit', () => _push(context, InviteScreen(app: app))),
    ]),
  ];
}

void openSideMenu(BuildContext context, AppState app) {
  final menu = _menuSections(context, app);

  showGeneralDialog(
        context: context,
        barrierDismissible: true,
        barrierLabel: 'Menu',
        barrierColor: Colors.black54,
        transitionDuration: const Duration(milliseconds: 260),
        pageBuilder: (ctx, _, _) => _SideMenu(
          app: app,
          sections: menu,
          onEditProfile: () => _push(context, EditProfileScreen(app: app)),
        ),
        transitionBuilder: (ctx, anim, _, child) => SlideTransition(
          position: Tween<Offset>(begin: const Offset(-1, 0), end: Offset.zero).animate(CurvedAnimation(parent: anim, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic)),
          child: child,
        ),
      );
}

/// The "Me" tab: everything about your account, each thing listed once.
class MeScreen extends StatelessWidget {
  final AppState app;
  const MeScreen({super.key, required this.app});

  static const _moods = [('online', 'Online', Color(0xFF22C55E)), ('away', 'Away', Color(0xFFF59E0B)), ('dnd', 'DND', Color(0xFFEF4444)), ('offline', 'Invisible', Color(0xFF94A3B8))];

  String _compact(int v) {
    if (v >= 1000000) return '${(v / 1000000).toStringAsFixed(v % 1000000 == 0 ? 0 : 1)}M';
    if (v >= 10000) return '${(v / 1000).toStringAsFixed(v % 1000 == 0 ? 0 : 1)}K';
    return '$v';
  }

  @override
  Widget build(BuildContext context) {
    final u = app.me;
    if (u == null) return const SizedBox.shrink();
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    final status = u.status == 'busy' ? 'dnd' : u.status;
    final toGo = (u.neededForNext - u.intoLevel).clamp(0, 999999999);

    Widget stat(String value, String label, [VoidCallback? onTap]) => Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 3),
            child: Material(
              color: pal.raised,
              borderRadius: BorderRadius.circular(14),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: onTap,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Column(
                    children: [
                      Text(value, style: TextStyle(color: pal.ink, fontSize: 15, fontWeight: FontWeight.w900)),
                      Text(label, style: TextStyle(color: pal.muted, fontSize: 10.5)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );

    return RefreshIndicator(
      onRefresh: app.refreshMe,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          Stack(
            children: [
              ProfileCover(u.username),
            ],
          ),
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(color: pal.card, borderRadius: const BorderRadius.vertical(bottom: Radius.circular(24)), border: Border.all(color: pal.border)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    GestureDetector(
                      onTap: () => _push(context, EditProfileScreen(app: app)),
                      child: MigAvatar(avatar: u.avatar, name: u.username, size: 72, activeFrame: u.activeFrame, presenceStatus: status, isOnline: true),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(u.displayName.isNotEmpty ? u.displayName : u.username, style: TextStyle(color: pal.ink, fontSize: 21, fontWeight: FontWeight.w900)),
                          Wrap(
                            spacing: 6,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              Text('@${u.username}', style: TextStyle(color: pal.muted, fontSize: 13)),
                              RoleBadgeWidget(role: u.role, full: true),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            u.statusMessage.isNotEmpty ? u.statusMessage : (u.bio.isNotEmpty ? u.bio : 'Add a status in Edit profile'),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: pal.ink, fontSize: 13.5),
                          ),
                          if (u.country.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(color: pal.muted.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(999)),
                                child: Text(migCountryLabel(u.country), style: TextStyle(color: pal.ink, fontSize: 12.5, fontWeight: FontWeight.w700)),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    LevelMascot(level: u.level, size: 40),
                    const SizedBox(width: 6),
                    Text('Level ${u.level}', style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w700)),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(99),
                        child: LinearProgressIndicator(value: (u.levelPercent / 100).clamp(0.03, 1.0), minHeight: 8, backgroundColor: pal.raised, color: acc.primary),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Text('$toGo XP to go', style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w700)),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    stat(_compact(u.mikCredit), 'migCredit · open Wallet', () => app.selectBottomTab(4)),
                    stat('${u.footprints}', 'Profile visitors', () => _push(context, VisitorsScreen(app: app))),
                  ],
                ),
                const SizedBox(height: 14),
                FilledButton.icon(
                  style: FilledButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 12)),
                  onPressed: () => _push(context, EditProfileScreen(app: app)),
                  icon: const MigIcon('edit', size: 18, color: Colors.white),
                  label: const Text('Edit profile', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(color: pal.raised, borderRadius: BorderRadius.circular(14)),
            child: Row(
              children: [
                for (final m in _moods)
                  Expanded(
                    child: GestureDetector(
                      onTap: () => app.updateStatus(m.$1, u.statusMessage),
                      child: Container(
                        height: 34,
                        decoration: BoxDecoration(color: status == m.$1 ? pal.card : Colors.transparent, borderRadius: BorderRadius.circular(11)),
                        alignment: Alignment.center,
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(width: 8, height: 8, decoration: BoxDecoration(color: m.$3, shape: BoxShape.circle)),
                            const SizedBox(width: 5),
                            Text(m.$2, style: TextStyle(color: status == m.$1 ? pal.ink : pal.muted, fontSize: 12, fontWeight: FontWeight.w700)),
                          ],
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 4, 4, 0),
            child: Text(
              const {
                'online': 'You show as online and can receive everything.',
                'away': 'People who message you see a polite “I’m away” note.',
                'dnd': 'Do Not Disturb: nobody can send you private messages.',
                'offline': 'You appear offline but can still use the app.',
              }[status] ?? '',
              style: TextStyle(color: pal.muted, fontSize: 12.5),
            ),
          ),
          const SizedBox(height: 10),
          _MyDetails(app: app, key: ValueKey(u.id)),
          for (final sec in _menuSections(context, app)) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 18, 4, 8),
              child: Text(sec.$1.toUpperCase(), style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w900, letterSpacing: 1.1)),
            ),
            LayoutBuilder(builder: (ctx, c) {
              final w = (c.maxWidth - 20) / 3;
              return Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  for (final it in sec.$2)
                    SizedBox(
                      width: w,
                      child: Material(
                        color: pal.card,
                        borderRadius: BorderRadius.circular(20),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(20),
                          onTap: () => it.onTap(),
                          child: Container(
                            padding: const EdgeInsets.fromLTRB(6, 14, 6, 12),
                            decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), border: Border.all(color: pal.border)),
                            child: Column(
                              children: [
                                Container(
                                  width: 46,
                                  height: 46,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(16),
                                    gradient: LinearGradient(colors: [acc.primary, Color.lerp(acc.primary, Colors.black, 0.35)!], begin: Alignment.topLeft, end: Alignment.bottomRight),
                                  ),
                                  child: MigIcon(it.icon, size: 22, color: Colors.white),
                                ),
                                const SizedBox(height: 8),
                                Text(it.label, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 12.5, fontWeight: FontWeight.w800)),
                                if (it.hint.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 2),
                                    child: Text(it.hint, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 10.5)),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              );
            }),
          ],
          const SizedBox(height: 16),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFE5484D), padding: const EdgeInsets.symmetric(vertical: 13), side: BorderSide(color: pal.border), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15))),
            onPressed: () => app.logout(),
            icon: const Icon(Icons.logout_rounded, size: 18),
            label: const Text('Log out', style: TextStyle(fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }
}

class EditProfileScreen extends StatefulWidget {
  final AppState app;
  const EditProfileScreen({super.key, required this.app});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  static const _genders = {'': 'Not set', 'male': 'Male', 'female': 'Female', 'other': 'Other', 'prefer_not': 'Prefer not to say'};

  late final TextEditingController _name = TextEditingController(text: widget.app.me?.displayName ?? '');
  late final TextEditingController _status = TextEditingController(text: widget.app.me?.statusMessage ?? '');
  late final TextEditingController _bio = TextEditingController(text: widget.app.me?.bio ?? '');
  late final TextEditingController _country = TextEditingController(text: widget.app.me?.country ?? '');
  late final TextEditingController _dob = TextEditingController(text: widget.app.me?.dob ?? '');
  late String _gender = _genders.containsKey(widget.app.me?.gender) ? widget.app.me!.gender : '';
  List<Map<String, dynamic>> _badges = [];
  bool _busy = false;
  late final bool _countryLocked = (widget.app.me?.country ?? '').isNotEmpty;

  @override
  void initState() {
    super.initState();
    _loadBadges();
  }

  @override
  void dispose() {
    for (final c in [_name, _status, _bio, _country, _dob]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _loadBadges() async {
    try {
      final res = await widget.app.api.get('/users/${widget.app.me!.id}');
      if (!mounted) return;
      setState(() => _badges = ((res['achievements'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList());
    } catch (_) {}
  }

  Future<void> _upload(List<int> bytes, [String mime = 'image/jpeg']) async {
    setState(() => _busy = true);
    try {
      await widget.app.uploadAvatarBytes(bytes, mime: mime);
      widget.app.showToast('Profile photo updated!');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _camera() async {
    final bytes = await CameraScreen.open(context);
    if (bytes != null && mounted) await _upload(bytes);
  }

  Future<void> _gallery() async {
    try {
      final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 420, maxHeight: 420, imageQuality: 84);
      if (picked == null || !mounted) return;
      final name = picked.name.toLowerCase();
      await _upload(await picked.readAsBytes(), name.endsWith('.png') ? 'image/png' : (name.endsWith('.webp') ? 'image/webp' : 'image/jpeg'));
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.tryParse(_dob.text) ?? DateTime(now.year - 20),
      firstDate: DateTime(1920),
      lastDate: now,
    );
    if (picked != null) _dob.text = picked.toIso8601String().substring(0, 10);
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    try {
      await widget.app.api.patch('/users/me', {
        'displayName': _name.text.trim(),
        'bio': _bio.text.trim(),
        'gender': _gender,
        'dob': _dob.text.trim(),
        if (!_countryLocked && _country.text.trim().isNotEmpty) 'country': _country.text.trim(),
      });
      await widget.app.api.patch('/users/me/status', {'status': widget.app.me?.status ?? 'online', 'statusMessage': _status.text.trim()});
      await widget.app.refreshMe();
      widget.app.showToast('Profile saved');
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    Widget field(TextEditingController c, String label, {int lines = 1, VoidCallback? onTap}) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(controller: c, maxLines: lines, readOnly: onTap != null, onTap: onTap, decoration: InputDecoration(labelText: label)),
        );

    return Scaffold(
      appBar: AppBar(title: const Text('Edit profile')),
      body: AnimatedBuilder(
        animation: widget.app,
        builder: (_, _) {
          final u = widget.app.me;
          if (u == null) return const SizedBox.shrink();
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Center(child: MigAvatar(avatar: u.avatar, name: u.username, size: 96, activeFrame: u.activeFrame)),
              const SizedBox(height: 12),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                children: [
                  OutlinedButton.icon(onPressed: _busy ? null : _camera, icon: MigIcon('camera', size: 18, color: pal.ink), label: const Text('Camera')),
                  OutlinedButton.icon(onPressed: _busy ? null : _gallery, icon: MigIcon('image', size: 18, color: pal.ink), label: const Text('Gallery')),
                ],
              ),
              const SizedBox(height: 16),
              field(_name, 'Display name'),
              field(_status, 'Status message'),
              field(_bio, 'Bio', lines: 3),
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: DropdownButtonFormField<String>(
                  initialValue: _gender,
                  decoration: const InputDecoration(labelText: 'Gender'),
                  items: [for (final g in _genders.entries) DropdownMenuItem(value: g.key, child: Text(g.value))],
                  onChanged: (v) => _gender = v ?? '',
                ),
              ),
              field(_dob, 'Date of birth', onTap: _pickDob),
              if (_countryLocked)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: InputDecorator(
                    decoration: const InputDecoration(labelText: 'Country 🔒', helperText: 'Your country is locked and cannot be changed.'),
                    child: Text(migCountryLabel(widget.app.me?.country)),
                  ),
                )
              else
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: DropdownButtonFormField<String>(
                    initialValue: null,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Country', helperText: 'Choose carefully — once saved, it cannot be changed.'),
                    items: [for (final c in migCountries) DropdownMenuItem(value: c.code, child: Text(c.label, overflow: TextOverflow.ellipsis))],
                    onChanged: (v) => _country.text = v ?? '',
                  ),
                ),
              FilledButton(onPressed: _busy ? null : _save, child: const Text('Save changes')),
              const SizedBox(height: 20),
              Text('BADGES', style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w800, letterSpacing: 1)),
              const SizedBox(height: 8),
              if (_badges.isEmpty)
                Text('Chat and play games to earn badges.', style: TextStyle(color: pal.muted))
              else
                Wrap(spacing: 8, runSpacing: 8, children: [for (final a in _badges) Chip(label: Text('${a['icon']} ${a['name']}'))]),
            ],
          );
        },
      ),
    );
  }
}

class VisitorsScreen extends StatefulWidget {
  final AppState app;
  const VisitorsScreen({super.key, required this.app});

  @override
  State<VisitorsScreen> createState() => _VisitorsScreenState();
}

class _VisitorsScreenState extends State<VisitorsScreen> {
  List<Map<String, dynamic>>? _visitors;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    var list = <Map<String, dynamic>>[];
    try {
      final res = await widget.app.api.get('/users/me/visitors');
      list = ((res['visitors'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _visitors = list);
  }

  @override
  Widget build(BuildContext context) {
    final list = _visitors;
    return Scaffold(
      appBar: AppBar(title: const Text('Profile visitors')),
      body: list == null
          ? const Center(child: CircularProgressIndicator())
          : list.isEmpty
              ? const Center(child: Text('No visitors yet.'))
              : ListView.builder(
                  itemCount: list.length,
                  itemBuilder: (_, i) {
                    final v = list[i];
                    return ListTile(
                      leading: MigAvatar(
                        avatar: v['avatar'] is Map ? Map<String, dynamic>.from(v['avatar'] as Map) : const {},
                        name: '${v['username']}',
                        size: 42,
                        activeFrame: '${v['activeFrame'] ?? ''}',
                      ),
                      title: Text('@${v['username']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                      subtitle: Row(children: [LevelMascot(level: (v['level'] as num?)?.toInt() ?? 1, size: 18), const SizedBox(width: 4), Text('Level ${v['level']}')]),
                      onTap: () => showUserProfileSheet(context, widget.app, (v['id'] as num).toInt()),
                    );
                  },
                ),
    );
  }
}

/// The numbers, game record, badges and gifts under your own name.
class _MyDetails extends StatefulWidget {
  final AppState app;
  const _MyDetails({super.key, required this.app});

  @override
  State<_MyDetails> createState() => _MyDetailsState();
}

class _MyDetailsState extends State<_MyDetails> {
  late final Future<dynamic> _data = widget.app.api.get('/users/${widget.app.me!.id}');

  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
        future: _data,
        builder: (context, snap) => snap.data is Map
            ? ProfileDetails(
                app: widget.app,
                data: snap.data as Map,
                baseUrl: widget.app.api.baseUrl,
                own: true,
                onVisitors: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => VisitorsScreen(app: widget.app))),
              )
            : const SizedBox.shrink(),
      );
}


class _MenuItem {
  final String icon;
  final String label;
  final String hint;
  final FutureOr<void> Function() onTap;
  const _MenuItem(this.icon, this.label, this.hint, this.onTap);
}

/// Slide-in side bar holding everything that used to be listed on the Me page.
class _SideMenu extends StatefulWidget {
  final AppState app;
  final List<(String, List<_MenuItem>)> sections;
  final VoidCallback onEditProfile;
  const _SideMenu({required this.app, required this.sections, required this.onEditProfile});

  @override
  State<_SideMenu> createState() => _SideMenuState();
}

class _SideMenuState extends State<_SideMenu> {
  String _q = '';

  void _pick(FutureOr<void> Function() action) {
    Navigator.of(context).pop();
    Future.microtask(action);
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final u = app.me;
    if (u == null) return const SizedBox.shrink();
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    final width = (MediaQuery.of(context).size.width * 0.86).clamp(0.0, 340.0);
    final q = _q.trim().toLowerCase();

    final children = <Widget>[];
    for (final sec in widget.sections) {
      final items = sec.$2.where((i) => q.isEmpty || '${i.label} ${i.hint}'.toLowerCase().contains(q)).toList();
      if (items.isEmpty) continue;
      children.add(Padding(
        padding: const EdgeInsets.fromLTRB(10, 14, 10, 6),
        child: Text(sec.$1.toUpperCase(), style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.2)),
      ));
      for (final item in items) {
        children.add(Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => _pick(item.onTap),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
              child: Row(
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(12)),
                    child: MigIcon(item.icon, size: 19, color: acc.primary),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(item.label, style: TextStyle(color: pal.ink, fontSize: 14.5, fontWeight: FontWeight.w700)),
                        if (item.hint.isNotEmpty) Text(item.hint, style: TextStyle(color: pal.muted, fontSize: 12)),
                      ],
                    ),
                  ),
                  Icon(Icons.chevron_right_rounded, color: pal.muted),
                ],
              ),
            ),
          ),
        ));
      }
    }
    if (children.isEmpty) {
      children.add(Padding(
        padding: const EdgeInsets.all(28),
        child: Center(child: Text('Nothing matches that.', style: TextStyle(color: pal.muted))),
      ));
    }

    return Align(
      alignment: Alignment.centerLeft,
      child: GestureDetector(
        onHorizontalDragEnd: (d) {
          if ((d.primaryVelocity ?? 0) < -300) Navigator.of(context).pop();
        },
        child: Material(
          color: pal.card,
          elevation: 16,
          borderRadius: const BorderRadius.horizontal(right: Radius.circular(26)),
          clipBehavior: Clip.antiAlias,
          child: SizedBox(
            width: width,
            height: double.infinity,
            child: Column(
              children: [
                Container(
                  width: double.infinity,
                  padding: EdgeInsets.fromLTRB(18, MediaQuery.of(context).padding.top + 14, 12, 16),
                  decoration: BoxDecoration(gradient: coverGradient(u.username)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Align(
                        alignment: Alignment.centerRight,
                        child: Material(
                          color: Colors.black.withValues(alpha: 0.28),
                          shape: const CircleBorder(),
                          child: InkWell(
                            customBorder: const CircleBorder(),
                            onTap: () => Navigator.of(context).pop(),
                            child: const SizedBox(width: 34, height: 34, child: Icon(Icons.close_rounded, color: Colors.white, size: 19)),
                          ),
                        ),
                      ),
                      InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _pick(widget.onEditProfile),
                        child: Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(3),
                                decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(18)),
                                child: MigAvatar(avatar: u.avatar, name: u.username, size: 58, activeFrame: u.activeFrame),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(u.displayName.isNotEmpty ? u.displayName : u.username,
                                        maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900)),
                                    Text('@${u.username}', style: const TextStyle(color: Colors.white, fontSize: 12.5)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          for (final t in <(String, VoidCallback?)>[
                            ('Level ${u.level} · ${(u.neededForNext - u.intoLevel).clamp(0, 999999999).toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',')} XP to go', null),
                            ('${u.mikCredit.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',')} credits ›', () => _pick(() => app.selectBottomTab(4))),
                          ])
                            GestureDetector(
                              onTap: t.$2,
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.28), borderRadius: BorderRadius.circular(99)),
                                child: Row(mainAxisSize: MainAxisSize.min, children: [
                                  if (t.$1.startsWith('Level ')) ...[Transform.translate(offset: const Offset(-4, 0), child: LevelMascot(level: u.level, size: 46)), const SizedBox(width: 2)],
                                  Text(t.$1, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                                ]),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 2),
                  child: TextField(
                    onChanged: (v) => setState(() => _q = v),
                    decoration: InputDecoration(
                      hintText: 'Search menu',
                      prefixIcon: Icon(Icons.search_rounded, color: pal.muted, size: 20),
                      isDense: true,
                      filled: true,
                      fillColor: pal.raised,
                      contentPadding: const EdgeInsets.symmetric(vertical: 11),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(13), borderSide: BorderSide.none),
                    ),
                  ),
                ),
                Expanded(child: ListView(key: const ValueKey('side-menu-list'), padding: const EdgeInsets.fromLTRB(10, 0, 10, 10), children: children)),
                Container(
                  padding: EdgeInsets.fromLTRB(14, 10, 14, MediaQuery.of(context).padding.bottom + 14),
                  decoration: BoxDecoration(border: Border(top: BorderSide(color: pal.border))),
                  child: SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(context).pop();
                        app.logout();
                      },
                      icon: const MigIcon('logout', color: Color(0xFFDC2626), size: 18),
                      label: const Text('Log out', style: TextStyle(color: Color(0xFFDC2626), fontWeight: FontWeight.w800)),
                      style: OutlinedButton.styleFrom(side: BorderSide(color: pal.border), padding: const EdgeInsets.symmetric(vertical: 12), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Invite friends with your code, redeem a friend's code, and see who joined.
class InviteScreen extends StatefulWidget {
  final AppState app;
  const InviteScreen({super.key, required this.app});
  @override
  State<InviteScreen> createState() => _InviteScreenState();
}

class _InviteScreenState extends State<InviteScreen> {
  Map<String, dynamic>? _d;
  final _code = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/engage/referral');
      if (mounted) setState(() => _d = Map<String, dynamic>.from(r as Map));
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _redeem() async {
    setState(() => _busy = true);
    try {
      final r = await widget.app.api.post('/engage/referral/redeem', {'code': _code.text.trim()});
      widget.app.showToast('You and @${r['from']} are now friends · +${r['bonus']} credit');
      _code.clear();
      await widget.app.refreshMe();
      await _load();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final d = _d;
    final code = (d?['code'] ?? '').toString();
    final link = '${widget.app.api.baseUrl}/?ref=$code';
    final invited = ((d?['invited'] as List?) ?? const []).whereType<Map>().toList();
    return Scaffold(
      appBar: AppBar(title: const Text('Invite & earn')),
      body: d == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(14),
              children: [
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(24),
                    gradient: LinearGradient(colors: [acc.primary, Color.lerp(acc.primary, Colors.black, 0.4)!], begin: Alignment.topLeft, end: Alignment.bottomRight),
                  ),
                  child: Column(
                    children: [
                      const Text('Your invite code', style: TextStyle(color: Colors.white70, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 6),
                      Text(code, style: const TextStyle(color: Colors.white, fontSize: 34, fontWeight: FontWeight.w900, letterSpacing: 4)),
                      const SizedBox(height: 8),
                      Text('You and your friend each get ${d['bonus']} migCredit, and you become friends automatically.', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 13)),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          Expanded(
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: Colors.black87),
                              onPressed: () async {
                                await Clipboard.setData(ClipboardData(text: 'Join me on mig33! Use my code $code or this link: $link'));
                                widget.app.showToast('Invite copied');
                              },
                              icon: const Icon(Icons.copy_rounded, size: 18),
                              label: const Text('Copy invite', style: TextStyle(fontWeight: FontWeight.w800)),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                if (d['redeemed'] != true) ...[
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(20), border: Border.all(color: pal.border)),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text("🎟 Have a friend's invite code?", style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
                        const SizedBox(height: 4),
                        Text('Enter it to become friends and get ${d['bonus']} migCredit.', style: TextStyle(color: pal.muted, fontSize: 12.5)),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(child: TextField(controller: _code, maxLength: 16, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(hintText: 'Invite code', counterText: ''))),
                            const SizedBox(width: 8),
                            FilledButton(onPressed: _busy ? null : _redeem, child: const Text('Apply')),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(20), border: Border.all(color: pal.border)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${d['count']} friend${d['count'] == 1 ? '' : 's'} joined · ${d['earned']} 💳 earned', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900)),
                      for (final i in invited)
                        Padding(padding: const EdgeInsets.only(top: 8), child: Text('👤 @${i['username']}', style: TextStyle(color: pal.ink))),
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}
