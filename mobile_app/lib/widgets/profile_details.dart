import 'package:flutter/material.dart';
import '../core/countries.dart';
import '../core/app_state.dart';
import 'buzz_post_card.dart';
import '../core/theme.dart';
import 'mig_widgets.dart';

/// The parts of a profile shared by the "Me" tab and other people's profile sheet.
/// `data` is the `/users/:id` response.

const _games = {
  'lowcard': '🃏 LowCard', 'dice': '🎲 Dice', 'teenpatti': '♠ Teen Patti',
  'cricket': '🏏 Cricket', 'gamearena': '🕹 Game Arena', 'royalebattle': '⚔ Royale Battle', 'baccarat': '🎴 Baccarat',
};

String compactCount(Object? value) {
  final v = value is num ? value.toInt() : 0;
  if (v >= 1000000) return '${(v / 1000000).toStringAsFixed(v % 1000000 == 0 ? 0 : 1)}M';
  if (v >= 10000) return '${(v / 1000).toStringAsFixed(v % 1000 == 0 ? 0 : 1)}K';
  return '$v';
}

/// A cover gradient that is always the same for the same person.
LinearGradient coverGradient(String username) {
  final hue = username.codeUnits.fold<int>(7, (h, c) => (h * 31 + c) % 360);
  Color c(int shift, double s, double l) => HSLColor.fromAHSL(1, ((hue + shift) % 360).toDouble(), s, l).toColor();
  return LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [c(0, .72, .46), c(55, .78, .58), c(110, .80, .52)]);
}

class ProfileCover extends StatelessWidget {
  final String username;
  final double height;
  const ProfileCover(this.username, {super.key, this.height = 92});

  Widget _bubble(double size, double alpha) =>
      Container(width: size, height: size, decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: alpha)));

  @override
  Widget build(BuildContext context) => Container(
        height: height,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(gradient: coverGradient(username), borderRadius: const BorderRadius.vertical(top: Radius.circular(22))),
        child: Stack(children: [
          Positioned(right: 30, top: -10, child: _bubble(56, .42)),
          Positioned(right: 90, bottom: -50, child: _bubble(96, .20)),
          Positioned(left: 8, top: -18, child: _bubble(68, .18)),
        ]),
      );
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

DateTime? _joined(Map user) => DateTime.tryParse('${(user['createdAt'] ?? '').toString().replaceFirst(' ', 'T')}Z')?.toLocal();

class ProfileChips extends StatelessWidget {
  final Map user;
  const ProfileChips(this.user, {super.key});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final joined = _joined(user);
    final gender = {'male': '♂ Male', 'female': '♀ Female', 'other': 'Other'}[user['gender']];
    final country = (user['country'] ?? '').toString();
    final place = (user['locationName'] ?? '').toString();
    final chips = [
      if (user['age'] != null) '🎂 ${user['age']} yrs',
      ?gender,
      if (country.isNotEmpty) migCountryLabel(country),
      if (place.isNotEmpty) '📍 $place',
      if (joined != null) '🗓 Since ${_months[joined.month - 1]} ${joined.year}',
    ];
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      alignment: WrapAlignment.center,
      children: [
        for (final c in chips)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
            decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(99)),
            child: Text(c, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: pal.ink)),
          ),
      ],
    );
  }
}

class ProfileDetails extends StatelessWidget {
  final Map data;
  final String baseUrl;
  final bool own;
  final VoidCallback? onVisitors;
  final ValueChanged<int>? onPerson;
  final AppState? app;
  final bool posts;
  const ProfileDetails({super.key, required this.data, required this.baseUrl, this.own = false, this.onVisitors, this.onPerson, this.app, this.posts = true});

  @override
  Widget build(BuildContext context) {
    final stats = data['stats'];
    if (stats is! Map) return const SizedBox.shrink();
    final pal = MigPalette.of(context);
    final user = data['user'] as Map;
    final games = stats['games'] as Map;
    final played = (games['played'] as num).toInt();
    final rate = played == 0 ? 0.0 : (games['wins'] as num) / played;
    final badges = ((data['achievements'] as List?) ?? const []).cast<Map>();
    final gifts = ((data['gifts'] as List?) ?? const []).cast<Map>();
    final mutual = ((stats['mutual'] as List?) ?? const []).cast<Map>();
    final topFan = stats['topFan'] as Map?;
    final joined = _joined(user);

    Widget tile(String value, String label, [VoidCallback? onTap]) => InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14),
          child: Container(
            decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(14)),
            alignment: Alignment.center,
            padding: const EdgeInsets.all(3),
            child: FittedBox(fit: BoxFit.scaleDown, child: Column(mainAxisSize: MainAxisSize.min, children: [
              Text(value, style: TextStyle(color: pal.ink, fontSize: 15, fontWeight: FontWeight.w900)),
              Text(label, style: TextStyle(color: pal.muted, fontSize: 10.5)),
            ])),
          ),
        );

    Widget card(String title, Widget child, [String side = '']) => Container(
          margin: const EdgeInsets.only(top: 10),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: pal.border)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              Text(title, style: TextStyle(color: pal.ink, fontSize: 13, fontWeight: FontWeight.w900)),
              Text(side, style: TextStyle(color: pal.muted, fontSize: 12)),
            ]),
            const SizedBox(height: 10),
            child,
          ]),
        );

    Widget empty(String text) => Text(text, style: TextStyle(color: pal.muted, fontSize: 12.5));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        GridView.count(
          crossAxisCount: 4,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          padding: EdgeInsets.zero,
          mainAxisSpacing: 6,
          crossAxisSpacing: 6,
          childAspectRatio: 1.45,
          children: [
            tile(compactCount(stats['friends']), 'Friends'),
            own ? tile(compactCount(user['footprints']), 'Visitors', onVisitors) : tile(compactCount(stats['mutualCount']), 'Mutual'),
            tile(compactCount(user['giftsReceived']), 'Gifts got'),
            tile(compactCount(stats['giftsSent']), 'Gifts sent'),
            tile('#${compactCount(stats['rank'])}', 'Level rank'),
            tile(compactCount(stats['messages']), 'Messages'),
            tile(compactCount(stats['posts']), 'Buzz posts'),
            tile('🔥 ${user['loginStreak'] ?? 0}', 'Day streak'),
          ],
        ),
        if (posts && app != null && user['id'] is num) BuzzProfilePosts(app: app!, userId: (user['id'] as num).toInt(), own: own),
        const SizedBox(height: 0),
        card(
          'Game record',
          played == 0
              ? empty('No games played yet.')
              : Row(children: [
                  SizedBox(
                    width: 82,
                    height: 82,
                    child: Stack(alignment: Alignment.center, children: [
                      SizedBox.expand(child: CircularProgressIndicator(value: rate.toDouble(), strokeWidth: 8, color: const Color(0xFF22C55E), backgroundColor: pal.surfaceSoft)),
                      Column(mainAxisSize: MainAxisSize.min, children: [
                        Text('${(rate * 100).round()}%', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w900)),
                        Text('win rate', style: TextStyle(color: pal.muted, fontSize: 9.5)),
                      ]),
                    ]),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(children: [
                      for (final g in (games['list'] as List).cast<Map>())
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 2),
                          child: Row(children: [
                            Expanded(
                              child: Text(_games[g['game']] ?? '${g['game']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 12.5)),
                            ),
                            const SizedBox(width: 6),
                            Text('${compactCount(g['wins'])} won of ${compactCount(g['games'])}', style: TextStyle(color: pal.muted, fontSize: 11.5)),
                          ]),
                        ),
                    ]),
                  ),
                ]),
          played == 0 ? '' : '${compactCount(played)} played',
        ),
        card(
          'Badges',
          badges.isEmpty
              ? empty('No badges yet.')
              : Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final b in badges)
                    SizedBox(
                      width: 66,
                      child: Column(children: [
                        Container(
                          width: 44,
                          height: 44,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(color: const Color(0xFFFDE68A), borderRadius: BorderRadius.circular(14)),
                          child: Text('${b['icon']}', style: const TextStyle(fontSize: 22)),
                        ),
                        const SizedBox(height: 4),
                        Text('${b['name']}', maxLines: 2, textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontSize: 10)),
                      ]),
                    ),
                ]),
          badges.isEmpty ? '' : '${badges.length}',
        ),
        card(
          'Gift showcase',
          gifts.isEmpty
              ? empty('No gifts yet.')
              : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final g in gifts)
                      Container(
                        padding: const EdgeInsets.all(6),
                        decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(12)),
                        child: Column(children: [
                          GiftIconWidget(icon: (g['icon'] ?? '🎁').toString(), size: 30, baseUrl: baseUrl),
                          Text('×${g['c']}', style: TextStyle(color: pal.ink, fontSize: 11)),
                        ]),
                      ),
                  ]),
                  if (topFan != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 9),
                      child: Text('👑 Top supporter: @${topFan['username']} · ${topFan['count']}', style: TextStyle(color: pal.ink, fontSize: 12)),
                    ),
                ]),
        ),
        if (!own && mutual.isNotEmpty)
          card(
            'Mutual friends',
            SizedBox(
              height: 78,
              child: ListView(scrollDirection: Axis.horizontal, children: [
                for (final m in mutual)
                  GestureDetector(
                    onTap: () => onPerson?.call((m['id'] as num).toInt()),
                    child: SizedBox(
                      width: 64,
                      child: Column(children: [
                        MigAvatar(avatar: Map<String, dynamic>.from(m['avatar'] as Map? ?? {}), name: '${m['username']}', size: 42),
                        const SizedBox(height: 4),
                        Text('${m['username']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 10.5)),
                      ]),
                    ),
                  ),
              ]),
            ),
            '${stats['mutualCount']}',
          ),
        if (joined != null)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text(
              'On mig33 for ${DateTime.now().difference(joined).inDays.clamp(1, 100000)} days · ${compactCount(user['xp'])} XP',
              textAlign: TextAlign.center,
              style: TextStyle(color: pal.muted, fontSize: 11.5),
            ),
          ),
      ],
    );
  }
}
