import 'persona_avatar.dart';
import 'package:flutter/material.dart';
import '../core/api_service.dart';
import '../core/theme.dart';

/// The brand logo, drawn for the current theme.
class MigLogoMark extends StatelessWidget {
  final double scale;
  const MigLogoMark({super.key, this.scale = 1.0});

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      MigLogoMark.asset(context),
      height: 104 * scale,
      fit: BoxFit.contain,
      filterQuality: FilterQuality.high,
      semanticLabel: 'mivoo.me',
    );
  }

  static String asset(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? 'assets/images/logo-dark.png' : 'assets/images/logo.png';
}

/// Cute classic mivoo Robot Mascot (MigBot) drawn via CustomPainter at 120fps.
class MigBotWidget extends StatelessWidget {
  final double size;
  const MigBotWidget({super.key, this.size = 64});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _MigBotPainter()),
    );
  }
}

class _MigBotPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final sx = size.width / 84;
    final sy = size.height / 90;
    canvas.scale(sx, sy);

    final headPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Colors.white, Color(0xFFD7E4EC)],
      ).createShader(const Rect.fromLTWH(16, 10, 52, 46));
    final orgPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Color(0xFFFF9B36), Color(0xFFE35F06)],
      ).createShader(const Rect.fromLTWH(10, 10, 64, 40));
    final stroke = Paint()
      ..color = const Color(0xFF688091)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;

    // Shadow
    canvas.drawOval(
      const Rect.fromLTWH(20, 80, 44, 8),
      Paint()..color = const Color(0x3D07344D),
    );
    // Body
    final body = RRect.fromRectAndRadius(const Rect.fromLTWH(24, 54, 36, 24), const Radius.circular(11));
    canvas.drawRRect(body, headPaint);
    canvas.drawRRect(body, stroke);
    canvas.drawCircle(const Offset(42, 66), 6, Paint()..color = const Color(0xFF23AAD7));
    // Feet
    canvas.drawOval(const Rect.fromLTWH(25, 76, 14, 8), headPaint);
    canvas.drawOval(const Rect.fromLTWH(45, 76, 14, 8), headPaint);
    // Earmuffs
    canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(10, 25, 8, 16), const Radius.circular(4)), orgPaint);
    canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(66, 25, 8, 16), const Radius.circular(4)), orgPaint);
    // Head
    final head = RRect.fromRectAndRadius(const Rect.fromLTWH(16, 10, 52, 46), const Radius.circular(22));
    canvas.drawRRect(head, headPaint);
    canvas.drawRRect(head, stroke);
    // Forehead orange badge with the logo m and its two heads
    canvas.drawCircle(const Offset(42, 21), 10.5, orgPaint);
    final white = Paint()..color = Colors.white;
    canvas.drawCircle(const Offset(38.6, 17), 1.6, white);
    canvas.drawCircle(const Offset(45.6, 16), 1.6, white);
    final mark = Path()
      ..moveTo(36.2, 26.5)
      ..lineTo(36.2, 23.4)
      ..arcToPoint(const Offset(42, 23.4), radius: const Radius.elliptical(2.9, 3))
      ..lineTo(42, 24.8)
      ..moveTo(42, 23.4)
      ..arcToPoint(const Offset(47.8, 23.4), radius: const Radius.elliptical(2.9, 3.6))
      ..lineTo(47.8, 26.5);
    canvas.drawPath(
        mark,
        Paint()
          ..color = Colors.white
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.2
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round);

    // Eyes + smile
    final eyePaint = Paint()..color = const Color(0xFF243746);
    canvas.drawCircle(const Offset(31, 37), 3.1, eyePaint);
    canvas.drawCircle(const Offset(53, 37), 3.1, eyePaint);
    canvas.drawCircle(const Offset(32, 36), 1.0, Paint()..color = Colors.white);
    canvas.drawCircle(const Offset(54, 36), 1.0, Paint()..color = Colors.white);

    final smile = Path()
      ..moveTo(36, 44)
      ..quadraticBezierTo(42, 49, 48, 44);
    canvas.drawPath(
      smile,
      Paint()
        ..color = const Color(0xFF243746)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2
        ..strokeCap = StrokeCap.round,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Classic mivoo Level Egg badge from the orange Friends banner.
class MigEggBadge extends StatelessWidget {
  final int level;
  const MigEggBadge({super.key, required this.level});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        CustomPaint(
          size: const Size(18, 22),
          painter: _EggPainter(),
        ),
        const SizedBox(width: 5),
        Text(
          '$level',
          style: const TextStyle(
            color: Colors.white,
            fontSize: 17,
            fontWeight: FontWeight.w800,
          ),
        ),
      ],
    );
  }
}

class _EggPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final p = Path()
      ..moveTo(size.width / 2, 1)
      ..cubicTo(size.width * 0.12, size.height * 0.2, 1, size.height * 0.56, 1, size.height * 0.68)
      ..cubicTo(1, size.height * 0.9, size.width * 0.24, size.height - 1, size.width / 2, size.height - 1)
      ..cubicTo(size.width * 0.76, size.height - 1, size.width - 1, size.height * 0.9, size.width - 1, size.height * 0.68)
      ..cubicTo(size.width - 1, size.height * 0.56, size.width * 0.88, size.height * 0.2, size.width / 2, 1)
      ..close();
    canvas.drawPath(
      p,
      Paint()
        ..shader = const RadialGradient(
          center: Alignment(-0.25, -0.35),
          colors: [Colors.white, Color(0xFFFFF4D6), Color(0xFFF3D48C)],
        ).createShader(Offset.zero & size),
    );
    canvas.drawPath(
      p,
      Paint()
        ..color = const Color(0xFFD99A32)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Renders any mivoo avatar (portrait, Image URL, Mascot, Emoji, Initials) + optional Permanent Frame.
class MigAvatar extends StatelessWidget {
  final Map<String, dynamic> avatar;
  final String name;
  final double size;
  final String activeFrame;
  final String? presenceStatus;
  final bool? isOnline;

  const MigAvatar({
    super.key,
    required this.avatar,
    required this.name,
    this.size = 42,
    this.activeFrame = '',
    this.presenceStatus,
    this.isOnline,
  });

  Color _parseHex(String? hex, Color fallback) {
    if (hex == null || !hex.startsWith('#')) return fallback;
    final clean = hex.substring(1);
    if (clean.length == 6) {
      final v = int.tryParse('FF$clean', radix: 16);
      if (v != null) return Color(v);
    }
    return fallback;
  }

  @override
  Widget build(BuildContext context) {
    final type = (avatar['type'] ?? 'initials').toString();
    final bg = _parseHex(avatar['bg']?.toString(), MigColors.brand);
    final hasFrame = activeFrame.isNotEmpty;
    final ringColors = hasFrame ? MigColors.frameColors(activeFrame) : const [Colors.transparent, Colors.transparent];

    Widget inner;
    if (type == 'persona' || type == 'chibi') {
      inner = CustomPaint(
        size: Size(size, size),
        painter: PersonaPainter(avatar),
      );
    } else if (type == 'image' && (avatar['value']?.toString().isNotEmpty ?? false)) {
      final rawUrl = avatar['value'].toString();
      final resolvedUrl = rawUrl.startsWith('/') ? '${ApiService.defaultBaseUrl}$rawUrl' : rawUrl;
      inner = Image.network(
        resolvedUrl,
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => _initials(bg),
      );
    } else if (type == 'mascot') {
      inner = Container(
        color: bg,
        padding: EdgeInsets.all(size * 0.08),
        child: MigBotWidget(size: size * 0.84),
      );
    } else if (type == 'emoji' && (avatar['value']?.toString().isNotEmpty ?? false)) {
      inner = Container(
        color: bg,
        alignment: Alignment.center,
        child: Text(avatar['value'].toString(), style: TextStyle(fontSize: size * 0.52)),
      );
    } else {
      inner = _initials(bg);
    }

    final clipped = ClipRRect(
      borderRadius: BorderRadius.circular(size * 0.24),
      child: SizedBox(width: size, height: size, child: inner),
    );

    final framed = hasFrame
        ? Container(
            padding: const EdgeInsets.all(2.6),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: ringColors,
              ),
              borderRadius: BorderRadius.circular(size * 0.28),
              boxShadow: [
                BoxShadow(
                  color: ringColors.first.withValues(alpha: 0.45),
                  blurRadius: 6,
                ),
              ],
            ),
            child: clipped,
          )
        : clipped;

    if (presenceStatus == null && isOnline == null) return framed;

    return Stack(
      clipBehavior: Clip.none,
      children: [
        framed,
        Positioned(
          right: -2,
          bottom: -2,
          child: Container(
            width: size * 0.30,
            height: size * 0.30,
            decoration: BoxDecoration(
              color: MigColors.presenceColor(presenceStatus ?? 'online', isOnline: isOnline ?? true),
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 1.8),
            ),
          ),
        ),
      ],
    );
  }

  Widget _initials(Color bg) {
    final init = (avatar['value']?.toString().isNotEmpty == true ? avatar['value'].toString() : name)
        .trim()
        .padRight(2, 'M')
        .substring(0, 2)
        .toUpperCase();
    return Container(
      color: bg,
      alignment: Alignment.center,
      child: Text(
        init,
        style: TextStyle(
          color: Colors.white,
          fontWeight: FontWeight.w800,
          fontSize: size * 0.38,
        ),
      ),
    );
  }
}

/// Sleek vector Role Badge matching all 6 mivoo role tiers (+ Bot).
class RoleBadgeWidget extends StatelessWidget {
  final String? role;
  final String? roomRole;
  final bool isBot;
  final bool full;
  /// Whose badge it is: founder, membership and merchant badges are looked up by account.
  final int? userId;

  const RoleBadgeWidget({
    this.userId,
    super.key,
    this.role,
    this.roomRole,
    this.isBot = false,
    this.full = false,
  });

  IconData _icon(String tier) {
    switch (tier) {
      case 'founder':
      case 'vip':
      case 'vip_plus':
      case 'super_admin':
        return Icons.workspace_premium_rounded;
      case 'verified':
      case 'merchant':
      case 'merchant_manager':
      case 'platform_admin':
        return Icons.verified_user_rounded;
      case 'admin':
        return Icons.shield_rounded;
      case 'game_master':
      case 'ambassador':
      case 'support':
      case 'staff':
        return Icons.star_rounded;
      case 'country_mod':
      case 'room_owner':
      case 'moderator':
      case 'room_mod':
        return Icons.gavel_rounded;
      case 'bot':
        return Icons.smart_toy_rounded;
      default:
        return Icons.diamond_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final tier = MigColors.resolveRoleTier(role: role, roomRole: roomRole, isBot: isBot, userId: userId);
    final grad = MigColors.roleBadgeGradient(tier);
    final label = MigColors.roleLabel(tier);
    final picture = MigColors.customBadge(tier);
    final onColor = grad.last.computeLuminance() > 0.5 ? const Color(0xFF0B1B2B) : Colors.white;
    final icon = Icon(_icon(tier), size: 13, color: onColor);

    // An uploaded badge replaces the coloured chip.
    if (picture != null) {
      final side = full ? 20.0 : 19.0;
      final image = Image.network(
        picture,
        width: side,
        height: side,
        fit: BoxFit.contain,
        errorBuilder: (_, _, _) => Icon(_icon(tier), size: 14, color: grad.last),
      );
      if (!full) return image;
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          image,
          const SizedBox(width: 4),
          Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
        ],
      );
    }

    return Container(
      padding: EdgeInsets.symmetric(horizontal: full ? 8 : 4, vertical: full ? 3 : 2),
      decoration: BoxDecoration(
        gradient: LinearGradient(colors: grad),
        borderRadius: BorderRadius.circular(full ? 12 : 6),
        boxShadow: [
          BoxShadow(color: grad.last.withValues(alpha: 0.28), blurRadius: 4, offset: const Offset(0, 1)),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          icon,
          if (full) ...[
            const SizedBox(width: 4),
            Text(
              label,
              style: TextStyle(
                color: onColor,
                fontSize: 11,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Glossy mivoo orange or cyan button.
class MigGlossyButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool cyan;
  final bool loading;
  final IconData? icon;
  final EdgeInsetsGeometry padding;

  const MigGlossyButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.cyan = false,
    this.loading = false,
    this.icon,
    this.padding = const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
  });

  @override
  Widget build(BuildContext context) {
    final colors = cyan
        ? const [MigColors.skyTop, MigColors.brandDark]
        : const [MigColors.brandLight, MigColors.brandLight];
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: onPressed == null ? [Colors.grey.shade400, Colors.grey.shade500] : colors,
        ),
        borderRadius: BorderRadius.circular(10),
        boxShadow: onPressed == null
            ? null
            : [
                BoxShadow(
                  color: colors.last.withValues(alpha: 0.35),
                  blurRadius: 8,
                  offset: const Offset(0, 3),
                ),
              ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: loading ? null : onPressed,
          borderRadius: BorderRadius.circular(10),
          child: Padding(
            padding: padding,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (loading)
                  const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                  )
                else ...[
                  if (icon != null) ...[
                    Icon(icon, color: Colors.white, size: 17),
                    const SizedBox(width: 6),
                  ],
                  Text(
                    label,
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 14,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

final RegExp _giftImgPathRe = RegExp(r'^/uploads/gifts/[a-zA-Z0-9._-]{4,120}$');
final RegExp _giftTokenRe = RegExp(r'\[gimg:(/uploads/gifts/[a-zA-Z0-9._-]{4,120})\]|\[gc:([0-9a-fA-F]{6})\|([^\]|]{1,40})\]');

/// Gift colour from a `#RRGGBB` string (price tier: 5 black, 20 green, 60 pink, 200+ red).
Color giftColorFromHex(String? hex) {
  final h = (hex ?? '').replaceAll('#', '');
  final v = h.length == 6 ? int.tryParse(h, radix: 16) : null;
  return v == null ? const Color(0xFFDC2626) : Color(0xFF000000 | v);
}

/// A gift tile whose whole rectangle takes the price colour. Pressing it pops it; `selected` fills it.
class GiftTile extends StatefulWidget {
  final String name;
  final String icon;
  final int price;
  final Color color;
  final bool selected;
  final String? baseUrl;
  final VoidCallback? onTap;
  const GiftTile({super.key, required this.name, required this.icon, required this.price, required this.color, this.selected = false, this.baseUrl, this.onTap});

  @override
  State<GiftTile> createState() => _GiftTileState();
}

class _GiftTileState extends State<GiftTile> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    // Black tier needs a lighter accent on dark surfaces so it stays readable.
    var c = widget.color;
    if (dark && c.computeLuminance() < 0.05) c = const Color(0xFF9CA3AF);
    if (!dark && c.computeLuminance() < 0.05) c = const Color(0xFF374151);
    final base = dark ? const Color(0xFF1F2937) : Colors.white;
    final sel = widget.selected;
    final fg = sel ? Colors.white : (dark ? Colors.white : const Color(0xFF0F172A));
    return GestureDetector(
      onTapDown: (_) => setState(() => _down = true),
      onTapCancel: () => setState(() => _down = false),
      onTapUp: (_) => setState(() => _down = false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _down ? 0.94 : (sel ? 1.04 : 1.0),
        duration: const Duration(milliseconds: 130),
        curve: Curves.easeOut,
        child: Container(
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: sel ? c : c.withValues(alpha: 0.42), width: 1.5),
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: sel
                  ? [c, Color.lerp(c, Colors.black, 0.28)!]
                  : [Color.alphaBlend(c.withValues(alpha: dark ? 0.28 : 0.16), base), Color.alphaBlend(c.withValues(alpha: dark ? 0.07 : 0.04), base)],
            ),
            boxShadow: sel ? [BoxShadow(color: c.withValues(alpha: 0.45), blurRadius: 14, offset: const Offset(0, 5))] : null,
          ),
          child: Column(
            children: [
              Container(height: 4, color: c),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    GiftIconWidget(icon: widget.icon, size: 34, baseUrl: widget.baseUrl),
                    const SizedBox(height: 4),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: Text(widget.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: fg, fontWeight: FontWeight.w800, fontSize: 11.5)),
                    ),
                    const SizedBox(height: 2),
                    Text('💳 ${widget.price}', style: TextStyle(color: sel ? Colors.white70 : c, fontWeight: FontWeight.w900, fontSize: 11)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

bool isGiftImageUrl(String? icon) {
  final s = (icon ?? '').trim();
  return _giftImgPathRe.hasMatch(s) || s.startsWith('http://') || s.startsWith('https://');
}

/// Renders either a custom uploaded gift image (`/uploads/gifts/...`) or a classic emoji icon.
class GiftIconWidget extends StatelessWidget {
  final String icon;
  final double size;
  final String? baseUrl;

  const GiftIconWidget({
    super.key,
    required this.icon,
    this.size = 24,
    this.baseUrl,
  });

  @override
  Widget build(BuildContext context) {
    final s = icon.trim();
    if (isGiftImageUrl(s)) {
      final base = (baseUrl != null && baseUrl!.isNotEmpty) ? baseUrl! : ApiService.defaultBaseUrl;
      final resolved = s.startsWith('/') ? '$base$s' : s;
      return ClipRRect(
        borderRadius: BorderRadius.circular((size * 0.2).clamp(3.0, 10.0)),
        child: Image.network(
          resolved,
          width: size,
          height: size,
          fit: BoxFit.contain,
          filterQuality: FilterQuality.medium,
          errorBuilder: (_, _, _) => Text('🎁', style: TextStyle(fontSize: size * 0.8, height: 1.0)),
        ),
      );
    }
    return Text(
      s.isEmpty ? '🎁' : s,
      style: TextStyle(fontSize: size * 0.85, height: 1.0),
    );
  }
}

/// Converts inline `[gimg:/uploads/gifts/...]` tokens inside chat/bot text into inline `WidgetSpan` images.
List<InlineSpan> buildGiftInlineSpans(
  String text,
  TextStyle? style, {
  double iconSize = 20,
  String? baseUrl,
  List<InlineSpan> Function(String)? plain,
  Color? nameColor,
}) {
  List<InlineSpan> seg(String t) => plain != null ? plain(t) : [TextSpan(text: t, style: style)];
  if (!text.contains('[gimg:') && !text.contains('[gc:')) return seg(text);
  final spans = <InlineSpan>[];
  int last = 0;
  for (final m in _giftTokenRe.allMatches(text)) {
    if (m.start > last) {
      spans.addAll(seg(text.substring(last, m.start)));
    }
    if (m.group(1) != null) {
      spans.add(WidgetSpan(
        alignment: PlaceholderAlignment.middle,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 2),
          child: GiftIconWidget(icon: m.group(1)!, size: iconSize, baseUrl: baseUrl),
        ),
      ));
    } else {
      spans.add(WidgetSpan(
        alignment: PlaceholderAlignment.middle,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 2),
          child: Text(m.group(3)!, style: (style ?? const TextStyle()).copyWith(fontWeight: FontWeight.w700, color: nameColor ?? style?.color)),
        ),
      ));
    }
    last = m.end;
  }
  if (last < text.length) {
    spans.addAll(seg(text.substring(last)));
  }
  return spans;
}
