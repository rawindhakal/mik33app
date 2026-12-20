import 'package:flutter/material.dart';

import '../core/emoji_store.dart';
import '../core/emoji_index.dart';
import '../core/emote_packs.dart';
import '../core/theme.dart';

/// mig33's own small emojis. A message holds `:pack_mood:` and it is drawn inline with the text.
final emojiToken = RegExp(
  ':(${emojiPacks.map((p) => p.$1).join('|')})_(${emojiMoods.join('|')}):',
);

final _classicTok = RegExp(r':([a-z]{2}_[a-z]+):');
final _anyToken = RegExp('${emojiToken.pattern}|${_classicTok.pattern}|(\\([A-Za-z0-9_]+\\))');
Emote? _emoteOf(Match m) => m[4] == null ? null : emoteByCode[m[4]!.toLowerCase()];
String emojiAsset(String id) => EmojiStore.I.isBundled(id)
    ? 'assets/emojis/c/$id.png'
    : 'assets/emojis/$id.png';
bool _isMatch(Match m) => m[1] != null || _emoteOf(m) != null || EmojiStore.I.ids.contains(m[3]);

/// One emoji picture: from the app if it shipped with it, otherwise downloaded once from the server.
class EmojiImg extends StatelessWidget {
  final String id;
  final double size;
  const EmojiImg(this.id, {super.key, this.size = 22});

  @override
  Widget build(BuildContext context) {
    // The classic faces are tiny pixel art, so they look best at about 70% of the usual emoji size.
    if (id.startsWith('cl_')) {
      return SizedBox(width: size, height: size, child: Center(child: _img(size * 0.7)));
    }
    return _img(size);
  }

  Widget _img(double size) {
    final store = EmojiStore.I;
    if (store.isBundled(id) || !store.ids.contains(id)) {
      return Image.asset(emojiAsset(id), width: size, height: size, semanticLabel: id, filterQuality: FilterQuality.medium);
    }
    return FutureBuilder(
      future: store.bytes(id),
      builder: (_, snap) => snap.data == null
          ? SizedBox(width: size, height: size)
          : Image.memory(snap.data!, width: size, height: size, semanticLabel: id, filterQuality: FilterQuality.medium, gaplessPlayback: true),
    );
  }
}

/// For one-line previews: replies, banners and notifications.
String emojiText(String text) =>
    text.replaceAllMapped(_anyToken, (m) {
      final e = _emoteOf(m);
      if (e != null) return e.pill.isEmpty ? e.glyph : e.pill;
      return _isMatch(m) ? '🙂' : m[0]!;
    });

/// A text badge such as GM or BRB.
class EmotePill extends StatelessWidget {
  final Emote emote;
  const EmotePill(this.emote, {super.key});

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
    decoration: BoxDecoration(color: Color(emote.color), borderRadius: BorderRadius.circular(99)),
    child: Text(emote.pill, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w900, height: 1.2)),
  );
}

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
    final emote = _emoteOf(m);
    if (emote != null && emote.pill.isEmpty) {
      parts.add(TextSpan(text: emote.glyph));
    } else {
      parts.add(
        WidgetSpan(
          alignment: PlaceholderAlignment.middle,
          child: emote != null ? EmotePill(emote) : EmojiImg(m[3] ?? '${m[1]}_${m[2]}', size: size),
        ),
      );
    }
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
    final keys = EmojiStore.I.packs.firstWhere((p) => p.$1 == widget.packId, orElse: () => EmojiStore.I.packs.first).$3;
    final pid = widget.packId;
    Widget face(String k, double size) => TweenAnimationBuilder<double>(
      key: ValueKey('$k${_popped == k}'),
      tween: Tween(begin: _popped == k ? 1.6 : 1.0, end: 1.0),
      duration: const Duration(milliseconds: 380),
      curve: Curves.elasticOut,
      builder: (_, v, child) => Transform.scale(scale: v, child: child),
      child: EmojiImg('${pid}_$k', size: size),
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

/// "All": every emoji picture in one long list that scrolls up and down. Classic comes first.
class AllEmojiPicker extends StatelessWidget {
  final ValueChanged<String> onPick;
  const AllEmojiPicker({super.key, required this.onPick});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final sections = <(String, List<String>)>[
      for (final (id, name, keys) in EmojiStore.I.packs) (name, [for (final k in keys) '${id}_$k']),
      for (final (id, name) in emojiPacks) ('mig33 · $name', [for (final m in emojiMoods) '${id}_$m']),
    ];
    return CustomScrollView(
      slivers: [
        for (final (title, ids) in sections) ...[
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 4),
            sliver: SliverToBoxAdapter(
              child: Text(
                title.toUpperCase(),
                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 0.8, color: pal.muted),
              ),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            sliver: SliverGrid(
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 7, childAspectRatio: 1),
              delegate: SliverChildBuilderDelegate(
                (_, i) => InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () => onPick(':${ids[i]}:'),
                  child: Center(child: EmojiImg(ids[i], size: 30)),
                ),
                childCount: ids.length,
              ),
            ),
          ),
        ],
        const SliverToBoxAdapter(child: SizedBox(height: 16)),
      ],
    );
  }
}
