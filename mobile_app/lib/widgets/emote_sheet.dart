import 'package:flutter/material.dart';

import 'dart:async';

import '../core/api_service.dart';
import '../core/emoji_store.dart';
import '../core/emote_packs.dart';
import '../core/theme.dart';
import 'emojis.dart';
import 'stickers.dart';

/// Emoticon and emoji tabs. Picking does not close the sheet.
class EmoteSheet extends StatelessWidget {
  final ApiService api;
  final List<String> emotes;
  final ValueChanged<String> onPick;
  final Future<dynamic> catalog;
  final ValueChanged<String> onSticker;
  final VoidCallback onClose;
  final VoidCallback onBackspace;
  const EmoteSheet({
    super.key,
    required this.api,
    required this.emotes,
    required this.onPick,
    required this.catalog,
    required this.onSticker,
    required this.onClose,
    required this.onBackspace,
  });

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
          ('All', AllEmojiPicker(onPick: onPick)),
          for (final p in packs)
            (p.$2, ClassicPicker(onPick: onPick, packId: p.$1)),
          ('mig33', EmojiPicker(onPick: onPick)),
          for (final p in emotePacks)
            if (p.picks.isNotEmpty) (p.label, _PackPicker(pack: p, catalog: catalog, onPick: onPick)),
          ('Shortcuts', grid(text)),
          ('Stickers', StickerPicker(api: api, catalog: catalog, onSend: onSticker)),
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

/// One emoticon pack. Store packs stay locked until they are bought.
class _PackPicker extends StatelessWidget {
  final EmotePack pack;
  final Future<dynamic> catalog;
  final ValueChanged<String> onPick;
  const _PackPicker({required this.pack, required this.catalog, required this.onPick});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    Widget grid() => SingleChildScrollView(
      padding: const EdgeInsets.all(12),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final e in pack.picks)
            Tooltip(
              message: '${e.label} ${e.code}',
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () => onPick(e.code),
                child: Padding(
                  padding: const EdgeInsets.all(6),
                  child: e.pill.isEmpty ? Text(e.glyph, style: const TextStyle(fontSize: 28)) : EmotePill(e),
                ),
              ),
            ),
        ],
      ),
    );
    if (pack.store.isEmpty) return grid();
    return FutureBuilder<dynamic>(
      future: catalog,
      builder: (context, snap) {
        if (snap.hasError) return Center(child: Text('Could not load this pack', style: TextStyle(color: pal.muted)));
        if (!snap.hasData) return const Center(child: CircularProgressIndicator());
        final owned = ((snap.data as Map)['owned'] as Map?)?['emotePacks'] as List? ?? const [];
        if (owned.contains(pack.store)) return grid();
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text('🔒 Unlock the ${pack.label} pack in Store → Emotes', textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontWeight: FontWeight.w700)),
          ),
        );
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
