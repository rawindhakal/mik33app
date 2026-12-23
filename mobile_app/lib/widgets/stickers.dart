import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'emojis.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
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
        '${ApiService.currentBaseUrl}/api/extras/stickers/$id/img',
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
String stickerText(String text) => emojiText(text
    .replaceAll(_customToken, '🎭 Sticker')
    .replaceAll(_token, '🎭 Sticker')
    .replaceAll(RegExp(r'\[post:\d{1,9}\]'), '📰 Shared a post')
    .replaceAllMapped(RegExp(r'\[event:\d{1,9}(?:\|([^\]]*))?\]'), (m) => '🎟️ ${m[1] ?? 'Shared an event'}'));

String stickerUrl(String id) {
  final parts = id.split('_');
  return '${ApiService.currentBaseUrl}/stickers/${parts[0]}/${parts[1]}.webp';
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
  final ApiService api;
  /// The `/store/catalog` response.
  final Future<dynamic> catalog;
  final ValueChanged<String> onSend;
  const StickerPicker({super.key, required this.api, required this.catalog, required this.onSend});

  @override
  State<StickerPicker> createState() => _StickerPickerState();
}

class _StickerPickerState extends State<StickerPicker> {
  static const _mine = '__mine';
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
        final mine = _selected == _mine;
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
                  GestureDetector(
                    onTap: () => setState(() => _selected = _mine),
                    child: Container(
                      width: 50,
                      margin: const EdgeInsets.all(2),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: mine ? Theme.of(context).colorScheme.primary : pal.border, width: 2),
                      ),
                      child: const Text('⭐', style: TextStyle(fontSize: 24)),
                    ),
                  ),
                  for (final p in packs)
                    GestureDetector(
                      onTap: () => setState(() => _selected = p['code'] as String),
                      child: Container(
                        margin: const EdgeInsets.all(2),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: !mine && p['code'] == pack['code'] ? Theme.of(context).colorScheme.primary : pal.border, width: 2),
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
              child: Text(mine ? 'My stickers · tap to send, long-press to delete' : locked ? '${pack['name']} · ${stickerPrice(pack['price'])} cr in Store → Packs & Props' : '${pack['name']}',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: pal.ink)),
            ),
            if (mine) Expanded(child: _MyStickers(api: widget.api, onSend: widget.onSend))
            else Expanded(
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

/// Stickers the user made from their own photos.
class _MyStickers extends StatefulWidget {
  final ApiService api;
  final ValueChanged<String> onSend;
  const _MyStickers({required this.api, required this.onSend});

  @override
  State<_MyStickers> createState() => _MyStickersState();
}

class _MyStickersState extends State<_MyStickers> {
  late Future<Map<String, dynamic>> _list = widget.api.get('/extras/stickers/mine');
  void _reload() => setState(() {
    _list = widget.api.get('/extras/stickers/mine');
  });

  Future<void> _delete(String id) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete this sticker?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (yes != true) return;
    try {
      await widget.api.delete('/extras/stickers/$id');
    } catch (_) {}
    if (mounted) _reload();
  }

  Future<void> _make() async {
    final shot = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1024, maxHeight: 1024);
    if (shot == null || !mounted) return;
    final bytes = await shot.readAsBytes();
    if (!mounted) return;
    final caption = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('🎭 Make a sticker'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ClipRRect(borderRadius: BorderRadius.circular(28), child: Image.memory(bytes, width: 160, height: 160, fit: BoxFit.cover)),
              TextField(controller: caption, maxLength: 16, decoration: const InputDecoration(labelText: 'Caption (optional)')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save sticker')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      final png = await _render(bytes, caption.text.trim());
      await widget.api.post('/extras/stickers', {'image': 'data:image/png;base64,${base64Encode(png)}'});
      if (mounted) _reload();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'.replaceFirst('Exception: ', ''))));
    }
  }

  /// The same 256px sticker the web makes: square crop, rounded corners, white edge, caption.
  Future<Uint8List> _render(Uint8List bytes, String caption) async {
    final codec = await ui.instantiateImageCodec(bytes);
    final img = (await codec.getNextFrame()).image;
    final rec = ui.PictureRecorder();
    final canvas = Canvas(rec);
    final box = RRect.fromRectAndRadius(const Rect.fromLTWH(8, 8, 240, 240), const Radius.circular(36));
    final side = img.width < img.height ? img.width.toDouble() : img.height.toDouble();
    canvas.save();
    canvas.clipRRect(box);
    canvas.drawImageRect(img, Rect.fromLTWH((img.width - side) / 2, (img.height - side) / 2, side, side), box.outerRect, Paint()..filterQuality = FilterQuality.high);
    canvas.restore();
    canvas.drawRRect(box, Paint()..style = PaintingStyle.stroke..strokeWidth = 8..color = Colors.white);
    if (caption.isNotEmpty) {
      for (final paint in [Paint()..style = PaintingStyle.stroke..strokeWidth = 8..strokeJoin = StrokeJoin.round..color = Colors.black, Paint()..color = Colors.white]) {
        final text = TextPainter(
          text: TextSpan(text: caption, style: TextStyle(fontSize: 30, fontWeight: FontWeight.w900, foreground: paint)),
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.center,
          maxLines: 1,
          ellipsis: '…',
        )..layout(minWidth: 232, maxWidth: 232);
        text.paint(canvas, Offset(12, 232 - text.height));
      }
    }
    final out = await rec.endRecording().toImage(256, 256);
    return (await out.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
    future: _list,
    builder: (context, snap) {
      if (!snap.hasData) return Center(child: snap.hasError ? const Text('Could not load your stickers') : const CircularProgressIndicator());
      final list = ((snap.data!['stickers'] as List?) ?? const []).cast<Map>();
      return GridView.count(
        crossAxisCount: 4,
        padding: const EdgeInsets.all(8),
        children: [
          InkWell(onTap: _make, child: const Center(child: Icon(Icons.add_circle_outline, size: 36))),
          for (final s in list)
            InkWell(
              onTap: () => widget.onSend('[cs:${s['id']}]'),
              onLongPress: () => _delete('${s['id']}'),
              child: Padding(padding: const EdgeInsets.all(4), child: CustomStickerImage('${s['id']}', size: 72)),
            ),
        ],
      );
    },
  );
}
