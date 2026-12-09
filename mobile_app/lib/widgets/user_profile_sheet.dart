import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../screens/community_screens.dart';
import 'package:mig33_app/widgets/mig_widgets.dart';

Future<void> showUserProfileSheet(BuildContext context, AppState app, int userId) async {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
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
  bool _loading = true;
  String? _error;
  MigUser? _user;
  String _relation = 'none';
  List<Map<String, dynamic>> _achievements = [];
  List<Map<String, dynamic>> _gifts = [];
  List<Map<String, dynamic>> _joinedRooms = [];
  bool _isBlocked = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/users/${widget.userId}');
      _user = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
      _relation = (res['relation'] ?? 'none').toString();
      _achievements = ((res['achievements'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _gifts = ((res['gifts'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _joinedRooms = ((res['joinedRooms'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _isBlocked = res['isBlocked'] == true;
    } catch (e) {
      _error = e.toString();
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const SizedBox(height: 220, child: Center(child: CircularProgressIndicator()));
    }
    if (_error != null || _user == null) {
      return SizedBox(height: 160, child: Center(child: Text(_error ?? 'User not found')));
    }
    final pal = MigPalette.of(context);
    final u = _user!;
    return Container(
      decoration: BoxDecoration(
        color: pal.card,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 26),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(color: pal.divider, borderRadius: BorderRadius.circular(4)),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                MigAvatar(
                  avatar: u.avatar,
                  name: u.username,
                  size: 64,
                  activeFrame: u.activeFrame,
                  presenceStatus: u.status,
                  isOnline: u.online,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '@${u.username}',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w900,
                          color: MigColors.usernameColor(role: u.role, isBot: u.isBot),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          RoleBadgeWidget(role: u.role, isBot: u.isBot, full: true),
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: pal.surfaceSoft,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: pal.border),
                            ),
                            child: Text(
                              'Level ${u.level}',
                              style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: pal.brandText),
                            ),
                          ),
                        ],
                      ),
                      if (u.country.isNotEmpty || u.age != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          [if (u.age != null) '${u.age} yrs', if (u.country.isNotEmpty) u.country].join(' · '),
                          style: TextStyle(fontSize: 12, color: pal.muted),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
            if (u.bio.isNotEmpty) ...[
              const SizedBox(height: 12),
              Align(
                alignment: Alignment.centerLeft,
                child: Text(u.bio, style: TextStyle(fontSize: 13.5, color: pal.ink)),
              ),
            ],
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _stat(pal, 'Footprints', '${u.footprints}'),
                _stat(pal, 'Gifts', '${u.giftsReceived}'),
                _stat(pal, 'XP', '${u.xp}'),
              ],
            ),
            if (_gifts.isNotEmpty) ...[
              const SizedBox(height: 12),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _gifts.take(8).map((g) => Chip(
                  visualDensity: VisualDensity.compact,
                  backgroundColor: pal.surfaceSoft,
                  label: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      GiftIconWidget(
                        icon: (g['icon'] ?? '🎁').toString(),
                        size: 18,
                        baseUrl: widget.app.api.baseUrl,
                      ),
                      const SizedBox(width: 4),
                      Text('${g['name']} ×${g['c']}', style: TextStyle(fontSize: 11.5, color: pal.ink)),
                    ],
                  ),
                )).toList(),
              ),
            ],
            if (_achievements.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _achievements.take(6).map((a) => Chip(
                  visualDensity: VisualDensity.compact,
                  backgroundColor: pal.surfaceSoft,
                  label: Text('${a['icon'] ?? '🏆'} ${a['name']}', style: TextStyle(fontSize: 11.5, color: pal.ink)),
                )).toList(),
              ),
            ],
            if (_joinedRooms.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text('Currently in rooms', style: TextStyle(fontSize: 11.5, color: pal.muted, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _joinedRooms.map((r) => ActionChip(
                  visualDensity: VisualDensity.compact,
                  backgroundColor: pal.surfaceSoft,
                  label: Text('${r['icon'] ?? '💬'} ${r['name']}', style: TextStyle(fontSize: 11.5, color: pal.ink, fontWeight: FontWeight.w700)),
                  onPressed: () {
                    Navigator.pop(context);
                    widget.app.openRoomById((r['id'] as num).toInt());
                  },
                )).toList(),
              ),
            ],
            if (_relation != 'self') ...[
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: MigGlossyButton(
                      label: 'Message',
                      icon: Icons.chat_rounded,
                      cyan: true,
                      onPressed: () {
                        Navigator.pop(context);
                        widget.app.openDmWith(u.id);
                      },
                    ),
                  ),
                  const SizedBox(width: 10),
                  if (_relation == 'none')
                    Expanded(
                      child: MigGlossyButton(
                        label: 'Add Friend',
                        icon: Icons.person_add_rounded,
                        onPressed: () async {
                          try {
                            await widget.app.api.post('/friends/request', {'userId': u.id});
                            widget.app.showToast('Friend request sent to @${u.username}');
                            if (context.mounted) Navigator.pop(context);
                          } catch (e) {
                            widget.app.showToast(e.toString(), isError: true);
                          }
                        },
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.pop(context);
                        Navigator.of(context).push(MaterialPageRoute(
                          builder: (_) => TransferCreditsScreen(app: widget.app, prefillUsername: u.username),
                        ));
                      },
                      icon: const Icon(Icons.payments_outlined, size: 16),
                      label: const Text('Send Credits', style: TextStyle(fontWeight: FontWeight.w800)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextButton.icon(
                      onPressed: () async {
                        try {
                          if (_isBlocked) {
                            await widget.app.api.delete('/community/blocks/${u.id}');
                          } else {
                            await widget.app.api.post('/community/blocks', {'userId': u.id});
                          }
                          if (context.mounted) Navigator.pop(context);
                        } catch (_) {}
                      },
                      icon: Icon(_isBlocked ? Icons.lock_open_rounded : Icons.block_rounded, size: 16, color: const Color(0xFFDC2626)),
                      label: Text(_isBlocked ? 'Unblock' : 'Block', style: const TextStyle(color: Color(0xFFDC2626), fontWeight: FontWeight.w800)),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _stat(MigPalette pal, String k, String v) {
    return Column(
      children: [
        Text(v, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: pal.brandText)),
        Text(k, style: TextStyle(fontSize: 11.5, color: pal.muted)),
      ],
    );
  }
}
