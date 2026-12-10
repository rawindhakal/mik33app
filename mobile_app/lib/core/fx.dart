import 'package:flutter/services.dart';

/// Sounds and vibration. The WAV files come from scripts/gen-sounds.py.
class Fx {
  static const _channel = MethodChannel('mig33/fx');
  static const _buzz = <String, List<int>>{
    'bet': [25],
    'card': [12],
    'start': [40],
    'turn': [60, 50, 60],
    'tick': [15],
    'win': [50, 60, 50, 60, 160],
    'lose': [120],
    'message': [18],
  };

  static bool gameSounds = true;
  static bool notifySound = true;
  static bool vibration = true;
  static final _lastPlayed = <String, int>{};

  static Future<void> play(String name) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    if (now - (_lastPlayed[name] ?? 0) < 400) return; // one event can arrive twice
    _lastPlayed[name] = now;
    try {
      if (name == 'message' || name == 'notify' ? notifySound : gameSounds) {
        await _channel.invokeMethod('play', name);
      }
      if (vibration) await _channel.invokeMethod('vibrate', _buzz[name] ?? const [20]);
    } on MissingPluginException {
      // Platforms without the native side (tests, desktop) stay quiet.
    } on PlatformException {
      // A device that cannot play or vibrate should not break the app.
    }
  }

  /// A game bot announcing that this person won.
  static bool isMyWin(String text, String? username) {
    if (username == null || username.isEmpty) return false;
    return RegExp('\\*${RegExp.escape(username)}\\*[^\\n]*\\bwins\\b').hasMatch(text);
  }
}
