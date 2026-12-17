import 'package:flutter/material.dart';

/// Authentic classic mig33 color palette & role styling.
class MigColors {
  // Sky-cyan primary
  static const brand = Color(0xFF189BD0);
  static const brandDark = Color(0xFF0B5D84);
  static const brandDeep = Color(0xFF063D57);
  static const brandLight = Color(0xFF3BC7F0);
  static const skyTop = Color(0xFF34BEEA);
  static const skyBottom = Color(0xFF138BC2);

  // Vivid mig33 orange accent
  static const orange = Color(0xFFF37714);
  static const orangeTop = Color(0xFFFA8F28);
  static const orangeBottom = Color(0xFFDE5E06);

  // Pale ice-blue surfaces
  static const iceTop = Color(0xFFEAFAFE);
  static const iceBottom = Color(0xFFD5F1FB);
  static const iceBorder = Color(0xFFA5D9EC);
  static const bg = Color(0xFFF2F8FB);
  static const white = Color(0xFFFFFFFF);
  static const ink = Color(0xFF152935);
  static const muted = Color(0xFF5D7686);
  static const divider = Color(0xFFD8E8F0);

  // Presence dots
  static const online = Color(0xFF3BB54A);
  static const away = Color(0xFFF5A623);
  static const busy = Color(0xFFE74C3C);
  static const dnd = Color(0xFF9B2C2C);
  static const offline = Color(0xFFA7BAC6);

  // Royale Battle dark casino table
  static const rbBg = Color(0xFF111827);
  static const rbCard = Color(0xFF1B2436);
  static const rbBorder = Color(0xFF2B3750);
  static const rbRed = Color(0xFFEF4444);
  static const rbBlue = Color(0xFF3B82F6);
  static const rbGold = Color(0xFFF59E0B);

  // 6 Distinct Role Username Colors (matching web app exactly)
  static const roleSuperAdmin = Color(0xFF2FF924); // Neon green
  static const rolePlatformAdmin = Color(0xFF6D28D9); // Royal Violet
  static const roleAdmin = Color(0xFFBE185D); // Rose Magenta
  static const roleStaff = Color(0xFF0F766E); // Emerald Teal
  static const roleMod = Color(0xFFB45309); // Warm Amber
  static const roleSelf = Color(0xFF15803D); // Fresh Green
  static const roleUser = Color(0xFF1269B0); // Classic mig33 Blue
  static const roleBot = Color(0xFF0284C7); // Cyan Bot

  // Admin-chosen colours and badge pictures per role (Admin panel → Badges & Colours).
  static final Map<String, Color> _customColors = {};
  static final Map<String, String> _customBadges = {};

  static void applyRoleStyles(Map styles, String baseUrl) {
    _customColors.clear();
    _customBadges.clear();
    styles.forEach((tier, value) {
      if (value is! Map) return;
      final hex = RegExp(r'^#([0-9a-fA-F]{6})$').firstMatch('${value['color']}')?.group(1);
      if (hex != null) _customColors['$tier'] = Color(0xFF000000 | int.parse(hex, radix: 16));
      final badge = '${value['badge'] ?? ''}';
      if (badge.startsWith('/uploads/badges/')) _customBadges['$tier'] = '$baseUrl$badge';
    });
  }

  static Color? customColor(String tier) => _customColors[tier];
  static String? customBadge(String tier) => _customBadges[tier];

  static Color presenceColor(String status, {bool isOnline = true}) {
    if (!isOnline) return offline;
    switch (status) {
      case 'away':
        return away;
      case 'busy':
      case 'dnd':
        return dnd;
      default:
        return online;
    }
  }

  static String resolveRoleTier({
    String? role,
    String? roomRole,
    bool isBot = false,
  }) {
    if (isBot) return 'bot';
    switch (role) {
      case 'super_admin':
        return 'super_admin';
      case 'platform_admin':
        return 'platform_admin';
      case 'admin':
        return 'admin';
      case 'staff':
        return 'staff';
      case 'moderator':
        return 'moderator';
    }
    if (roomRole == 'admin' || roomRole == 'mod') return 'room_mod';
    return 'user';
  }

  static Color usernameColor({
    String? role,
    String? roomRole,
    bool isBot = false,
    bool isSelf = false,
  }) {
    final tier = resolveRoleTier(role: role, roomRole: roomRole, isBot: isBot);
    final custom = customColor(tier);
    if (custom != null && !(tier == 'user' && isSelf)) return custom;
    switch (tier) {
      case 'bot':
        return roleBot;
      case 'super_admin':
        return roleSuperAdmin;
      case 'platform_admin':
        return rolePlatformAdmin;
      case 'admin':
        return roleAdmin;
      case 'staff':
        return roleStaff;
      case 'moderator':
      case 'room_mod':
        return roleMod;
      default:
        return isSelf ? roleSelf : roleUser;
    }
  }

  static List<Color> roleBadgeGradient(String tier) {
    final custom = customColor(tier);
    if (custom != null) return [custom, custom];
    switch (tier) {
      case 'super_admin':
        return const [Color(0xFF2FF924), Color(0xFF2FF924)];
      case 'platform_admin':
        return const [Color(0xFF8B5CF6), Color(0xFF5B21B6)];
      case 'admin':
        return const [Color(0xFFEC4899), Color(0xFF9D174D)];
      case 'staff':
        return const [Color(0xFF14B8A6), Color(0xFF0F766E)];
      case 'moderator':
      case 'room_mod':
        return const [Color(0xFFF59E0B), Color(0xFFC2410C)];
      case 'bot':
        return const [Color(0xFF0EA5E9), Color(0xFF0369A1)];
      default:
        return const [Color(0xFF38BDF8), Color(0xFF0284C7)];
    }
  }

  static String roleLabel(String tier) {
    switch (tier) {
      case 'super_admin':
        return 'Super Admin';
      case 'platform_admin':
        return 'Platform Admin';
      case 'admin':
        return 'Admin';
      case 'staff':
        return 'Staff';
      case 'moderator':
        return 'Moderator';
      case 'room_mod':
        return 'Room Mod';
      case 'bot':
        return 'BOT';
      default:
        return 'Member';
    }
  }

  static List<Color> frameColors(String frame) {
    switch (frame) {
      case 'gold':
        return const [Color(0xFFFDE68A), Color(0xFFD97706), Color(0xFFF59E0B)];
      case 'silver':
        return const [Color(0xFFF1F5F9), Color(0xFF94A3B8), Color(0xFFE2E8F0)];
      case 'rosegold':
        return const [Color(0xFFFBCFE8), Color(0xFFEC4899), Color(0xFFFDA4AF)];
      case 'emerald':
        return const [Color(0xFF6EE7B7), Color(0xFF059669), Color(0xFF34D399)];
      case 'sapphire':
        return const [Color(0xFF93C5FD), Color(0xFF1D4ED8), Color(0xFF3B82F6)];
      case 'ruby':
        return const [Color(0xFFFCA5A5), Color(0xFFB91C1C), Color(0xFFEF4444)];
      case 'laurel':
        return const [Color(0xFFBEF264), Color(0xFF15803D), Color(0xFF84CC16)];
      case 'hearts':
        return const [Color(0xFFF9A8D4), Color(0xFFDB2777), Color(0xFFF43F5E)];
      case 'neon_cyan':
        return const [Color(0xFF67E8F9), Color(0xFF06B6D4), Color(0xFF22D3EE)];
      case 'neon_pink':
        return const [Color(0xFFF0ABFC), Color(0xFFD946EF), Color(0xFFEC4899)];
      case 'starlight':
        return const [Color(0xFFFEF08A), Color(0xFF6366F1), Color(0xFF38BDF8)];
      case 'galaxy':
        return const [Color(0xFFC084FC), Color(0xFF312E81), Color(0xFFEC4899)];
      case 'frost':
        return const [Color(0xFFE0F2FE), Color(0xFF0284C7), Color(0xFF7DD3FC)];
      case 'rainbow':
        return const [
          Color(0xFFEF4444),
          Color(0xFFF59E0B),
          Color(0xFF10B981),
          Color(0xFF3B82F6),
          Color(0xFF8B5CF6),
        ];
      case 'blaze':
        return const [Color(0xFFFDE047), Color(0xFFEA580C), Color(0xFFDC2626)];
      case 'wings':
        return const [Color(0xFFFFFFFF), Color(0xFF7DD3FC), Color(0xFF38BDF8)];
      case 'royal_crown':
        return const [Color(0xFFFEF08A), Color(0xFFEA580C), Color(0xFF9333EA)];
      default:
        return const [Colors.transparent, Colors.transparent];
    }
  }
}

/// Adaptive color tokens resolved from current Theme brightness (Light vs Night Slate — never full black).
class MigPalette {
  final bool isDark;
  final Color bg;
  final Color card;
  final Color raised;
  final Color ink;
  final Color muted;
  final Color border;
  final Color capsule;

  Color get surfaceSoft => raised;
  Color get divider => border;
  Color get brandText => isDark ? const Color(0xFF38BDF8) : MigColors.brandDark;

  const MigPalette._({
    required this.isDark,
    required this.bg,
    required this.card,
    required this.raised,
    required this.ink,
    required this.muted,
    required this.border,
    required this.capsule,
  });

  /// Palette for content drawn on the accent-coloured top bar (white ink, frosted fills).
  static const onAccent = MigPalette._(
    isDark: true,
    bg: Colors.transparent,
    card: Color(0x33FFFFFF),
    raised: Color(0x2EFFFFFF),
    ink: Colors.white,
    muted: Color(0xCCFFFFFF),
    border: Colors.transparent,
    capsule: Color(0x33FFFFFF),
  );

  static MigPalette of(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    if (dark) {
      return const MigPalette._(
        isDark: true,
        bg: Color(0xFF0F141E),
        card: Color(0xFF1D2433),
        raised: Color(0xFF252E3F),
        ink: Color(0xFFE5E7EB),
        muted: Color(0xFF9AA5B8),
        border: Color(0xFF2A3446),
        capsule: Color(0xFF1D2433),
      );
    }
    return const MigPalette._(
      isDark: false,
      bg: Color(0xFFF2F4F8),
      card: Color(0xFFFFFFFF),
      raised: Color(0xFFF1F3F7),
      ink: Color(0xFF111827),
      muted: Color(0xFF5B6475),
      border: Color(0xFFE3E7EE),
      capsule: Color(0xFFFFFFFF),
    );
  }
}

ThemeData buildMigLightTheme() {
  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: ColorScheme.fromSeed(
      seedColor: MigColors.brand,
      brightness: Brightness.light,
      primary: MigColors.brand,
      secondary: MigColors.orange,
      surface: MigColors.white,
    ),
    scaffoldBackgroundColor: const Color(0xFFF2F4F8),
    appBarTheme: const AppBarTheme(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      foregroundColor: Color(0xFF101828),
      elevation: 0,
      shape: Border(bottom: BorderSide(color: Color(0xFFECEEF2))),
      centerTitle: false,
      titleTextStyle: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF111827)),
    ),
    cardTheme: CardThemeData(
      color: MigColors.white,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: Color(0xFFE6EAF1)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE6EAF1))),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE6EAF1))),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: MigColors.brand, width: 1.8)),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}

ThemeData buildMigDarkTheme() {
  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: ColorScheme.fromSeed(
      seedColor: MigColors.brand,
      brightness: Brightness.dark,
      primary: const Color(0xFF38BDF8),
      secondary: MigColors.orangeTop,
      surface: const Color(0xFF1D2433),
    ),
    scaffoldBackgroundColor: const Color(0xFF0F141E),
    appBarTheme: const AppBarTheme(
      backgroundColor: Color(0xFF1D2433),
      foregroundColor: Color(0xFFEEF2F8),
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFFE5E7EB)),
    ),
    cardTheme: CardThemeData(
      color: const Color(0xFF1D2433),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: Color(0xFF2A3446)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFF0F141E),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF2A3446))),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF2A3446))),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF38BDF8), width: 1.8)),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}

ThemeData buildMigTheme() => buildMigLightTheme();

/// User-selectable theme color accents (mig33 Blue default + Orange, Green, Red, Purple).
class MigAccent {
  final String key;
  final String name;
  final Color primary;
  final Color dark;
  final Color light;

  const MigAccent({
    required this.key,
    required this.name,
    required this.primary,
    required this.dark,
    required this.light,
  });

  LinearGradient get gradient => LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [light, primary, dark],
      );

  Color get soft => primary.withValues(alpha: 0.13);

  static const List<MigAccent> all = [
    MigAccent(key: 'rose', name: 'Rose', primary: Color(0xFFF92756), dark: Color(0xFFD81F5A), light: Color(0xFFFF5C7D)),
    MigAccent(key: 'blue', name: 'Blue', primary: Color(0xFF00A6E8), dark: Color(0xFF0C78BE), light: Color(0xFF27C0F6)),
    MigAccent(key: 'orange', name: 'Orange', primary: Color(0xFFF36523), dark: Color(0xFFD64B10), light: Color(0xFFFF8547)),
    MigAccent(key: 'green', name: 'Green', primary: Color(0xFF22A854), dark: Color(0xFF15803D), light: Color(0xFF34C769)),
    MigAccent(key: 'red', name: 'Red', primary: Color(0xFFEF4444), dark: Color(0xFFC92A2A), light: Color(0xFFFB6666)),
    MigAccent(key: 'purple', name: 'Purple', primary: Color(0xFF8B5CF6), dark: Color(0xFF6D28D9), light: Color(0xFFA78BFA)),
  ];

  static MigAccent of(String key) {
    return all.firstWhere((a) => a.key == key, orElse: () => all[1]);
  }
}
