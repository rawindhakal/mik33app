import 'package:flutter/material.dart';

import '../core/theme.dart';
import 'emojis.dart';
import 'stickers.dart';

/// Emoticon and emoji tabs. Picking does not close the sheet.
class EmoteSheet extends StatelessWidget {
  final List<String> emotes;
  final ValueChanged<String> onPick;
  final Future<dynamic> catalog;
  final ValueChanged<String> onSticker;
  final VoidCallback onClose;
  const EmoteSheet({
    super.key,
    required this.emotes,
    required this.onPick,
    required this.catalog,
    required this.onSticker,
    required this.onClose,
  });

  static const _emoji = [
    '😀',
    '😁',
    '😂',
    '🤣',
    '😊',
    '😇',
    '🥰',
    '😍',
    '😘',
    '😜',
    '🤪',
    '😎',
    '🥳',
    '🤩',
    '🤔',
    '🤭',
    '🤫',
    '😴',
    '🤤',
    '🤒',
    '🤢',
    '🤮',
    '😵',
    '🤯',
    '😡',
    '🤬',
    '😢',
    '😭',
    '😱',
    '😳',
    '🥺',
    '😈',
    '👻',
    '💀',
    '🤖',
    '👾',
    '❤️',
    '💔',
    '💘',
    '🔥',
    '⭐',
    '✨',
    '🎉',
    '🏆',
    '👑',
    '💎',
    '🌹',
    '👍',
  ];

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final text = emotes
        .where(
          (e) =>
              e.startsWith('(') ||
              e.startsWith(':') ||
              e.startsWith(';') ||
              e.startsWith('<'),
        )
        .toList();
    Widget grid(List<String> items) => SingleChildScrollView(
      padding: const EdgeInsets.all(12),
      child: Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          for (final e in items)
            ActionChip(
              backgroundColor: pal.surfaceSoft,
              side: BorderSide(color: pal.border),
              label: Text(e, style: TextStyle(fontSize: 18, color: pal.ink)),
              onPressed: () => onPick(e),
            ),
        ],
      ),
    );
    return MediaQuery.removePadding(
      context: context,
      removeTop: true,
      removeBottom: true,
      child: DefaultTabController(
        length: 7,
        child: SizedBox(
          child: Column(
            children: [
              Row(
                children: [
                  const Expanded(
                    child: TabBar(
                      isScrollable: true,
                      tabs: [
                        Tab(text: 'Classic'),
                        Tab(text: 'mig bot'),
                        Tab(text: 'mig33'),
                        Tab(text: 'Emoji'),
                        Tab(text: 'Faces'),
                        Tab(text: 'Shortcuts'),
                        Tab(text: 'Stickers'),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: onClose,
                    icon: const Icon(Icons.keyboard_alt_outlined),
                    tooltip: 'Keyboard',
                  ),
                ],
              ),
              Expanded(
                child: TabBarView(
                  children: [
                    ClassicPicker(onPick: onPick),
                    ClassicPicker(onPick: onPick, packId: 'mb'),
                    EmojiPicker(onPick: onPick),
                    grid(_emoji),
                    grid(emotes.where((e) => !text.contains(e)).toList()),
                    grid(text),
                    StickerPicker(catalog: catalog, onSend: onSticker),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
