import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';

/// Accent colour of each chat theme ('' = classic).
const Map<String, Color> chatThemeColors = {
  'sunset': Color(0xFFF97316),
  'ocean': Color(0xFF0EA5E9),
  'forest': Color(0xFF16A34A),
  'neon': Color(0xFF7C3AED),
  'rose': Color(0xFFE11D48),
  'midnight': Color(0xFF334155),
  'gold': Color(0xFFCA8A04),
};

const chatThemeNames = {
  '': 'Classic',
  'sunset': 'Sunset',
  'ocean': 'Ocean',
  'forest': 'Forest',
  'neon': 'Neon',
  'rose': 'Rose',
  'midnight': 'Midnight',
  'gold': 'Gold',
};

/// Soft gradient behind the messages; tinted lightly so text stays readable in light and dark mode.
BoxDecoration chatBackground(String theme, Color base, bool isDark) {
  final accent = chatThemeColors[theme];
  if (accent == null) return BoxDecoration(color: base);
  return BoxDecoration(
    gradient: LinearGradient(
      begin: Alignment.topCenter,
      end: Alignment.bottomCenter,
      colors: [base, Color.lerp(base, accent, isDark ? 0.5 : 0.22)!],
    ),
  );
}

/// Translates one message with the server (only that text is sent) and shows the result.
Future<void> translateMessage(BuildContext context, AppState app, String text) async {
  final pal = MigPalette.of(context);
  final messenger = ScaffoldMessenger.maybeOf(context);
  try {
    final r = await app.api.post('/extras/translate', {'text': text, 'to': 'en'});
    if (!context.mounted) return;
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: Text('🌐 Translation', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 16)),
        content: SelectableText(r['text']?.toString() ?? '', style: TextStyle(color: pal.ink)),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
      ),
    );
  } catch (e) {
    messenger?.showSnackBar(SnackBar(content: Text(e.toString())));
  }
}
