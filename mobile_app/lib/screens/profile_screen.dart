import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';

/// Interactive MigX-Style Profile:
/// - Gallery / Camera Photo Upload (replaces Custom Image URL)
/// - Interactive Mood/Status chips & Bio
/// - Coin Transfer + 4-6 Digit Transfer PIN Protection
/// - Appearance Switcher (Light / Night / Auto) + Visitors + Security
class ProfileScreen extends StatefulWidget {
  final AppState app;
  const ProfileScreen({super.key, required this.app});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _picker = ImagePicker();
  int _subTab = 0; // 0: Overview, 1: Wallet & PIN, 2: Visitors, 3: Appearance & Security
  List<Map<String, dynamic>> _visitors = [];
  List<Map<String, dynamic>> _creditLog = [];
  Map<String, dynamic> _limit = {};
  bool _loadingExtras = true;
  bool _uploadingPhoto = false;

  @override
  void initState() {
    super.initState();
    _loadExtras();
  }

  Future<void> _loadExtras() async {
    setState(() => _loadingExtras = true);
    try {
      final res = await Future.wait([
        widget.app.api.get('/users/me/visitors'),
        widget.app.api.get('/credits/history'),
        widget.app.api.get('/credits/limit'),
      ]);
      _visitors = ((res[0]['visitors'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _creditLog = ((res[1]['history'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _limit = res[2];
    } catch (_) {}
    if (mounted) setState(() => _loadingExtras = false);
  }

  Future<void> _pickPhoto(ImageSource source) async {
    try {
      final picked = await _picker.pickImage(
        source: source,
        maxWidth: 420,
        maxHeight: 420,
        imageQuality: 84,
      );
      if (picked == null) return;
      setState(() => _uploadingPhoto = true);
      final bytes = await picked.readAsBytes();
      final lower = picked.name.toLowerCase();
      final mime = lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
      await widget.app.uploadAvatarBytes(bytes, mime: mime);
      widget.app.showToast('Profile photo updated!');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _uploadingPhoto = false);
  }

  void _showPhotoPickerSheet() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('Update Profile Photo', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
              const SizedBox(height: 10),
              ListTile(
                leading: const Icon(Icons.photo_library_rounded, color: MigColors.brand),
                title: const Text('Choose from Gallery', style: TextStyle(fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickPhoto(ImageSource.gallery);
                },
              ),
              ListTile(
                leading: const Icon(Icons.camera_alt_rounded, color: MigColors.orange),
                title: const Text('Take Photo with Camera', style: TextStyle(fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickPhoto(ImageSource.camera);
                },
              ),
              ListTile(
                leading: const Icon(Icons.auto_awesome_rounded, color: Color(0xFF8B5CF6)),
                title: const Text('Open Chibi Avatar Maker', style: TextStyle(fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  widget.app.selectBottomTab(5);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _editProfileDialog() {
    final u = widget.app.me!;
    final nameCtrl = TextEditingController(text: u.displayName);
    final stCtrl = TextEditingController(text: u.statusMessage);
    final bioCtrl = TextEditingController(text: u.bio);
    final countryCtrl = TextEditingController(text: u.country);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit Profile'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Display name')),
              const SizedBox(height: 10),
              TextField(controller: stCtrl, decoration: const InputDecoration(labelText: 'Status message')),
              const SizedBox(height: 10),
              TextField(controller: bioCtrl, maxLines: 2, decoration: const InputDecoration(labelText: 'Bio')),
              const SizedBox(height: 10),
              TextField(controller: countryCtrl, decoration: const InputDecoration(labelText: 'Country')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              try {
                await widget.app.api.patch('/users/me', {
                  'displayName': nameCtrl.text.trim(),
                  'bio': bioCtrl.text.trim(),
                  'country': countryCtrl.text.trim(),
                });
                await widget.app.api.patch('/users/me/status', {
                  'status': u.status,
                  'statusMessage': stCtrl.text.trim(),
                });
                await widget.app.refreshMe();
                widget.app.showToast('Profile saved');
                if (ctx.mounted) Navigator.pop(ctx);
              } catch (e) {
                widget.app.showToast(e.toString(), isError: true);
              }
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  void _transferCreditDialog() {
    final hasPin = (_limit['hasPin'] == true) || (widget.app.me?.hasTransferPin ?? false);
    final toCtrl = TextEditingController();
    final amtCtrl = TextEditingController(text: '50');
    final pinCtrl = TextEditingController();

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('💸 Transfer Coins'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: toCtrl, decoration: const InputDecoration(labelText: 'Recipient @username')),
            const SizedBox(height: 10),
            TextField(
              controller: amtCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Amount (migCredit)'),
            ),
            if (hasPin) ...[
              const SizedBox(height: 10),
              TextField(
                controller: pinCtrl,
                obscureText: true,
                keyboardType: TextInputType.number,
                maxLength: 6,
                decoration: const InputDecoration(labelText: '🔒 Transfer PIN (4–6 digits)', counterText: ''),
              ),
            ],
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              try {
                await widget.app.api.post('/credits/transfer', {
                  'to': toCtrl.text.trim(),
                  'amount': int.tryParse(amtCtrl.text.trim()) ?? 0,
                  'pin': pinCtrl.text.trim(),
                });
                await widget.app.refreshMe();
                await _loadExtras();
                widget.app.showToast('Coins sent!');
                if (ctx.mounted) Navigator.pop(ctx);
              } catch (e) {
                widget.app.showToast(e.toString(), isError: true);
              }
            },
            child: const Text('Send'),
          ),
        ],
      ),
    );
  }

  void _pinDialog() {
    final hasPin = (_limit['hasPin'] == true) || (widget.app.me?.hasTransferPin ?? false);
    final curCtrl = TextEditingController();
    final newCtrl = TextEditingController();

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(hasPin ? '🔒 Manage Transfer PIN' : '🔒 Enable Transfer PIN'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              hasPin
                  ? 'Enter your current PIN or account password to update or disable your Transfer PIN.'
                  : 'Protect your migCredit transfers with a 4–6 digit numeric PIN.',
              style: const TextStyle(fontSize: 12.5),
            ),
            const SizedBox(height: 10),
            if (hasPin) ...[
              TextField(
                controller: curCtrl,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Current PIN or Password'),
              ),
              const SizedBox(height: 10),
            ],
            TextField(
              controller: newCtrl,
              obscureText: true,
              keyboardType: TextInputType.number,
              maxLength: 6,
              decoration: InputDecoration(labelText: hasPin ? 'New PIN (4–6 digits)' : 'Set PIN (4–6 digits)', counterText: ''),
            ),
          ],
        ),
        actions: [
          if (hasPin)
            TextButton(
              onPressed: () async {
                final cur = curCtrl.text.trim();
                if (cur.isEmpty) {
                  widget.app.showToast('Enter current PIN or password first', isError: true);
                  return;
                }
                try {
                  final isNumPin = RegExp(r'^\d{4,6}$').hasMatch(cur);
                  await widget.app.api.post('/credits/pin', {
                    'disable': true,
                    if (isNumPin) 'currentPin': cur else 'currentPassword': cur,
                  });
                  await widget.app.refreshMe();
                  await _loadExtras();
                  widget.app.showToast('Transfer PIN disabled');
                  if (ctx.mounted) Navigator.pop(ctx);
                } catch (e) {
                  widget.app.showToast(e.toString(), isError: true);
                }
              },
              child: const Text('Disable', style: TextStyle(color: Colors.red)),
            ),
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              try {
                final cur = curCtrl.text.trim();
                final isNumPin = RegExp(r'^\d{4,6}$').hasMatch(cur);
                await widget.app.api.post('/credits/pin', {
                  'pin': newCtrl.text.trim(),
                  if (cur.isNotEmpty && isNumPin && hasPin) 'currentPin': cur,
                  if (cur.isNotEmpty && (!isNumPin || !hasPin)) 'currentPassword': cur,
                });
                await widget.app.refreshMe();
                await _loadExtras();
                widget.app.showToast('Transfer PIN saved!');
                if (ctx.mounted) Navigator.pop(ctx);
              } catch (e) {
                widget.app.showToast(e.toString(), isError: true);
              }
            },
            child: const Text('Save PIN'),
          ),
        ],
      ),
    );
  }

  void _changePasswordDialog() {
    final curCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Change Password'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: curCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Current password')),
            const SizedBox(height: 10),
            TextField(controller: newCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'New password (min 6)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              try {
                await widget.app.api.patch('/users/me/password', {
                  'currentPassword': curCtrl.text,
                  'newPassword': newCtrl.text,
                });
                if (ctx.mounted) Navigator.pop(ctx);
                widget.app.showToast('Password updated. Please log in again.');
                await widget.app.logout();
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

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final u = widget.app.me!;
    final pct = ((u.progress['percent'] is num) ? (u.progress['percent'] as num).toDouble() : 0.0) / 100.0;
    final hasPin = (_limit['hasPin'] == true) || u.hasTransferPin;

    return Container(
      color: pal.bg,
      child: RefreshIndicator(
        onRefresh: () async {
          await widget.app.refreshMe();
          await _loadExtras();
        },
        child: ListView(
          padding: const EdgeInsets.all(12),
          children: [
            // Interactive MigX Cover + Avatar Card
            Container(
              decoration: BoxDecoration(
                color: pal.card,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: pal.border),
              ),
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  Container(
                    height: 66,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        colors: [Color(0xFF189BD0), Color(0xFF0B5D84), Color(0xFFF37714)],
                      ),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        RoleBadgeWidget(role: u.role, full: true),
                        const SizedBox(width: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                          decoration: BoxDecoration(color: Colors.black38, borderRadius: BorderRadius.circular(999)),
                          child: Text('💳 ${u.mikCredit}', style: const TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w800)),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Transform.translate(
                              offset: const Offset(0, -24),
                              child: GestureDetector(
                                onTap: _uploadingPhoto ? null : _showPhotoPickerSheet,
                                child: Stack(
                                  clipBehavior: Clip.none,
                                  children: [
                                    MigAvatar(avatar: u.avatar, name: u.username, size: 70, activeFrame: u.activeFrame, presenceStatus: u.status, isOnline: true),
                                    Positioned(
                                      right: -4,
                                      bottom: -4,
                                      child: Container(
                                        width: 26,
                                        height: 26,
                                        decoration: BoxDecoration(
                                          color: MigColors.orange,
                                          shape: BoxShape.circle,
                                          border: Border.all(color: pal.card, width: 2),
                                        ),
                                        child: _uploadingPhoto
                                            ? const Padding(padding: EdgeInsets.all(5), child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                                            : const Icon(Icons.camera_alt_rounded, size: 14, color: Colors.white),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Padding(
                                padding: const EdgeInsets.only(bottom: 4),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(u.displayName, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900, color: pal.ink)),
                                    Text('@${u.username} · Level ${u.level}', style: TextStyle(fontSize: 12, color: pal.muted, fontWeight: FontWeight.w600)),
                                  ],
                                ),
                              ),
                            ),
                            IconButton(
                              tooltip: 'Edit profile',
                              icon: Icon(Icons.edit_rounded, color: pal.ink),
                              onPressed: _editProfileDialog,
                            ),
                          ],
                        ),
                        if (u.bio.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Text(u.bio, style: TextStyle(color: pal.ink, fontSize: 13)),
                          ),
                        // Interactive Mood Chips
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: ['online', 'away', 'busy', 'dnd'].map((st) {
                            final active = u.status == st;
                            return ChoiceChip(
                              selected: active,
                              showCheckmark: false,
                              visualDensity: VisualDensity.compact,
                              selectedColor: MigColors.brand,
                              backgroundColor: pal.raised,
                              label: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Container(width: 8, height: 8, decoration: BoxDecoration(color: MigColors.presenceColor(st), shape: BoxShape.circle)),
                                  const SizedBox(width: 5),
                                  Text(st.toUpperCase(), style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: active ? Colors.white : pal.ink)),
                                ],
                              ),
                              onSelected: (_) async {
                                await widget.app.api.patch('/users/me/status', {'status': st, 'statusMessage': u.statusMessage});
                                await widget.app.refreshMe();
                              },
                            );
                          }).toList(),
                        ),
                        const SizedBox(height: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: LinearProgressIndicator(
                            value: pct.clamp(0.0, 1.0),
                            minHeight: 6,
                            backgroundColor: pal.raised,
                            valueColor: const AlwaysStoppedAnimation(MigColors.orangeTop),
                          ),
                        ),
                      ],
                    ),
                  ),
                  // Stats strip
                  Container(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    decoration: BoxDecoration(
                      color: pal.raised,
                      border: Border(top: BorderSide(color: pal.border)),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceAround,
                      children: [
                        _miniStat('Level', '${u.level}', pal),
                        _miniStat('Visitors', '${u.footprints}', pal),
                        _miniStat('Gifts', '${u.giftsReceived}', pal),
                        _miniStat('Streak', '${u.loginStreak}d', pal),
                        _miniStat('PIN', hasPin ? '🔒 ON' : 'OFF', pal),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 10),

            // Sub-Tab Selector
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _subChip(0, '💳 Wallet & PIN', pal),
                  _subChip(1, '🎨 Appearance', pal),
                  _subChip(2, '👣 Visitors', pal),
                  _subChip(3, '🔒 Security', pal),
                ],
              ),
            ),

            const SizedBox(height: 10),

            if (_subTab == 0) _buildWalletTab(pal, hasPin),
            if (_subTab == 1) _buildAppearanceTab(pal),
            if (_subTab == 2) _buildVisitorsTab(pal),
            if (_subTab == 3) _buildSecurityTab(pal),
          ],
        ),
      ),
    );
  }

  Widget _subChip(int idx, String label, MigPalette pal) {
    final active = _subTab == idx;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: ChoiceChip(
        selected: active,
        showCheckmark: false,
        selectedColor: MigColors.brand,
        backgroundColor: pal.card,
        label: Text(label, style: TextStyle(color: active ? Colors.white : pal.ink, fontWeight: FontWeight.w800, fontSize: 12)),
        onSelected: (_) => setState(() => _subTab = idx),
      ),
    );
  }

  Widget _buildWalletTab(MigPalette pal, bool hasPin) {
    return Column(
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Text('Coin Wallet & PIN', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: pal.ink)),
                    const Spacer(),
                    Text(
                      hasPin ? '🔒 PIN Active' : '🔓 No PIN',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: hasPin ? MigColors.online : MigColors.orange),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: MigGlossyButton(
                        label: 'Transfer Coins',
                        icon: Icons.send_rounded,
                        onPressed: _transferCreditDialog,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: MigGlossyButton(
                        label: hasPin ? 'Manage PIN' : 'Set PIN Lock',
                        icon: Icons.pin_rounded,
                        cyan: true,
                        onPressed: _pinDialog,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Recent Activity', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14, color: pal.ink)),
                const SizedBox(height: 8),
                if (_loadingExtras)
                  const LinearProgressIndicator()
                else if (_creditLog.isEmpty)
                  Text('No transactions yet.', style: TextStyle(color: pal.muted, fontSize: 12.5))
                else
                  ..._creditLog.take(10).map((c) {
                    final amt = (c['amount'] is num) ? (c['amount'] as num).toInt() : 0;
                    return Padding(
                      padding: const EdgeInsets.symmetric(vertical: 5),
                      child: Row(
                        children: [
                          Expanded(child: Text((c['reason'] ?? 'activity').toString(), style: TextStyle(fontSize: 12.5, color: pal.ink))),
                          Text('${amt >= 0 ? '+' : ''}$amt', style: TextStyle(fontWeight: FontWeight.w800, color: amt >= 0 ? MigColors.online : const Color(0xFFEF4444))),
                        ],
                      ),
                    );
                  }),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildAppearanceTab(MigPalette pal) {
    final cur = widget.app.themeMode;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('App Appearance', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: pal.ink)),
            const SizedBox(height: 4),
            Text('Applies to all chatrooms, Royale Battle, games, Home, Buzz, and Profile.', style: TextStyle(fontSize: 12.5, color: pal.muted)),
            const SizedBox(height: 12),
            SegmentedButton<ThemeMode>(
              segments: const [
                ButtonSegment(value: ThemeMode.light, icon: Icon(Icons.light_mode_rounded), label: Text('Light')),
                ButtonSegment(value: ThemeMode.dark, icon: Icon(Icons.dark_mode_rounded), label: Text('Night')),
                ButtonSegment(value: ThemeMode.system, icon: Icon(Icons.brightness_auto_rounded), label: Text('Auto')),
              ],
              selected: {cur},
              onSelectionChanged: (s) => widget.app.setThemeMode(s.first),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildVisitorsTab(MigPalette pal) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Recent Profile Visitors (${_visitors.length})', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14, color: pal.ink)),
            const SizedBox(height: 8),
            if (_visitors.isEmpty)
              Text('No profile visitors yet.', style: TextStyle(color: pal.muted, fontSize: 12.5))
            else
              ..._visitors.take(10).map((v) => ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text('@${v['username'] ?? ''}', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                    subtitle: Text('Level ${v['level'] ?? 1}', style: TextStyle(color: pal.muted)),
                    trailing: Icon(Icons.chevron_right_rounded, color: pal.muted, size: 18),
                    onTap: () {
                      if (v['id'] is num) showUserProfileSheet(context, widget.app, (v['id'] as num).toInt());
                    },
                  )),
          ],
        ),
      ),
    );
  }

  Widget _buildSecurityTab(MigPalette pal) {
    return Card(
      child: Column(
        children: [
          ListTile(
            leading: const Icon(Icons.photo_camera_rounded, color: MigColors.brand),
            title: Text('Upload Profile Photo (Gallery / Camera)', style: TextStyle(fontWeight: FontWeight.w700, color: pal.ink)),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: _showPhotoPickerSheet,
          ),
          const Divider(height: 1),
          ListTile(
            leading: const Icon(Icons.lock_reset_rounded, color: MigColors.orange),
            title: Text('Change Account Password', style: TextStyle(fontWeight: FontWeight.w700, color: pal.ink)),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: _changePasswordDialog,
          ),
          const Divider(height: 1),
          ListTile(
            leading: const Icon(Icons.logout_rounded, color: Color(0xFFEF4444)),
            title: const Text('Log Out', style: TextStyle(fontWeight: FontWeight.w800, color: Color(0xFFEF4444))),
            onTap: () => widget.app.logout(),
          ),
        ],
      ),
    );
  }

  Widget _miniStat(String label, String val, MigPalette pal) {
    return Column(
      children: [
        Text(val, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14, color: pal.ink)),
        Text(label, style: TextStyle(fontSize: 10.5, color: pal.muted)),
      ],
    );
  }
}
