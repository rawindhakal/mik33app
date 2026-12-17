import 'package:flutter/material.dart';

import '../core/classic_emoji_index.dart';
import '../core/emoji_index.dart';
import '../core/theme.dart';

/// mig33's own small emojis. A message holds `:pack_mood:` and it is drawn inline with the text.
final emojiToken = RegExp(':(${emojiPacks.map((p) => p.$1).join('|')})_(${emojiMoods.join('|')}):');

final _classicTok = RegExp(r':([a-z]{2}_[a-z]+):');
final Set<String> _classicIds = {for (final (id, _, keys) in classicPacks) for (final k in keys) '${id}_$k'};
final _anyToken = RegExp('${emojiToken.pattern}|${_classicTok.pattern}');
String emojiAsset(String id) => _classicIds.contains(id) ? 'assets/emojis/c/$id.png' : 'assets/emojis/$id.png';
bool _isMatch(Match m) => m[1] != null || _classicIds.contains(m[3]);

/// For one-line previews: replies, banners and notifications.
String emojiText(String text) => text.replaceAllMapped(_anyToken, (m) => _isMatch(m) ? '🙂' : m[0]!);

/// Swaps the tokens inside already styled text for their pictures.
List<InlineSpan> withEmojis(List<InlineSpan> spans, {double size = 22}) => [
      for (final span in spans) ..._split(span, size),
    ];

List<InlineSpan> _split(InlineSpan span, double size) {
  if (span is! TextSpan) return [span];
  final children = span.children == null ? null : withEmojis(span.children!, size: size);
  final text = span.text;
  if (text == null || !_anyToken.allMatches(text).any(_isMatch)) {
    return [TextSpan(text: text, style: span.style, children: children, recognizer: span.recognizer)];
  }
  final parts = <InlineSpan>[];
  var last = 0;
  for (final m in _anyToken.allMatches(text)) {
    if (!_isMatch(m)) continue;
    if (m.start > last) parts.add(TextSpan(text: text.substring(last, m.start)));
    final id = m[3] ?? '${m[1]}_${m[2]}';
    parts.add(WidgetSpan(
      alignment: PlaceholderAlignment.middle,
      child: Image.asset(emojiAsset(id), width: size, height: size, semanticLabel: id, filterQuality: FilterQuality.medium),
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
  static String _last = classicPacks.first.$1;

  (String, String, List<String>)? get _classic {
    for (final p in classicPacks) {
      if (p.$1 == _last) return p;
    }
    return null;
  }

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
              for (final (id, name, keys) in classicPacks)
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
                      child: Image.asset('assets/emojis/c/${id}_${keys.first}.png'),
                    ),
                  ),
                ),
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
              for (final mood in _classic == null ? emojiMoods : _classic!.$3)
                InkWell(
                  onTap: () => widget.onPick(':${_last}_$mood:'),
                  borderRadius: BorderRadius.circular(12),
                  child: Center(child: Image.asset(_classic == null ? emojiAsset('${_last}_$mood') : 'assets/emojis/c/${_last}_$mood.png', width: 40, height: 40, filterQuality: FilterQuality.medium)),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
