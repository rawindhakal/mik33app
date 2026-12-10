import 'package:flutter/material.dart';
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
import 'store_screen.dart';
import 'tournament_screen.dart';

void _push(BuildContext context, Widget screen) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));

Widget _card(MigPalette pal, List<Widget> rows) => Container(
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) Divider(height: 1, color: pal.border),
            rows[i],
          ],
        ],
      ),
    );

/// The "Me" tab: everything about your account, each thing listed once.
class MeScreen extends StatelessWidget {
  final AppState app;
  const MeScreen({super.key, required this.app});

  static const _moods = [('online', 'Online', Color(0xFF22C55E)), ('away', 'Away', Color(0xFFF59E0B)), ('dnd', 'Busy', Color(0xFFEF4444)), ('offline', 'Invisible', Color(0xFF94A3B8))];

  String _compact(int v) {
    if (v >= 1000000) return '${(v / 1000000).toStringAsFixed(v % 1000000 == 0 ? 0 : 1)}M';
    if (v >= 10000) return '${(v / 1000).toStringAsFixed(v % 1000 == 0 ? 0 : 1)}K';
    return '$v';
  }

  void _store(BuildContext context, int tab, String title) {
    app.storeInitialTab = tab;
    _push(context, Scaffold(appBar: AppBar(title: Text(title)), body: StoreScreen(app: app)));
  }

  @override
  Widget build(BuildContext context) {
    final u = app.me;
    if (u == null) return const SizedBox.shrink();
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(app.accentKey);
    final status = u.status == 'busy' ? 'dnd' : u.status;
    final toGo = (u.neededForNext - u.intoLevel).clamp(0, 999999999);

    Widget row(String icon, String label, VoidCallback onTap, [String hint = '']) => InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: acc.soft, borderRadius: BorderRadius.circular(12)),
                  child: MigIcon(icon, size: 20, color: acc.primary),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(label, style: TextStyle(color: pal.ink, fontSize: 14.5, fontWeight: FontWeight.w700)),
                      if (hint.isNotEmpty) Text(hint, style: TextStyle(color: pal.muted, fontSize: 12)),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: pal.muted),
              ],
            ),
          ),
        );

    Widget heading(String text) => Padding(
          padding: const EdgeInsets.fromLTRB(4, 18, 4, 8),
          child: Text(text, style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w800, letterSpacing: 1)),
        );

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
          ProfileCover(u.username),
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
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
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
          const SizedBox(height: 10),
          _MyDetails(app: app, key: ValueKey(u.id)),
          heading('SOCIAL'),
          _card(pal, [
            row('friends', 'Friends', () => app.selectBottomTab(1)),
            row('globe', 'Discover people', () => _push(context, PeoplesScreen(app: app)), 'Most active right now'),
            row('trophy', 'Leaderboards', () => _push(context, LeaderboardsV2Screen(app: app))),
            row('swords', 'Room tournament', () => _push(context, TournamentScreen(app: app)), 'Weekly room vs room'),
            row('megaphone', 'Announcements', () => _push(context, AnnouncementsScreen(app: app))),
          ]),
          heading('STYLE'),
          _card(pal, [
            row('palette', 'Avatar maker', () => _store(context, 0, 'Avatar Maker')),
            row('store', 'Store', () => _store(context, 3, 'Store & Rewards'), 'Frames, emotes and rewards'),
          ]),
          heading('APP'),
          _card(pal, [
            row('settings', 'Settings', () => _push(context, SettingsV2Screen(app: app)), 'Appearance, privacy, MPIN, password'),
            row('help', 'Help & support', () => _push(context, HelpSupportScreen(app: app))),
            row('scroll', 'About & legal', () => _push(context, AboutV2Screen(app: app))),
            row('link', 'Copy invite link', () async {
              await Clipboard.setData(ClipboardData(text: app.api.baseUrl));
              app.showToast('Invite link copied');
            }),
          ]),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: app.logout,
            icon: const MigIcon('logout', color: Color(0xFFDC2626), size: 18),
            label: const Text('Log out', style: TextStyle(color: Color(0xFFDC2626), fontWeight: FontWeight.w800)),
            style: OutlinedButton.styleFrom(side: BorderSide(color: pal.border), padding: const EdgeInsets.symmetric(vertical: 12)),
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
        'country': _country.text.trim(),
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
              field(_country, 'Country'),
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
                      subtitle: Text('Level ${v['level']}'),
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
                data: snap.data as Map,
                baseUrl: widget.app.api.baseUrl,
                own: true,
                onVisitors: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => VisitorsScreen(app: widget.app))),
              )
            : const SizedBox.shrink(),
      );
}
