import 'package:flutter/material.dart';

import '../core/emoji_index.dart';
import '../core/theme.dart';

/// mig33's own small emojis. A message holds `:pack_mood:` and it is drawn inline with the text.
final emojiToken = RegExp(':(${emojiPacks.map((p) => p.$1).join('|')})_(${emojiMoods.join('|')}):');

String emojiAsset(String id) => 'assets/emojis/$id.png';

/// For one-line previews: replies, banners and notifications.
String emojiText(String text) => text.replaceAll(emojiToken, '🙂');

/// Swaps the tokens inside already styled text for their pictures.
List<InlineSpan> withEmojis(List<InlineSpan> spans, {double size = 22}) => [
      for (final span in spans) ..._split(span, size),
    ];

List<InlineSpan> _split(InlineSpan span, double size) {
  if (span is! TextSpan) return [span];
  final children = span.children == null ? null : withEmojis(span.children!, size: size);
  final text = span.text;
  if (text == null || !emojiToken.hasMatch(text)) {
    return [TextSpan(text: text, style: span.style, children: children, recognizer: span.recognizer)];
  }
  final parts = <InlineSpan>[];
  var last = 0;
  for (final m in emojiToken.allMatches(text)) {
    if (m.start > last) parts.add(TextSpan(text: text.substring(last, m.start)));
    parts.add(WidgetSpan(
      alignment: PlaceholderAlignment.middle,
      child: Image.asset(emojiAsset('${m[1]}_${m[2]}'), width: size, height: size, semanticLabel: '${m[1]} ${m[2]}'),
    ));
    last = m.end;
  }
  if (last < text.length) parts.add(TextSpan(text: text.substring(last)));
  return [TextSpan(style: span.style, children: [...parts, ...?children])];
}

/// Pack row on top, the ten faces of the chosen pack below.
class EmojiPicker extends StatefulWidget {
  final ValueChanged<String> onPick;
  const EmojiPicker({super.key, required this.onPick});

  @override
  State<EmojiPicker> createState() => _EmojiPickerState();
}

class _EmojiPickerState extends State<EmojiPicker> {
  static String _last = emojiPacks.first.$1;

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Column(
      children: [
        SizedBox(
          height: 52,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            children: [
              for (final (id, name) in emojiPacks)
                Tooltip(
                  message: name,
                  child: GestureDetector(
                    onTap: () => setState(() => _last = id),
                    child: Container(
                      width: 44,
                      margin: const EdgeInsets.only(right: 4),
                      padding: const EdgeInsets.all(7),
                      decoration: BoxDecoration(
                        color: id == _last ? pal.surfaceSoft : null,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: id == _last ? MigColors.brand : Colors.transparent),
                      ),
                      child: Image.asset(emojiAsset('${id}_happy')),
                    ),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: GridView.count(
            crossAxisCount: 5,
            padding: const EdgeInsets.all(10),
            children: [
              for (final mood in emojiMoods)
                InkWell(
                  onTap: () => widget.onPick(':${_last}_$mood:'),
                  borderRadius: BorderRadius.circular(12),
                  child: Center(child: Image.asset(emojiAsset('${_last}_$mood'), width: 40, height: 40)),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
