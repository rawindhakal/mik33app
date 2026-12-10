import 'package:flutter/material.dart';
import '../core/theme.dart';

/// Emoticon and emoji tabs. Picking does not close the sheet.
class EmoteSheet extends StatelessWidget {
  final List<String> emotes;
  final ValueChanged<String> onPick;
  const EmoteSheet({super.key, required this.emotes, required this.onPick});

  static const _emoji = [
    '😀', '😁', '😂', '🤣', '😊', '😇', '🥰', '😍', '😘', '😜', '🤪', '😎', '🥳', '🤩', '🤔', '🤭',
    '🤫', '😴', '🤤', '🤒', '🤢', '🤮', '😵', '🤯', '😡', '🤬', '😢', '😭', '😱', '😳', '🥺', '😈',
    '👻', '💀', '🤖', '👾', '❤️', '💔', '💘', '🔥', '⭐', '✨', '🎉', '🏆', '👑', '💎', '🌹', '👍',
  ];

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final text = emotes.where((e) => e.startsWith('(') || e.startsWith(':') || e.startsWith(';') || e.startsWith('<')).toList();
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
    return DefaultTabController(
      length: 3,
      child: SizedBox(
        height: 300,
        child: Column(
          children: [
            Row(
              children: [
                const Expanded(child: TabBar(tabs: [Tab(text: 'Emoji'), Tab(text: 'Classic'), Tab(text: 'Shortcuts')])),
                TextButton(onPressed: () => Navigator.pop(context), child: const Text('Done')),
              ],
            ),
            Expanded(
              child: TabBarView(
                children: [
                  grid(_emoji),
                  grid(emotes.where((e) => !text.contains(e)).toList()),
                  grid(text),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
