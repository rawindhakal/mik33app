import '../widgets/daily_cards.dart';
import '../widgets/chat_strip.dart';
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
  _push(context, Scaffold(appBar: AppBar(title: Text(maker ? 'Avatar Maker' : 'Store'), actions: shellActions(context, app)), body: withChatStrip(app, StoreScreen(app: app, maker: maker))));
}

/// Opens the slide-in side bar. Works from any screen (Me, chat, tabs).
void _goTab(BuildContext context, AppState app, int tab) {
  Navigator.of(context).popUntil((r) => r.isFirst);
  app.selectBottomTab(tab);
}

List<(String, List<_MenuItem>)> _menuSections(BuildContext context, AppState app) {
  return <(String, List<_MenuItem>)>[
    ('Social', [
      _MenuItem('home', 'Buzz Feed', '', () => _goTab(context, app, 0)),
      _MenuItem('friends', 'Friends', '', () => _goTab(context, app, 1)),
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
          onWallet: () => _goTab(context, app, 4),
          onRewards: () => _push(context, RewardsScreen(app: app)),
          onOpen: (screen) => _push(context, screen),
        ),
        transitionBuilder: (ctx, anim, _, child) => SlideTransition(
          position: Tween<Offset>(begin: const Offset(-1, 0), end: Offset.zero).animate(CurvedAnimation(parent: anim, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic)),
          child: child,
        ),
      );
}

/// The notification bell (with its unread count) and the side bar button, for any screen's header.
List<Widget> shellActions(BuildContext context, AppState app, {bool menu = true, bool bell = true}) {
  Widget button(IconData icon, String tip, VoidCallback onTap) => IconButton(tooltip: tip, visualDensity: VisualDensity.compact, icon: Icon(icon, size: 22), onPressed: onTap);
  return [
    if (bell)
      AnimatedBuilder(
        animation: app,
        builder: (context, _) => Badge(
          isLabelVisible: app.unreadAlerts > 0,
          label: Text(app.unreadAlerts > 99 ? '99+' : '${app.unreadAlerts}'),
          offset: const Offset(-4, 4),
          child: button(Icons.notifications_none_rounded, 'Notifications', () => _push(context, NotificationsV2Screen(app: app))),
        ),
      ),
    if (menu) button(Icons.menu_rounded, 'Menu', () => openSideMenu(context, app)),
  ];
}

/// The "Me" tab: everything about your account, each thing listed once.
class MeScreen extends StatelessWidget {
  final AppState app;
  const MeScreen({super.key, required this.app});

  static const _moods = [('online', 'Online', Color(0xFF22C55E)), ('dnd', 'DND', Color(0xFFEF4444)), ('away', 'Away', Color(0xFFF59E0B)), ('offline', 'Offline', Color(0xFF94A3B8))];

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
      appBar: AppBar(title: const Text('Edit profile'), actions: shellActions(context, widget.app)),
      body: withChatStrip(widget.app, AnimatedBuilder(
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
      )),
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
      appBar: AppBar(title: const Text('Profile visitors'), actions: shellActions(context, widget.app)),
      body: withChatStrip(widget.app, list == null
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
                )),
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
  final VoidCallback onRewards;
  final void Function(Widget screen) onOpen;
  const _SideMenu({required this.app, required this.sections, required this.onEditProfile, required this.onRewards, required this.onOpen, required this.onWallet});
  final VoidCallback onWallet;

  @override
  State<_SideMenu> createState() => _SideMenuState();
}

class _SideMenuState extends State<_SideMenu> {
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
    // The panel is laid out at full size and drawn at [scale], so everything in it shrinks together.
    const scale = 0.8;
    final width = (MediaQuery.of(context).size.width * 0.74).clamp(0.0, 272.0);

    String commas(num v) => v.toInt().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
    String compact(int v) {
      if (v >= 1000000) return '${(v / 1000000).toStringAsFixed(v % 1000000 == 0 ? 0 : 1)}M';
      if (v >= 10000) return '${(v / 1000).toStringAsFixed(v % 1000 == 0 ? 0 : 1)}K';
      return commas(v);
    }

    final status = u.status == 'busy' ? 'dnd' : u.status;
    final toGo = (u.neededForNext - u.intoLevel).clamp(0, 999999999);
    final spin = app.rewardsSummary?['spin'] is Map ? app.rewardsSummary!['spin'] as Map : const {};
    final spinDone = spin['claimed'] == true;

    Widget sectionCard(List<Widget> rows) => Container(
          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(20), border: Border.all(color: pal.border)),
          clipBehavior: Clip.antiAlias,
          child: Column(children: [
            for (var i = 0; i < rows.length; i++) ...[
              rows[i],
              if (i < rows.length - 1) Divider(height: 1, indent: 66, color: pal.border),
            ],
          ]),
        );

    Widget menuRow(_MenuItem item, {Color? tint, Widget? trailing}) => InkWell(
          onTap: () => _pick(item.onTap),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            child: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: tint ?? acc.primary, borderRadius: BorderRadius.circular(13)),
                  child: MigIcon(item.icon, size: 20, color: Colors.white),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(item.label, style: TextStyle(color: pal.ink, fontSize: 16, fontWeight: FontWeight.w700)),
                      if (item.hint.isNotEmpty) Text(item.hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12)),
                    ],
                  ),
                ),
                ?trailing,
                Icon(Icons.chevron_right_rounded, color: pal.muted),
              ],
            ),
          ),
        );

    const tints = [Color(0xFF3B82F6), Color(0xFFF59E0B), Color(0xFF8B5CF6), Color(0xFFEC4899), Color(0xFF14B8A6), Color(0xFFEF4444), Color(0xFF06B6D4), Color(0xFF84CC16)];
    var ti = 0;
    final children = <Widget>[
      // Coin balance
      Container(
        decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(22), border: Border.all(color: pal.border)),
        clipBehavior: Clip.antiAlias,
        child: Column(
          children: [
            InkWell(
              onTap: () => _pick(widget.onWallet),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 12, 8),
                child: Row(
                  children: [
                    Container(
                      width: 46,
                      height: 46,
                      decoration: const BoxDecoration(shape: BoxShape.circle, gradient: LinearGradient(colors: [Color(0xFFFCD34D), Color(0xFFF59E0B)], begin: Alignment.topLeft, end: Alignment.bottomRight)),
                      child: Center(child: Container(width: 26, height: 26, decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: Colors.white.withValues(alpha: 0.8), width: 2.5)))),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Coin balance', style: TextStyle(color: pal.muted, fontSize: 14, fontWeight: FontWeight.w600)),
                          Text(compact(u.mikCredit), style: TextStyle(color: pal.ink, fontSize: 28, fontWeight: FontWeight.w900, height: 1.1)),
                        ],
                      ),
                    ),
                    Icon(Icons.chevron_right_rounded, color: pal.muted),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              child: Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => _pick(widget.onWallet),
                      icon: const Icon(Icons.add_rounded, size: 22),
                      label: const Text('Buy coins', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                      style: FilledButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 15), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18))),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => _pick(() => _storeScreen(context, app)),
                      icon: const MigIcon('store', size: 20),
                      label: const Text('Store', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                      style: FilledButton.styleFrom(backgroundColor: acc.soft, foregroundColor: acc.primary, elevation: 0, padding: const EdgeInsets.symmetric(vertical: 15), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18))),
                    ),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: pal.border),
            InkWell(
              onTap: () => _pick(() => showSpinPopup(context, app)),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
                child: Row(
                  children: [
                    Container(width: 46, height: 46, alignment: Alignment.center, decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(14)), child: Icon(Icons.casino_rounded, color: acc.primary, size: 24)),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Daily lucky draw', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
                          Text(spinDone ? 'Claimed today · come back tomorrow' : 'Your free spin is ready', style: TextStyle(color: pal.muted, fontSize: 13.5)),
                        ],
                      ),
                    ),
                    Icon(Icons.chevron_right_rounded, color: pal.muted),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(8, 18, 8, 8),
        child: Text('PLAY & EARN', style: TextStyle(color: pal.muted, fontSize: 14, fontWeight: FontWeight.w800, letterSpacing: 1.3)),
      ),
      DailyCards(app: app, onOpenRewards: () => _pick(widget.onRewards), onOpen: (screen) => _pick(() => widget.onOpen(screen))),
    ];
    // Rewards and the room tournament are in the cards above, so their rows are left out here.
    for (final sec in widget.sections) {
      final rows = sec.$2.where((i) => i.label != 'Daily rewards' && i.label != 'Room tournament').toList();
      if (rows.isEmpty) continue;
      children.add(Padding(
        padding: const EdgeInsets.fromLTRB(8, 18, 8, 8),
        child: Text(sec.$1.toUpperCase(), style: TextStyle(color: pal.muted, fontSize: 14, fontWeight: FontWeight.w800, letterSpacing: 1.3)),
      ));
      children.add(sectionCard([
        for (final item in rows)
          menuRow(item, tint: tints[ti++ % tints.length], trailing: item.label == 'Notifications' && app.unreadAlerts > 0
              ? Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3), margin: const EdgeInsets.only(right: 4), decoration: BoxDecoration(color: const Color(0xFFEF4444), borderRadius: BorderRadius.circular(99)), child: Text('${app.unreadAlerts}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)))
              : null),
      ]));
    }

    Future<void> editStatusMsg() async {
      final c = TextEditingController(text: u.statusMessage);
      final v = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Status message'),
          content: TextField(controller: c, autofocus: true, maxLength: 80, decoration: const InputDecoration(hintText: 'What are you up to?')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: const Text('Save')),
          ],
        ),
      );
      if (v != null) {
        try { await app.updateStatus(status, v); } catch (e) { app.showToast(e.toString(), isError: true); }
      }
    }

    return Align(
      alignment: Alignment.centerLeft,
      child: GestureDetector(
        onHorizontalDragEnd: (d) {
          if ((d.primaryVelocity ?? 0) < -300) Navigator.of(context).pop();
        },
        child: Material(
          color: pal.bg,
          elevation: 16,
          borderRadius: const BorderRadius.horizontal(right: Radius.circular(26)),
          clipBehavior: Clip.antiAlias,
          child: SizedBox(
            width: width,
            height: double.infinity,
            child: LayoutBuilder(builder: (context, box) => FittedBox(
              fit: BoxFit.fill,
              child: SizedBox(
                width: box.maxWidth / scale,
                height: box.maxHeight / scale,
                child: Column(
              children: [
                Container(
                  width: double.infinity,
                  padding: EdgeInsets.fromLTRB(16, MediaQuery.of(context).padding.top / scale + 12, 14, 14),
                  decoration: BoxDecoration(gradient: LinearGradient(colors: [acc.light, acc.primary, acc.dark], begin: Alignment.topLeft, end: Alignment.bottomRight)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _pick(widget.onEditProfile),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(3),
                              decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.92), shape: BoxShape.circle),
                              child: MigAvatar(avatar: u.avatar, name: u.username, size: 62, activeFrame: u.activeFrame, presenceStatus: status, isOnline: true),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(u.displayName.isNotEmpty ? u.displayName : u.username, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 21, fontWeight: FontWeight.w900)),
                                  const SizedBox(height: 2),
                                  Row(children: [
                                    RoleBadgeWidget(role: u.role),
                                    const SizedBox(width: 6),
                                    Flexible(child: Text('@${u.username}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white70, fontSize: 15))),
                                  ]),
                                ],
                              ),
                            ),
                            const Icon(Icons.chevron_right_rounded, color: Colors.white),
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),
                      InkWell(
                        borderRadius: BorderRadius.circular(18),
                        onTap: editStatusMsg,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
                          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(18)),
                          child: Row(
                            children: [
                              const Icon(Icons.chat_bubble_outline_rounded, color: Colors.white, size: 20),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(u.statusMessage.isNotEmpty ? u.statusMessage : 'Set a status message',
                                    maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white.withValues(alpha: u.statusMessage.isNotEmpty ? 1 : 0.8), fontSize: 16, fontStyle: u.statusMessage.isNotEmpty ? FontStyle.normal : FontStyle.italic)),
                              ),
                              const Icon(Icons.edit_rounded, color: Colors.white, size: 19),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(4),
                        decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(99)),
                        child: Row(
                          children: [
                            for (final m in MeScreen._moods)
                              Expanded(
                                child: GestureDetector(
                                  onTap: () async { try { await app.updateStatus(m.$1, u.statusMessage); } catch (e) { app.showToast(e.toString(), isError: true); } },
                                  child: Container(
                                    height: 36,
                                    decoration: BoxDecoration(color: status == m.$1 ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(99)),
                                    alignment: Alignment.center,
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                                        Container(width: 9, height: 9, decoration: BoxDecoration(color: m.$3, shape: BoxShape.circle)),
                                        const SizedBox(width: 5),
                                        Text(m.$2, style: TextStyle(color: status == m.$1 ? const Color(0xFF111827) : Colors.white, fontSize: 13.5, fontWeight: FontWeight.w800)),
                                      ]),
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          LevelMascot(level: u.level, size: 40),
                          const SizedBox(width: 6),
                          Text('Level ${u.level}', style: const TextStyle(color: Colors.white, fontSize: 19, fontWeight: FontWeight.w900)),
                          const SizedBox(width: 8),
                          Expanded(child: Text('${commas(toGo)} XP to Lv ${u.level + 1}', textAlign: TextAlign.end, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600))),
                        ],
                      ),
                      const SizedBox(height: 6),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(99),
                        child: LinearProgressIndicator(value: (u.levelPercent / 100).clamp(0.03, 1.0), minHeight: 8, backgroundColor: Colors.white.withValues(alpha: 0.3), color: Colors.white),
                      ),
                    ],
                  ),
                ),
                Expanded(child: ListView(key: const ValueKey('side-menu-list'), padding: const EdgeInsets.fromLTRB(12, 14, 12, 10), children: children)),
                Container(
                  padding: EdgeInsets.fromLTRB(14, 10, 14, MediaQuery.of(context).padding.bottom / scale + 14),
                  decoration: BoxDecoration(color: pal.card, border: Border(top: BorderSide(color: pal.border))),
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
            )),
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
      appBar: AppBar(title: const Text('Invite & earn'), actions: shellActions(context, widget.app)),
      body: withChatStrip(widget.app, d == null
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
            )),
    );
  }
}
