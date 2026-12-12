/// Single source of truth for the Flutter mobile app version (auto-synced by scripts/release.sh).
class AppVersion {
  static const String version = '1.0.0-beta.33';
  static const int buildNumber = 33;
  static const String channel = 'beta';
  static const bool isBeta = true;
  static String get badgeLabel => isBeta ? 'BETA v$version' : 'v$version';
}
