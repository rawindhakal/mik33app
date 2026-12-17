import 'emojis.dart';
import 'package:flutter/material.dart';
import '../core/api_service.dart';
import '../core/theme.dart';

/// Animated sticker packs sold in migStore. A sticker travels as a message holding only its token.
final _token = RegExp(r'\[st:([a-z]+)_(\d{1,2})\]');

final _customToken = RegExp(r'\[cs:(\d{1,9})\]');

/// A sticker the user made from a photo: `[cs:ID]`.
String? customStickerId(String content) {
  final match = _customToken.firstMatch(content);
  return match != null && match[0] == content ? match[1] : null;
}

class CustomStickerImage extends StatelessWidget {
  final String id;
  final double size;
  const CustomStickerImage(this.id, {super.key, this.size = 120});

  @override
  Widget build(BuildContext context) => Image.network(
        '${ApiService.defaultBaseUrl}/api/extras/stickers/$id/img',
        width: size,
        height: size,
        fit: BoxFit.contain,
        semanticLabel: 'Sticker',
        errorBuilder: (_, _, _) => SizedBox(width: size, height: size, child: const Center(child: Text('🎭'))),
      );
}

String? stickerId(String content) {
  final match = _token.firstMatch(content);
  return match != null && match[0] == content ? '${match[1]}_${match[2]}' : null;
}

String stickerPrice(dynamic price) => '${(price as num) ~/ 100000} lakh';

/// For one-line previews: replies and notifications.
String stickerText(String text) => emojiText(text.replaceAll(_customToken, '🎭 Sticker').replaceAll(_token, '🎭 Sticker'));

String stickerUrl(String id) {
  final parts = id.split('_');
  return '${ApiService.defaultBaseUrl}/stickers/${parts[0]}/${parts[1]}.webp';
}

class StickerImage extends StatelessWidget {
  final String id;
  final double size;
  const StickerImage(this.id, {super.key, this.size = 120});

  @override
  Widget build(BuildContext context) => Image.network(
        stickerUrl(id),
        width: size,
        height: size,
        fit: BoxFit.contain,
        semanticLabel: 'Sticker',
        errorBuilder: (_, _, _) => SizedBox(width: size, height: size, child: const Center(child: Text('🎭'))),
      );
}

/// Pack strip and stickers for the emoticon sheet. Locked packs can be looked at, not sent.
class StickerPicker extends StatefulWidget {
  /// The `/store/catalog` response.
  final Future<dynamic> catalog;
  final ValueChanged<String> onSend;
  const StickerPicker({super.key, required this.catalog, required this.onSend});

  @override
  State<StickerPicker> createState() => _StickerPickerState();
}

class _StickerPickerState extends State<StickerPicker> {
  String? _selected;

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return FutureBuilder<dynamic>(
      future: widget.catalog,
      builder: (context, snap) {
        if (snap.hasError) return Center(child: Text('Could not load stickers', style: TextStyle(color: pal.muted)));
        if (!snap.hasData) return const Center(child: CircularProgressIndicator());
        final data = snap.data as Map;
        final owned = (((data['owned'] as Map?)?['emotePacks'] as List?) ?? const []).toSet();
        final packs = ((data['stickerPacks'] as List?) ?? const []).cast<Map>().toList()
          ..sort((a, b) => (owned.contains(b['code']) ? 1 : 0) - (owned.contains(a['code']) ? 1 : 0));
        if (packs.isEmpty) return const SizedBox.shrink();
        final pack = packs.firstWhere((p) => p['code'] == _selected, orElse: () => packs.first);
        final locked = !owned.contains(pack['code']);
        final items = (pack['items'] as List).cast<Map>();
        return Column(
          children: [
            SizedBox(
              height: 54,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 8),
                children: [
                  for (final p in packs)
                    GestureDetector(
                      onTap: () => setState(() => _selected = p['code'] as String),
                      child: Container(
                        margin: const EdgeInsets.all(2),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: p['code'] == pack['code'] ? Theme.of(context).colorScheme.primary : pal.border, width: 2),
                        ),
                        child: Stack(
                          children: [
                            StickerImage((p['items'] as List).first['id'] as String, size: 46),
                            if (!owned.contains(p['code'])) const Positioned(right: 0, bottom: 0, child: Text('🔒', style: TextStyle(fontSize: 10))),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Text(locked ? '${pack['name']} · ${stickerPrice(pack['price'])} cr in Store → Packs & Props' : '${pack['name']}',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: pal.ink)),
            ),
            Expanded(
              child: Opacity(
                opacity: locked ? 0.55 : 1,
                child: GridView.count(
                  crossAxisCount: 4,
                  padding: const EdgeInsets.all(8),
                  children: [
                    for (final item in items)
                      InkWell(
                        onTap: locked ? null : () => widget.onSend('[st:${item['id']}]'),
                        child: StickerImage(item['id'] as String, size: 72),
                      ),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}
