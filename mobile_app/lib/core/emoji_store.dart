import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'classic_emoji_index.dart';

typedef EmojiPack = (String, String, List<String>);

/// The emoji packs live on the server (`/emojis/manifest.json`), so new packs and faces reach every
/// phone that has this version without a new APK. The packs that shipped inside the app are the
/// fallback while offline, and downloaded pictures are kept on the phone.
class EmojiStore extends ChangeNotifier {
  EmojiStore._();
  static final EmojiStore I = EmojiStore._();

  static const _manifestKey = 'emo_manifest_v1';
  static const _imgPrefix = 'emo_img_';

  List<EmojiPack> packs = List.of(classicPacks);
  Set<String> ids = _idsOf(classicPacks);
  String _base = '';
  String _version = '';
  final Set<String> _bundled = _idsOf(classicPacks);
  final Map<String, Future<Uint8List?>> _bytes = {};

  static Set<String> _idsOf(List<EmojiPack> packs) => {
    for (final (id, _, keys) in packs)
      for (final k in keys) '${id}_$k',
  };

  bool isBundled(String id) => _bundled.contains(id);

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
    final prefs = await SharedPreferences.getInstance();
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

  /// Picture bytes for faces that did not ship in the APK: from the phone if saved, else downloaded once.
  Future<Uint8List?> bytes(String id) => _bytes.putIfAbsent(id, () async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString('$_imgPrefix$id');
    if (saved != null) return base64Decode(saved);
    if (_base.isEmpty) return null;
    try {
      final res = await http
          .get(Uri.parse('$_base/emojis/c/$id.png'))
          .timeout(const Duration(seconds: 10));
      if (res.statusCode != 200 || res.bodyBytes.isEmpty) return null;
      await prefs.setString('$_imgPrefix$id', base64Encode(res.bodyBytes));
      return res.bodyBytes;
    } catch (_) {
      _bytes.remove(id);
      return null;
    }
  });
}
