import 'package:flutter/material.dart';

import '../core/app_state.dart';
import '../core/theme.dart';

/// Which writing system a text is mostly in: latin, deva (Nepali/Hindi), arabic, cjk, other. Null when it has no letters.
String? scriptOf(String raw) {
  final t = raw
      .replaceAll(RegExp(r':[a-z]{2}_[a-z]+:'), ' ')
      .replaceAll(RegExp(r'\([a-z0-9_]+\)'), ' ')
      .replaceAll(RegExp(r'\[[a-z]+:[^\]]*\]'), ' ')
      .replaceAll(RegExp(r'https?://\S+|@\w+'), ' ');
  final n = <String, int>{};
  for (final r in t.runes) {
    String? k;
    if ((r >= 0x41 && r <= 0x5A) || (r >= 0x61 && r <= 0x7A) || (r >= 0xC0 && r <= 0x24F)) {
      k = 'latin';
    } else if (r >= 0x900 && r <= 0x97F) {
      k = 'deva';
    } else if ((r >= 0x600 && r <= 0x6FF) || (r >= 0x750 && r <= 0x77F)) {
      k = 'arabic';
    } else if ((r >= 0x4E00 && r <= 0x9FFF) || (r >= 0x3040 && r <= 0x30FF) || (r >= 0xAC00 && r <= 0xD7AF)) {
      k = 'cjk';
    } else if (r >= 0x400 && r <= 0x4FF) {
      k = 'other';
    }
    if (k != null) n[k] = (n[k] ?? 0) + 1;
  }
  if (n.isEmpty) return null;
  final best = n.entries.reduce((a, b) => a.value >= b.value ? a : b);
  return best.value >= 3 ? best.key : null;
}

/// Worth translating? Only when the message is written in another script than the language you read.
bool needsTranslation(String text, String lang) {
  final s = scriptOf(text);
  if (s == null) return false;
  final mine = lang == 'en' ? 'latin' : 'deva';
  return s != mine;
}

final Map<String, String> _cache = {};
final Map<String, Future<String?>> _pending = {};

Future<String?> translateText(AppState app, String text, String lang) {
  final key = '$lang:$text';
  final hit = _cache[key];
  if (hit != null) return Future.value(hit);
  return _pending[key] ??= app.api.post('/extras/translate', {'text': text, 'to': lang}).then<String?>((r) {
    final out = (r['text'] ?? '').toString();
    if (out.isNotEmpty) _cache[key] = out;
    return out.isEmpty ? null : out;
  }).catchError((_) => null).whenComplete(() => _pending.remove(key));
}

/// The small "🌐 …" line shown under a message that was translated for you.
class TranslatedLine extends StatefulWidget {
  final AppState app;
  final String text;
  const TranslatedLine({super.key, required this.app, required this.text});

  @override
  State<TranslatedLine> createState() => _TranslatedLineState();
}

class _TranslatedLineState extends State<TranslatedLine> {
  String? _out;

  @override
  void initState() {
    super.initState();
    translateText(widget.app, widget.text, widget.app.translateLang).then((v) {
      if (mounted && v != null) setState(() => _out = v);
    });
  }

  @override
  Widget build(BuildContext context) {
    final out = _out;
    if (out == null) return const SizedBox.shrink();
    final pal = MigPalette.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 1, 8, 4),
      child: Text('🌐 $out', style: TextStyle(color: pal.muted, fontSize: 13, fontStyle: FontStyle.italic)),
    );
  }
}
