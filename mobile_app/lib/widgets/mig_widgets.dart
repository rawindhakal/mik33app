import 'package:flutter/material.dart';
import '../core/api_service.dart';
import '../core/theme.dart';

/// Official mig33 brand logo mark.
class MigLogoMark extends StatelessWidget {
  final double scale;
  const MigLogoMark({super.key, this.scale = 1.0});

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      'assets/images/mig33_logo.png',
      height: 46 * scale,
      fit: BoxFit.contain,
      filterQuality: FilterQuality.high,
      semanticLabel: 'mig33',
    );
  }
}

/// Cute classic mig33 Robot Mascot (MigBot) drawn via CustomPainter at 120fps.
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
    // Forehead orange 33 badge
    canvas.drawCircle(const Offset(42, 21), 10.5, orgPaint);
    final tp = TextPainter(
      text: const TextSpan(
        text: '33',
        style: TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w900),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, Offset(42 - tp.width / 2, 21 - tp.height / 2));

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

/// Classic mig33 Level Egg badge from the orange Friends banner.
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

/// Renders any mig33 avatar (Chibi, Image URL, Mascot, Emoji, Initials) + optional Permanent Frame.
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
    if (type == 'chibi') {
      inner = CustomPaint(
        size: Size(size, size),
        painter: ChibiAvatarPainter(avatar),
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

/// Native GPU-accelerated layered Chibi Avatar renderer matching the web Avatar Maker.
class ChibiAvatarPainter extends CustomPainter {
  final Map<String, dynamic> cfg;
  ChibiAvatarPainter(this.cfg);

  static const skinPalette = {
    'fair': Color(0xFFFFDFC4),
    'peach': Color(0xFFF7C9A6),
    'tan': Color(0xFFD99B6C),
    'olive': Color(0xFFC2875A),
    'brown': Color(0xFF8D5524),
    'deep': Color(0xFF5C3418),
  };

  static const hairColors = {
    'short_dark': Color(0xFF1E293B),
    'spiky_orange': Color(0xFFE6690B),
    'long_brown': Color(0xFF5A331C),
    'bob_pink': Color(0xFFEC4899),
    'curly_black': Color(0xFF111827),
    'blonde': Color(0xFFEAB308),
    'blue_anime': Color(0xFF0284C7),
    'crown': Color(0xFF1E293B),
    'headphones': Color(0xFF1E293B),
  };

  static const outfitColors = {
    'hoodie_cyan': Color(0xFF189BD0),
    'tee_orange': Color(0xFFF37714),
    'jacket_navy': Color(0xFF1E3A5F),
    'dress_pink': Color(0xFFEC4899),
    'suit_black': Color(0xFF1F2937),
    'trench': Color(0xFFB48A5A),
    'superhero': Color(0xFFDC2626),
  };

  static const sceneColors = {
    'sky': [Color(0xFFBAE6FD), Color(0xFFE0F2FE)],
    'sunset': [Color(0xFFFED7AA), Color(0xFFFCA5A5)],
    'sakura': [Color(0xFFFCE7F3), Color(0xFFFBCFE8)],
    'night': [Color(0xFF1E1B4B), Color(0xFF312E81)],
    'mint': [Color(0xFFD1FAE5), Color(0xFFA7F3D0)],
  };

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final scene = sceneColors[cfg['scene']?.toString()] ?? sceneColors['sky']!;
    final skin = skinPalette[cfg['skin']?.toString()] ?? skinPalette['peach']!;
    final hairKey = cfg['hair']?.toString() ?? 'short_dark';
    final hairColor = hairColors[hairKey] ?? const Color(0xFF1E293B);
    final outfitKey = cfg['outfit']?.toString() ?? cfg['top']?.toString() ?? 'hoodie_cyan';
    final outfitColor = outfitColors[outfitKey] ?? MigColors.brand;
    final acc = cfg['acc']?.toString() ?? '';

    // Background scene
    canvas.drawRect(
      Offset.zero & size,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: scene,
        ).createShader(Offset.zero & size),
    );

    // Body / Outfit
    final bodyRect = RRect.fromRectAndCorners(
      Rect.fromLTWH(w * 0.22, h * 0.64, w * 0.56, h * 0.40),
      topLeft: Radius.circular(w * 0.24),
      topRight: Radius.circular(w * 0.24),
    );
    canvas.drawRRect(bodyRect, Paint()..color = outfitColor);

    // Collar / hoodie tie accent
    canvas.drawCircle(Offset(w * 0.5, h * 0.72), w * 0.08, Paint()..color = Colors.white.withValues(alpha: 0.7));

    // Neck
    canvas.drawRect(Rect.fromLTWH(w * 0.43, h * 0.57, w * 0.14, h * 0.12), Paint()..color = skin);

    // Back hair for long/bob styles
    if (hairKey == 'long_brown' || hairKey == 'bob_pink' || cfg['gender'] == 'female') {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.20, h * 0.22, w * 0.60, h * 0.46),
          Radius.circular(w * 0.22),
        ),
        Paint()..color = hairColor,
      );
    }

    // Head
    final headCenter = Offset(w * 0.5, h * 0.42);
    canvas.drawCircle(headCenter, w * 0.24, Paint()..color = skin);

    // Hair cap
    final hairPath = Path()
      ..moveTo(w * 0.25, h * 0.40)
      ..quadraticBezierTo(w * 0.26, h * 0.14, w * 0.50, h * 0.15)
      ..quadraticBezierTo(w * 0.74, h * 0.14, w * 0.75, h * 0.40)
      ..quadraticBezierTo(w * 0.62, h * 0.28, w * 0.50, h * 0.30)
      ..quadraticBezierTo(w * 0.38, h * 0.28, w * 0.25, h * 0.40)
      ..close();
    canvas.drawPath(hairPath, Paint()..color = hairColor);

    // Blush
    final blush = Paint()..color = const Color(0x44F43F5E);
    canvas.drawOval(Rect.fromCenter(center: Offset(w * 0.36, h * 0.47), width: w * 0.09, height: h * 0.045), blush);
    canvas.drawOval(Rect.fromCenter(center: Offset(w * 0.64, h * 0.47), width: w * 0.09, height: h * 0.045), blush);

    // Eyes
    final eyePaint = Paint()..color = const Color(0xFF152935);
    canvas.drawCircle(Offset(w * 0.40, h * 0.43), w * 0.038, eyePaint);
    canvas.drawCircle(Offset(w * 0.60, h * 0.43), w * 0.038, eyePaint);
    canvas.drawCircle(Offset(w * 0.41, h * 0.415), w * 0.013, Paint()..color = Colors.white);
    canvas.drawCircle(Offset(w * 0.61, h * 0.415), w * 0.013, Paint()..color = Colors.white);

    // Mouth
    final smile = Path()
      ..moveTo(w * 0.43, h * 0.52)
      ..quadraticBezierTo(w * 0.50, h * 0.57, w * 0.57, h * 0.52);
    canvas.drawPath(
      smile,
      Paint()
        ..color = const Color(0xFF7C2D12)
        ..style = PaintingStyle.stroke
        ..strokeWidth = (w * 0.03).clamp(1.2, 3.0)
        ..strokeCap = StrokeCap.round,
    );

    // Accessories
    if (acc == 'sunglasses') {
      final sg = Paint()..color = const Color(0xFF111827);
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(w * 0.31, h * 0.38, w * 0.16, h * 0.09), const Radius.circular(3)), sg);
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(w * 0.53, h * 0.38, w * 0.16, h * 0.09), const Radius.circular(3)), sg);
      canvas.drawLine(Offset(w * 0.47, h * 0.42), Offset(w * 0.53, h * 0.42), Paint()..color = const Color(0xFFF59E0B)..strokeWidth = 2);
    }
    if (hairKey == 'crown' || acc == 'crown') {
      final crown = Path()
        ..moveTo(w * 0.35, h * 0.20)
        ..lineTo(w * 0.38, h * 0.08)
        ..lineTo(w * 0.45, h * 0.15)
        ..lineTo(w * 0.50, h * 0.06)
        ..lineTo(w * 0.55, h * 0.15)
        ..lineTo(w * 0.62, h * 0.08)
        ..lineTo(w * 0.65, h * 0.20)
        ..close();
      canvas.drawPath(crown, Paint()..color = const Color(0xFFF59E0B));
    }
    if (hairKey == 'headphones') {
      final hp = Paint()..color = MigColors.orange;
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(w * 0.21, h * 0.35, w * 0.07, h * 0.16), const Radius.circular(4)), hp);
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(w * 0.72, h * 0.35, w * 0.07, h * 0.16), const Radius.circular(4)), hp);
    }
  }

  @override
  bool shouldRepaint(covariant ChibiAvatarPainter oldDelegate) => oldDelegate.cfg != cfg;
}

/// Sleek vector Role Badge matching all 6 mig33 role tiers (+ Bot).
class RoleBadgeWidget extends StatelessWidget {
  final String? role;
  final String? roomRole;
  final bool isBot;
  final bool full;

  const RoleBadgeWidget({
    super.key,
    this.role,
    this.roomRole,
    this.isBot = false,
    this.full = false,
  });

  IconData _icon(String tier) {
    switch (tier) {
      case 'super_admin':
        return Icons.workspace_premium_rounded;
      case 'platform_admin':
        return Icons.verified_user_rounded;
      case 'admin':
        return Icons.shield_rounded;
      case 'staff':
        return Icons.star_rounded;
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
    final tier = MigColors.resolveRoleTier(role: role, roomRole: roomRole, isBot: isBot);
    final grad = MigColors.roleBadgeGradient(tier);
    final label = MigColors.roleLabel(tier);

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
          Icon(_icon(tier), size: full ? 13 : 11, color: Colors.white),
          if (full) ...[
            const SizedBox(width: 4),
            Text(
              label,
              style: const TextStyle(
                color: Colors.white,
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

/// Glossy mig33 orange or cyan button.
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
        : const [MigColors.orangeTop, MigColors.orangeBottom];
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
final RegExp _giftTokenRe = RegExp(r'\[gimg:(/uploads/gifts/[a-zA-Z0-9._-]{4,120})\]');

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
}) {
  if (!text.contains('[gimg:')) return [TextSpan(text: text, style: style)];
  final spans = <InlineSpan>[];
  int last = 0;
  for (final m in _giftTokenRe.allMatches(text)) {
    if (m.start > last) {
      spans.add(TextSpan(text: text.substring(last, m.start), style: style));
    }
    final url = m.group(1)!;
    spans.add(WidgetSpan(
      alignment: PlaceholderAlignment.middle,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: GiftIconWidget(icon: url, size: iconSize, baseUrl: baseUrl),
      ),
    ));
    last = m.end;
  }
  if (last < text.length) {
    spans.add(TextSpan(text: text.substring(last), style: style));
  }
  return spans;
}
