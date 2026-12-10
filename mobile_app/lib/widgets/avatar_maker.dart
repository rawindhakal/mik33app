import 'dart:math';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'persona_avatar.dart';

/// Builds a portrait avatar: preview on top, one category of choices at a time below.
class AvatarMaker extends StatefulWidget {
  final AppState app;
  final Set<String> ownedItems;
  const AvatarMaker({super.key, required this.app, required this.ownedItems});

  @override
  State<AvatarMaker> createState() => _AvatarMakerState();
}

class _AvatarMakerState extends State<AvatarMaker> {
  late Map<String, dynamic> _draft = {...toPersona(widget.app.me?.avatar), 'type': 'persona'};
  String _category = kAvatarCategories.first.$1;
  bool _saving = false;

  bool _locked(Map<String, dynamic> option) => option['store'] != null && !widget.ownedItems.contains(option['store']);

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  void _shuffle() {
    final random = Random();
    final next = {..._draft};
    for (final entry in kAvatarColors.entries) {
      final list = entry.value as List;
      next[entry.key] = (list[random.nextInt(list.length)] as List)[0];
    }
    for (final (key, _) in kAvatarCategories) {
      if (kAvatarColors.containsKey(key)) continue;
      final free = avatarOptions(key).where((o) => !_locked(o)).toList();
      next[key] = free[random.nextInt(free.length)]['id'];
    }
    setState(() => _draft = next);
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await widget.app.api.patch('/users/me', {'avatar': _draft});
      await widget.app.refreshMe();
      if (mounted) _say('Avatar saved');
    } catch (e) {
      if (mounted) _say(e.toString());
    }
    if (mounted) setState(() => _saving = false);
  }

  Widget _preview(Map<String, dynamic> avatar, double size, double radius) => ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: CustomPaint(size: Size.square(size), painter: PersonaPainter(avatar)),
      );

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final accent = Theme.of(context).colorScheme.primary;
    final swatches = kAvatarColors[_category] as List?;

    return Column(
      children: [
        const SizedBox(height: 14),
        _preview(_draft, 168, 28),
        const SizedBox(height: 10),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            OutlinedButton(onPressed: _shuffle, child: const Text('Shuffle')),
            const SizedBox(width: 10),
            FilledButton(onPressed: _saving ? null : _save, child: Text(_saving ? 'Saving…' : 'Save avatar')),
          ],
        ),
        const SizedBox(height: 8),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(
            children: [
              for (final (key, label) in kAvatarCategories)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(label),
                    selected: key == _category,
                    showCheckmark: false,
                    onSelected: (_) => setState(() => _category = key),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: swatches != null
              ? SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: Wrap(
                    spacing: 14,
                    runSpacing: 14,
                    children: [
                      for (final c in swatches.cast<List>())
                        Semantics(
                          label: c[0] as String,
                          button: true,
                          child: GestureDetector(
                            onTap: () => setState(() => _draft = {..._draft, _category: c[0]}),
                            child: Container(
                              width: 50,
                              height: 50,
                              decoration: BoxDecoration(
                                color: avatarHex(c[1] as String),
                                shape: BoxShape.circle,
                                border: Border.all(color: _draft[_category] == c[0] ? accent : pal.border, width: _draft[_category] == c[0] ? 4 : 1),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                )
              : GridView.builder(
                  padding: const EdgeInsets.all(12),
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                      maxCrossAxisExtent: 104, mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: 0.78),
                  itemCount: avatarOptions(_category).length,
                  itemBuilder: (context, i) {
                    final option = avatarOptions(_category)[i];
                    final selected = _draft[_category] == option['id'];
                    return GestureDetector(
                      onTap: () => _locked(option)
                          ? _say('Unlock this in the Store → Packs & Props')
                          : setState(() => _draft = {..._draft, _category: option['id']}),
                      child: Container(
                        padding: const EdgeInsets.all(5),
                        decoration: BoxDecoration(
                          color: pal.card,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: selected ? accent : pal.border, width: 2),
                        ),
                        child: Column(
                          children: [
                            Expanded(
                              child: LayoutBuilder(
                                builder: (_, box) => Stack(
                                  alignment: Alignment.center,
                                  children: [
                                    _preview({..._draft, _category: option['id']}, box.biggest.shortestSide, 12),
                                    if (_locked(option)) const Positioned(top: 2, right: 2, child: Text('🔒', style: TextStyle(fontSize: 12))),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(option['label'] as String,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: pal.ink)),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}
