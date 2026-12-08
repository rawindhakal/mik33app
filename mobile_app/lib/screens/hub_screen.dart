import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../core/version.dart';
import '../widgets/mig_widgets.dart';

/// Modernized mig33 Home Hub with adaptive Light / Night / Auto switcher,
/// personalized hero card, modern quick tiles, live Buzz preview & active rooms.
class HubScreen extends StatelessWidget {
  final AppState app;
  final VoidCallback onOpenWorld;
  final VoidCallback onOpenAlerts;

  const HubScreen({
    super.key,
    required this.app,
    required this.onOpenWorld,
    required this.onOpenAlerts,
  });

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final u = app.me!;
    final pct = ((u.progress['percent'] is num) ? (u.progress['percent'] as num).toDouble() : 0.0) / 100.0;
    final liveRooms = app.rooms.where((r) => !r.isDm).take(4).toList();
    final topBuzz = app.buzzItems.take(3).toList();

    final tiles = [
      (label: 'Chatrooms', sub: 'Live rooms', icon: Icons.chat_bubble_rounded, color: MigColors.brand, onTap: () => app.selectBottomTab(3)),
      (label: 'Live Buzz', sub: 'Gifts & wins', icon: Icons.bolt_rounded, color: MigColors.orange, onTap: () => app.selectBottomTab(2)),
      (label: 'Friends', sub: 'Contacts & DMs', icon: Icons.people_alt_rounded, color: const Color(0xFF10B981), onTap: () => app.selectBottomTab(1)),
      (label: 'Games', sub: '4 room games', icon: Icons.sports_esports_rounded, color: const Color(0xFFF45B69), onTap: () => app.selectBottomTab(4)),
      (label: 'Store', sub: 'Avatar & frames', icon: Icons.storefront_rounded, color: const Color(0xFF8B5CF6), onTap: () => app.selectBottomTab(5)),
      (label: 'migWorld', sub: 'Discover & top', icon: Icons.public_rounded, color: const Color(0xFF0EA5E9), onTap: onOpenWorld),
    ];

    return Container(
      color: pal.bg,
      child: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([app.refreshMe(), app.refreshRooms(), app.refreshBuzz(), app.refreshRewards()]);
        },
        child: ListView(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 20),
          children: [
            // Modern Top Bar with Logo + Light/Night/Auto Theme Switcher + Alerts
            Row(
              children: [
                const MigLogoMark(scale: 0.78),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(
                    color: const Color(0x2AF59E0B),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: const Color(0x70F59E0B)),
                  ),
                  child: Text(
                    AppVersion.isBeta ? 'BETA' : 'v${AppVersion.version}',
                    style: TextStyle(
                      color: pal.isDark ? const Color(0xFFFBBF24) : const Color(0xFFB45309),
                      fontSize: 9.5,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 0.4,
                    ),
                  ),
                ),
                const Spacer(),
                _ThemePill(app: app),
                const SizedBox(width: 8),
                Stack(
                  clipBehavior: Clip.none,
                  children: [
                    InkWell(
                      onTap: onOpenAlerts,
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: pal.card,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: pal.border),
                        ),
                        child: Icon(Icons.notifications_rounded, size: 20, color: pal.ink),
                      ),
                    ),
                    if (app.unreadAlerts > 0)
                      Positioned(
                        right: -3,
                        top: -3,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                          decoration: BoxDecoration(
                            color: const Color(0xFFEF4444),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text('${app.unreadAlerts}', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900)),
                        ),
                      ),
                  ],
                ),
              ],
            ),

            const SizedBox(height: 12),

            // Personalized Hero Profile Card
            GestureDetector(
              onTap: () => app.selectBottomTab(6),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [Color(0xFF189BD0), Color(0xFF0B5D84), Color(0xFF133B5C)],
                  ),
                  borderRadius: BorderRadius.circular(16),
                  boxShadow: [BoxShadow(color: MigColors.brandDark.withValues(alpha: 0.25), blurRadius: 12, offset: const Offset(0, 4))],
                ),
                child: Column(
                  children: [
                    Row(
                      children: [
                        MigAvatar(avatar: u.avatar, name: u.username, size: 52, activeFrame: u.activeFrame, presenceStatus: u.status, isOnline: true),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Flexible(
                                    child: Text(
                                      '@${u.username}',
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w900),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  RoleBadgeWidget(role: u.role),
                                ],
                              ),
                              const SizedBox(height: 3),
                              Text(
                                'Level ${u.level} · 💳 ${u.mikCredit} migCredit',
                                style: const TextStyle(color: Colors.white70, fontSize: 12.5, fontWeight: FontWeight.w700),
                              ),
                            ],
                          ),
                        ),
                        MigEggBadge(level: u.level),
                      ],
                    ),
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(6),
                      child: LinearProgressIndicator(
                        value: pct.clamp(0.0, 1.0),
                        minHeight: 6,
                        backgroundColor: Colors.white24,
                        valueColor: const AlwaysStoppedAnimation(MigColors.orangeTop),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 12),

            // Daily Activity Rewards Banner (Up to 1,000,000 Coins/Day)
            _buildRewardsBanner(pal),

            const SizedBox(height: 12),

            // Modern 3x2 Feature Grid
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: tiles.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 3,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                childAspectRatio: 0.98,
              ),
              itemBuilder: (_, i) {
                final t = tiles[i];
                return InkWell(
                  onTap: t.onTap,
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: pal.card,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: pal.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            color: t.color.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(t.icon, color: t.color, size: 21),
                        ),
                        const SizedBox(height: 7),
                        Text(t.label, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 12.5), maxLines: 1, overflow: TextOverflow.ellipsis),
                        Text(t.sub, style: TextStyle(color: pal.muted, fontSize: 10.5), maxLines: 1, overflow: TextOverflow.ellipsis),
                      ],
                    ),
                  ),
                );
              },
            ),

            const SizedBox(height: 14),

            // Live Buzz Ticker Card
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: pal.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: pal.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('⚡ Live Buzz', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 14.5)),
                      const Spacer(),
                      TextButton(
                        onPressed: () => app.selectBottomTab(2),
                        child: const Text('See all →', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                      ),
                    ],
                  ),
                  if (topBuzz.isEmpty)
                    Text('No Buzz yet — send a gift or win a game!', style: TextStyle(color: pal.muted, fontSize: 12.5))
                  else
                    ...topBuzz.map((b) => InkWell(
                          onTap: () => app.selectBottomTab(2),
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 6),
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                            decoration: BoxDecoration(
                              color: pal.raised,
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Row(
                              children: [
                                Text(b.icon, style: const TextStyle(fontSize: 18)),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    b.headline,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(color: pal.ink, fontSize: 12.5, fontWeight: FontWeight.w700),
                                  ),
                                ),
                                if (b.amount > 0)
                                  Text('+${b.amount}', style: const TextStyle(color: MigColors.orange, fontWeight: FontWeight.w900, fontSize: 11.5)),
                              ],
                            ),
                          ),
                        )),
                ],
              ),
            ),

            const SizedBox(height: 12),

            // Active Chatrooms Quick Join
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: pal.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: pal.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('💬 Active Chatrooms', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 14.5)),
                      const Spacer(),
                      TextButton(
                        onPressed: () => app.selectBottomTab(3),
                        child: const Text('All rooms →', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: liveRooms.map((r) => ActionChip(
                          backgroundColor: pal.raised,
                          side: BorderSide(color: pal.border),
                          label: Text('${r.icon} ${r.name} (${r.live})', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700, fontSize: 12)),
                          onPressed: () => app.openRoom(r),
                        )).toList(),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
  Widget _buildRewardsBanner(MigPalette pal) {
    final rw = app.rewardsSummary;
    final dailyMax = (rw?['dailyMax'] is num) ? (rw!['dailyMax'] as num).toInt() : 1000000;
    final dailyClaimed = (rw?['dailyClaimed'] is num) ? (rw!['dailyClaimed'] as num).toInt() : 0;
    final readyCount = (rw?['readyCount'] is num) ? (rw!['readyCount'] as num).toInt() : 0;
    final streakDays = (rw?['streak'] is Map && (rw!['streak'] as Map)['days'] is num)
        ? ((rw['streak'] as Map)['days'] as num).toInt()
        : 1;
    final spinReady = rw?['spin'] is Map && (rw!['spin'] as Map)['claimed'] != true;
    final pct = (dailyClaimed / (dailyMax == 0 ? 1 : dailyMax)).clamp(0.0, 1.0);

    return GestureDetector(
      onTap: app.openStoreRewards,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0x28F59E0B), Color(0x24F45B69)],
          ),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: const Color(0x70F59E0B)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '🎁 Daily Rewards — Up to 1,000,000 Coins!',
                        style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 13.5),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Claimed $dailyClaimed / $dailyMax · 🔥 Day $streakDays${spinReady ? ' · 🎡 Free Spin!' : ''}',
                        style: TextStyle(color: pal.muted, fontSize: 11.5, fontWeight: FontWeight.w700),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF45B69),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    readyCount > 0 ? 'Claim ($readyCount)' : 'Open →',
                    style: const TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w900),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: pct,
                minHeight: 6,
                backgroundColor: pal.border,
                valueColor: const AlwaysStoppedAnimation(Color(0xFFF59E0B)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ThemePill extends StatelessWidget {
  final AppState app;
  const _ThemePill({required this.app});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final m = app.themeMode;
    final next = m == ThemeMode.light
        ? ThemeMode.dark
        : m == ThemeMode.dark
            ? ThemeMode.system
            : ThemeMode.light;
    final label = m == ThemeMode.light ? '☀️ Light' : m == ThemeMode.dark ? '🌙 Night' : '🔄 Auto';
    return InkWell(
      onTap: () => app.setThemeMode(next),
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: pal.card,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: pal.border),
        ),
        child: Text(label, style: TextStyle(color: pal.ink, fontSize: 11.5, fontWeight: FontWeight.w800)),
      ),
    );
  }
}
