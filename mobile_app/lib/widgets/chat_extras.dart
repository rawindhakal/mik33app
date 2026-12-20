import 'package:flutter/material.dart';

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
