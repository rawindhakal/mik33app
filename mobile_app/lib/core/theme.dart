import 'package:flutter/material.dart';

/// Authentic classic mivoo color palette & role styling.
class MigColors {
  // Sky-cyan primary
  static const brand = Color(0xFFE11D48);
  static const brandDark = Color(0xFF9F1239);
  static const brandDeep = Color(0xFF5B21B6);
  static const brandLight = Color(0xFFFF2E63);
  static const skyTop = Color(0xFFFF2E63);
  static const skyBottom = Color(0xFF8B5CF6);

  // Vivid mivoo orange accent
  static const orange = Color(0xFF7C3AED);
  static const orangeTop = Color(0xFF8B5CF6);
  static const orangeBottom = Color(0xFF5B21B6);

  // Pale ice-blue surfaces
  static const iceTop = Color(0xFFF6F7FB);
  static const iceBottom = Color(0xFFECEEF6);
  static const iceBorder = Color(0xFFE2E5F1);
  static const bg = Color(0xFFF6F7FB);
  static const white = Color(0xFFFFFFFF);
  static const ink = Color(0xFF0F172A);
  static const muted = Color(0xFF475569);
  static const divider = Color(0xFFE2E5F1);

  // Presence dots
  static const online = Color(0xFF65C90A);
  static const away = Color(0xFFFFB800);
  static const busy = Color(0xFFFF2E63);
  static const dnd = Color(0xFFFF2E63);
  static const offline = Color(0xFF64748B);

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
  static const roleUser = Color(0xFF1269B0); // Classic mivoo Blue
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

  /// Founder, membership, merchant and new-user badges by user id, from the server.
  static Map<String, dynamic> roleMembers = const {};

  /// The role spec's colours and names; an admin can still recolour any of them.
  static const Map<String, (Color, String)> specRoles = {
    'founder': (Color(0xFFD4AF37), 'Founder / Owner'),
    'super_admin': (Color(0xFFDC2626), 'Super Admin'),
    'platform_admin': (Color(0xFFEA580C), 'Administrator'),
    'staff': (Color(0xFF0F766E), 'Staff'),
    'moderator': (Color(0xFF9333EA), 'Global Moderator'),
    'country_admin': (Color(0xFFDB2777), 'Country Administrator'),
    'country_mod': (Color(0xFF0891B2), 'Country Moderator'),
    'support': (Color(0xFF64748B), 'Customer Support'),
    'merchant_manager': (Color(0xFF92400E), 'Merchant Manager'),
    'merchant': (Color(0xFF16A34A), 'Merchant'),
    'room_owner': (Color(0xFF2563EB), 'Room Owner'),
    'room_mod': (Color(0xFF0D9488), 'Room Moderator'),
    'game_master': (Color(0xFF6366F1), 'Game Master'),
    'ambassador': (Color(0xFFE11D48), 'Ambassador'),
    'vip_plus': (Color(0xFFCA8A04), 'VIP Plus'),
    'vip': (Color(0xFF7C3AED), 'VIP'),
    'verified': (Color(0xFF008BCB), 'Verified User'),
    'new_user': (Color(0xFF9CA3AF), 'New User'),
    'bot': (Color(0xFF475569), 'Bot / System'),
  };
  static const _globalRoles = ['super_admin', 'platform_admin', 'staff', 'moderator', 'country_admin', 'country_mod', 'support'];

  static String resolveRoleTier({
    String? role,
    String? roomRole,
    bool isBot = false,
    int? userId,
  }) {
    if (isBot) return 'bot';
    final held = userId == null ? null : roleMembers['$userId']?.toString();
    if (held == 'founder') return 'founder';
    final global = role == 'admin' ? 'platform_admin' : role; // an old name for Administrator
    if (_globalRoles.contains(global)) return global!;
    if (roomRole == 'admin') return 'room_owner';
    if (roomRole == 'mod') return 'room_mod';
    return held ?? 'user';
  }

  static Color usernameColor({
    String? role,
    String? roomRole,
    bool isBot = false,
    bool isSelf = false,
    int? userId,
  }) {
    final tier = resolveRoleTier(role: role, roomRole: roomRole, isBot: isBot, userId: userId);
    final custom = customColor(tier);
    if (custom != null && !(tier == 'user' && isSelf)) return custom;
    return specRoles[tier]?.$1 ?? (isSelf ? roleSelf : roleUser);
  }

  static List<Color> roleBadgeGradient(String tier) {
    final color = customColor(tier) ?? specRoles[tier]?.$1;
    return color == null ? const [Color(0xFF38BDF8), Color(0xFF0284C7)] : [color, color];
  }

  static String roleLabel(String tier) => specRoles[tier]?.$2 ?? 'Regular User';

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
  Color get brandText => isDark ? const Color(0xFF00E5FF) : const Color(0xFF0284C7);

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
        bg: Color(0xFF09090F),
        card: Color(0xFF12131E),
        raised: Color(0xFF1B1D2E),
        ink: Color(0xFFF8FAFC),
        muted: Color(0xFF94A3B8),
        border: Color(0xFF262942),
        capsule: Color(0xFF12131E),
      );
    }
    return const MigPalette._(
      isDark: false,
      bg: Color(0xFFF6F7FB),
      card: Color(0xFFFFFFFF),
      raised: Color(0xFFECEEF6),
      ink: Color(0xFF0F172A),
      muted: Color(0xFF475569),
      border: Color(0xFFE2E5F1),
      capsule: Color(0xFFFFFFFF),
    );
  }
}

ThemeData buildMigLightTheme() {
  return ThemeData(
    useMaterial3: true,
    fontFamily: 'PlusJakartaSans',
    brightness: Brightness.light,
    colorScheme: ColorScheme.fromSeed(
      seedColor: MigColors.brand,
      brightness: Brightness.light,
      onPrimary: Colors.white,
      secondaryContainer: const Color(0xFFFFE0E8),
      onSecondaryContainer: const Color(0xFF9F1239),
      outline: const Color(0xFFE2E5F1),
      outlineVariant: const Color(0xFFE2E5F1),
      surfaceContainerLow: const Color(0xFFFFFFFF),
      surfaceContainer: const Color(0xFFFFFFFF),
      surfaceContainerHigh: const Color(0xFFFFFFFF),
      primary: MigColors.brand,
      secondary: MigColors.orange,
      surface: MigColors.white,
    ),
    scaffoldBackgroundColor: const Color(0xFFF6F7FB),
    appBarTheme: const AppBarTheme(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      foregroundColor: Color(0xFF0F172A),
      elevation: 0,
      shape: Border(bottom: BorderSide(color: Color(0xFFE2E5F1))),
      centerTitle: false,
      titleTextStyle: TextStyle(fontFamily: 'SpaceGrotesk', fontVariations: [FontVariation('wght', 700)], fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
    ),
    cardTheme: CardThemeData(
      color: MigColors.white,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: Color(0xFFE2E5F1)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E5F1))),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E5F1))),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: MigColors.brand, width: 1.8)),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)))),
    elevatedButtonTheme: ElevatedButtonThemeData(style: ElevatedButton.styleFrom(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)))),
    bottomSheetTheme: const BottomSheetThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24)))),
    switchTheme: SwitchThemeData(thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : null)),
    timePickerTheme: const TimePickerThemeData(dayPeriodColor: Color(0x4DFF2E63)),
  );
}

ThemeData buildMigDarkTheme() {
  return ThemeData(
    useMaterial3: true,
    fontFamily: 'PlusJakartaSans',
    brightness: Brightness.dark,
    colorScheme: ColorScheme.fromSeed(
      seedColor: MigColors.brand,
      brightness: Brightness.dark,
      onPrimary: Colors.white,
      secondaryContainer: const Color(0xFF3A1830),
      onSecondaryContainer: const Color(0xFFFFD9E2),
      outline: const Color(0xFF262942),
      outlineVariant: const Color(0xFF262942),
      surfaceContainerLow: const Color(0xFF12131E),
      surfaceContainer: const Color(0xFF12131E),
      surfaceContainerHigh: const Color(0xFF1B1D2E),
      primary: const Color(0xFFFF2E63),
      secondary: MigColors.orangeTop,
      surface: const Color(0xFF12131E),
    ),
    scaffoldBackgroundColor: const Color(0xFF09090F),
    appBarTheme: const AppBarTheme(
      backgroundColor: Color(0xFF12131E),
      foregroundColor: Color(0xFFF8FAFC),
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(fontFamily: 'SpaceGrotesk', fontVariations: [FontVariation('wght', 700)], fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFFF8FAFC)),
    ),
    cardTheme: CardThemeData(
      color: const Color(0xFF12131E),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: Color(0xFF262942)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFF09090F),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFF262942))),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFF262942))),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFFF2E63), width: 1.8)),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)))),
    elevatedButtonTheme: ElevatedButtonThemeData(style: ElevatedButton.styleFrom(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)))),
    bottomSheetTheme: const BottomSheetThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24)))),
    switchTheme: SwitchThemeData(thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : null)),
    timePickerTheme: const TimePickerThemeData(dayPeriodColor: Color(0x4DFF2E63)),
  );
}

ThemeData buildMigTheme() => buildMigLightTheme();

/// User-selectable theme color accents (mivoo Blue default + Orange, Green, Red, Purple).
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
    MigAccent(key: 'zokko', name: 'mivoo', primary: Color(0xFFFF2E63), dark: Color(0xFF8B5CF6), light: Color(0xFFFF2E63)),
    MigAccent(key: 'rose', name: 'Rose', primary: Color(0xFFF92756), dark: Color(0xFFD81F5A), light: Color(0xFFFF5C7D)),
    MigAccent(key: 'orange', name: 'Orange', primary: Color(0xFFF36523), dark: Color(0xFFD64B10), light: Color(0xFFFF8547)),
    MigAccent(key: 'green', name: 'Green', primary: Color(0xFF22A854), dark: Color(0xFF15803D), light: Color(0xFF34C769)),
    MigAccent(key: 'red', name: 'Red', primary: Color(0xFFEF4444), dark: Color(0xFFC92A2A), light: Color(0xFFFB6666)),
    MigAccent(key: 'purple', name: 'Purple', primary: Color(0xFF8B5CF6), dark: Color(0xFF6D28D9), light: Color(0xFFA78BFA)),
  ];

  static MigAccent of(String key) {
    return all.firstWhere((a) => a.key == key, orElse: () => all[0]);
  }
}
