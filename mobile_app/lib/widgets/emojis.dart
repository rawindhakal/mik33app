import 'package:flutter/material.dart';

import '../core/classic_emoji_index.dart';
import '../core/emoji_index.dart';
import '../core/theme.dart';

/// mig33's own small emojis. A message holds `:pack_mood:` and it is drawn inline with the text.
final emojiToken = RegExp(
  ':(${emojiPacks.map((p) => p.$1).join('|')})_(${emojiMoods.join('|')}):',
);

final _classicTok = RegExp(r':([a-z]{2}_[a-z]+):');
final Set<String> _classicIds = {
  for (final (id, _, keys) in classicPacks)
    for (final k in keys) '${id}_$k',
};
final _anyToken = RegExp('${emojiToken.pattern}|${_classicTok.pattern}');
String emojiAsset(String id) => _classicIds.contains(id)
    ? 'assets/emojis/c/$id.png'
    : 'assets/emojis/$id.png';
bool _isMatch(Match m) => m[1] != null || _classicIds.contains(m[3]);

/// For one-line previews: replies, banners and notifications.
String emojiText(String text) =>
    text.replaceAllMapped(_anyToken, (m) => _isMatch(m) ? '🙂' : m[0]!);

/// Swaps the tokens inside already styled text for their pictures.
List<InlineSpan> withEmojis(List<InlineSpan> spans, {double size = 22}) => [
  for (final span in spans) ..._split(span, size),
];

List<InlineSpan> _split(InlineSpan span, double size) {
  if (span is! TextSpan) return [span];
  final children = span.children == null
      ? null
      : withEmojis(span.children!, size: size);
  final text = span.text;
  if (text == null || !_anyToken.allMatches(text).any(_isMatch)) {
    return [
      TextSpan(
        text: text,
        style: span.style,
        children: children,
        recognizer: span.recognizer,
      ),
    ];
  }
  final parts = <InlineSpan>[];
  var last = 0;
  for (final m in _anyToken.allMatches(text)) {
    if (!_isMatch(m)) continue;
    if (m.start > last) {
      parts.add(TextSpan(text: text.substring(last, m.start)));
    }
    final id = m[3] ?? '${m[1]}_${m[2]}';
    parts.add(
      WidgetSpan(
        alignment: PlaceholderAlignment.middle,
        child: Image.asset(
          emojiAsset(id),
          width: size,
          height: size,
          semanticLabel: id,
          filterQuality: FilterQuality.medium,
        ),
      ),
    );
    last = m.end;
  }
  if (last < text.length) parts.add(TextSpan(text: text.substring(last)));
  return [
    TextSpan(style: span.style, children: [...parts, ...?children]),
  ];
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
                        border: Border.all(
                          color: id == _last
                              ? MigColors.brand
                              : Colors.transparent,
                        ),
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
            crossAxisCount: 7,
            padding: const EdgeInsets.all(8),
            children: [
              for (final mood in emojiMoods)
                InkWell(
                  onTap: () => widget.onPick(':${_last}_$mood:'),
                  borderRadius: BorderRadius.circular(12),
                  child: Center(
                    child: Image.asset(
                      emojiAsset('${_last}_$mood'),
                      width: 30,
                      height: 30,
                      filterQuality: FilterQuality.medium,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The classic pixel faces: big tappable tiles that bounce when you pick one, with a "Recent" row.
class ClassicPicker extends StatefulWidget {
  final ValueChanged<String> onPick;
  final String packId;
  const ClassicPicker({super.key, required this.onPick, this.packId = 'cl'});

  @override
  State<ClassicPicker> createState() => _ClassicPickerState();
}

class _ClassicPickerState extends State<ClassicPicker> {
  static final Map<String, List<String>> _recents = {};
  List<String> get _recent => _recents.putIfAbsent(widget.packId, () => []);
  String? _popped;

  void _tap(String k) {
    setState(() {
      _popped = null;
      _recent.remove(k);
      _recent.insert(0, k);
      if (_recent.length > 8) _recent.removeLast();
    });
    Future.microtask(() => setState(() => _popped = k));
    widget.onPick(':${widget.packId}_$k:');
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final keys = classicPacks.firstWhere((p) => p.$1 == widget.packId).$3;
    final pid = widget.packId;
    Widget face(String k, double size) => TweenAnimationBuilder<double>(
      key: ValueKey('$k${_popped == k}'),
      tween: Tween(begin: _popped == k ? 1.6 : 1.0, end: 1.0),
      duration: const Duration(milliseconds: 380),
      curve: Curves.elasticOut,
      builder: (_, v, child) => Transform.scale(scale: v, child: child),
      child: Image.asset(
        'assets/emojis/c/${pid}_$k.png',
        width: size,
        height: size,
        filterQuality: FilterQuality.medium,
      ),
    );
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        if (_recent.isNotEmpty) ...[
          Text(
            'Recent',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: pal.muted,
            ),
          ),
          const SizedBox(height: 6),
          SizedBox(
            height: 44,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                for (final k in _recent)
                  GestureDetector(
                    onTap: () => _tap(k),
                    child: Padding(
                      padding: const EdgeInsets.only(right: 10),
                      child: face(k, 30),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
        GridView.count(
          crossAxisCount: 7,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 4,
          crossAxisSpacing: 4,
          childAspectRatio: 1,
          children: [
            for (final k in keys)
              InkWell(
                borderRadius: BorderRadius.circular(10),
                onTap: () => _tap(k),
                child: Center(child: face(k, 30)),
              ),
          ],
        ),
      ],
    );
  }
}
