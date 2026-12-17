import 'package:flutter/material.dart';

import 'dart:async';

import '../core/emoji_store.dart';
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
  final VoidCallback onBackspace;
  const EmoteSheet({
    super.key,
    required this.emotes,
    required this.onPick,
    required this.catalog,
    required this.onSticker,
    required this.onClose,
    required this.onBackspace,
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
    // Packs come from the server, so the tabs follow whatever it lists.
    return ListenableBuilder(
      listenable: EmojiStore.I,
      builder: (context, _) {
        final packs = EmojiStore.I.packs;
        final tabs = <(String, Widget)>[
          for (final p in packs)
            (p.$2, ClassicPicker(onPick: onPick, packId: p.$1)),
          ('mig33', EmojiPicker(onPick: onPick)),
          ('Emoji', grid(_emoji)),
          ('Faces', grid(emotes.where((e) => !text.contains(e)).toList())),
          ('Shortcuts', grid(text)),
          ('Stickers', StickerPicker(catalog: catalog, onSend: onSticker)),
        ];
        // Swipes inside the panel must not slide the chat to another room.
        // Scroll notifications stop here too, so an overscroll never opens the side menu behind.
        return NotificationListener<ScrollNotification>(
          onNotification: (_) => true,
          child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onHorizontalDragStart: (_) {},
          onHorizontalDragUpdate: (_) {},
          child: MediaQuery.removePadding(
            context: context,
            removeTop: true,
            removeBottom: true,
            child: DefaultTabController(
              key: ValueKey(tabs.length),
              length: tabs.length,
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: TabBar(
                          isScrollable: true,
                          tabAlignment: TabAlignment.start,
                          tabs: [for (final t in tabs) Tab(text: t.$1)],
                        ),
                      ),
                      _RepeatKey(
                        icon: Icons.backspace_outlined,
                        tooltip: 'Backspace',
                        onFire: onBackspace,
                      ),
                      IconButton(
                        onPressed: onClose,
                        icon: const Icon(Icons.keyboard_alt_outlined),
                        tooltip: 'Keyboard',
                      ),
                    ],
                  ),
                  Expanded(
                    child: TabBarView(children: [for (final t in tabs) t.$2]),
                  ),
                ],
              ),
            ),
          ),
        ));
      },
    );
  }
}

/// A key that fires once on tap and keeps firing while held (backspace).
class _RepeatKey extends StatefulWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onFire;
  const _RepeatKey({
    required this.icon,
    required this.tooltip,
    required this.onFire,
  });

  @override
  State<_RepeatKey> createState() => _RepeatKeyState();
}

class _RepeatKeyState extends State<_RepeatKey> {
  Timer? _hold;
  Timer? _rep;

  void _stop() {
    _hold?.cancel();
    _rep?.cancel();
  }

  @override
  void dispose() {
    _stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      onPointerDown: (_) {
        widget.onFire();
        _hold = Timer(const Duration(milliseconds: 380), () {
          _rep = Timer.periodic(
            const Duration(milliseconds: 70),
            (_) => widget.onFire(),
          );
        });
      },
      onPointerUp: (_) => _stop(),
      onPointerCancel: (_) => _stop(),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Tooltip(
          message: widget.tooltip,
          child: Icon(widget.icon, size: 22),
        ),
      ),
    );
  }
}
