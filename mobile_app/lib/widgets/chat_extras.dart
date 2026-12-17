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

const _themeNames = {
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

/// Theme, disappearing-message timer and entry effect for this chat.
Future<void> showChatTools(BuildContext context, AppState app, int roomId) async {
  Map<String, dynamic> dis = {'secs': 0, 'canSet': false, 'options': <dynamic>[]};
  Map<String, dynamic> fx = {'equipped': '', 'fx': <dynamic>[]};
  try {
    dis = await app.api.get('/extras/rooms/$roomId/disappear');
    fx = await app.api.get('/extras/entry-fx');
  } catch (_) {}
  if (!context.mounted) return;
  final pal = MigPalette.of(context);
  int secs = (dis['secs'] as num?)?.toInt() ?? 0;
  String equipped = fx['equipped']?.toString() ?? '';
  String? error;
  String lab(int s) => s == 0 ? 'Off' : s < 60 ? '${s}s' : s < 3600 ? '${s ~/ 60} min' : s < 86400 ? '${s ~/ 3600} hour' : '1 day';

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: pal.card,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSt) {
        Widget chip(String label, bool on, VoidCallback tap) => Padding(
              padding: const EdgeInsets.only(right: 6, bottom: 6),
              child: ChoiceChip(label: Text(label), selected: on, onSelected: (_) => tap()),
            );
        Widget head(String t) => Padding(padding: const EdgeInsets.only(top: 12, bottom: 6), child: Text(t, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)));
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('🎨 Chat tools', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 17)),
                head('Chat theme'),
                Wrap(children: [
                  for (final e in _themeNames.entries)
                    chip(e.value, app.chatTheme == e.key, () async {
                      try {
                        await app.api.put('/extras/theme', {'theme': e.key});
                        app.setChatThemeLocal(e.key);
                        setSt(() => error = null);
                      } catch (err) {
                        setSt(() => error = err.toString());
                      }
                    }),
                ]),
                if (dis['canSet'] == true) ...[
                  head('⏳ Disappearing messages'),
                  Wrap(children: [
                    for (final o in (dis['options'] as List))
                      chip(lab((o as num).toInt()), secs == o.toInt(), () async {
                        try {
                          await app.api.put('/extras/rooms/$roomId/disappear', {'secs': o.toInt()});
                          setSt(() { secs = o.toInt(); error = null; });
                        } catch (err) {
                          setSt(() => error = err.toString());
                        }
                      }),
                  ]),
                  Text('New messages in this chat vanish after the timer.', style: TextStyle(color: pal.muted, fontSize: 12)),
                ],
                head('✨ Entry effect'),
                Wrap(children: [
                  chip('None', equipped.isEmpty, () async {
                    try {
                      await app.api.post('/extras/entry-fx/none');
                      setSt(() { equipped = ''; error = null; });
                    } catch (err) {
                      setSt(() => error = err.toString());
                    }
                  }),
                  for (final f in (fx['fx'] as List))
                    chip('${f['icon']} ${f['name']}${f['owned'] == true ? '' : ' · ${f['price']}'}', equipped == f['code'], () async {
                      try {
                        await app.api.post('/extras/entry-fx/${f['code']}');
                        setSt(() { equipped = f['code'].toString(); f['owned'] = true; error = null; });
                      } catch (err) {
                        setSt(() => error = err.toString());
                      }
                    }),
                ]),
                if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, style: const TextStyle(color: Colors.redAccent))),
              ],
            ),
          ),
        );
      },
    ),
  );
}
