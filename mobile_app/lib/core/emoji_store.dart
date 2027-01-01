import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show ChangeNotifier;
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'classic_emoji_index.dart';
import 'emoji_index.dart';
import 'server_files.dart';

typedef EmojiPack = (String, String, List<String>);

/// The emoji packs live on the server (`/emojis/manifest.json`), so new packs and faces reach every
/// phone that has this version without a new APK. The pictures are not inside the APK: they are
/// downloaded once and kept on the phone (see [ServerFiles]).
class EmojiStore extends ChangeNotifier {
  EmojiStore._();
  static final EmojiStore I = EmojiStore._();

  static const _manifestKey = 'emo_manifest_v1';

  List<EmojiPack> packs = List.of(classicPacks);
  Set<String> ids = _idsOf(classicPacks);
  String _base = '';
  String _version = '';

  static Set<String> _idsOf(List<EmojiPack> packs) => {
    for (final (id, _, keys) in packs)
      for (final k in keys) '${id}_$k',
  };

  void _apply(Map<String, dynamic> m) {
    final list = <EmojiPack>[];
    for (final p in (m['packs'] as List? ?? const [])) {
      if (p is! Map) continue;
      final keys = [for (final k in (p['keys'] as List? ?? const [])) '$k'];
      if (keys.isEmpty) continue;
      list.add(('${p['id']}', '${p['name']}', keys));
    }
    if (list.isEmpty) return;
    packs = list;
    ids = _idsOf(list);
    _version = '${m['version'] ?? ''}';
    notifyListeners();
  }

  Future<void> load(String baseUrl) async {
    _base = baseUrl.replaceAll(RegExp(r'/$'), '');
    ServerFiles.I.base = _base;
    final prefs = await SharedPreferences.getInstance();
    // Older versions kept pictures in preferences; they are files now.
    for (final k in prefs.getKeys().where((k) => k.startsWith('emo_img_')).toList()) {
      await prefs.remove(k);
    }
    final saved = prefs.getString(_manifestKey);
    if (saved != null) {
      try {
        _apply(jsonDecode(saved) as Map<String, dynamic>);
      } catch (_) {}
    }
    try {
      final res = await http
          .get(Uri.parse('$_base/emojis/manifest.json'))
          .timeout(const Duration(seconds: 8));
      if (res.statusCode != 200) return;
      final m = jsonDecode(res.body) as Map<String, dynamic>;
      if ('${m['version']}' != _version) {
        _apply(m);
        await prefs.setString(_manifestKey, res.body);
      }
    } catch (_) {}
  }

  /// Where a face lives on the server: the classic packs are in their own folder.
  String path(String id) => ids.contains(id) ? 'emojis/c/$id.png' : 'emojis/$id.png';

  /// Everything to have on the phone, fetched in the background after the app opens.
  List<String> get allPaths => [
    for (final (pack, _) in emojiPacks)
      for (final mood in emojiMoods) path('${pack}_$mood'),
    for (final id in ids) path(id),
  ];
}
