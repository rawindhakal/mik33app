import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';

class BuzzScreen extends StatefulWidget {
  final AppState app;
  const BuzzScreen({super.key, required this.app});

  @override
  State<BuzzScreen> createState() => _BuzzScreenState();
}

class _BuzzScreenState extends State<BuzzScreen> {
  String _filter = 'all';
  final _postCtrl = TextEditingController();
  bool _posting = false;

  static const _filters = [
    ('all', '⚡ All'),
    ('gift', '🎁 Gifts'),
    ('game', '🏆 Wins'),
    ('level', '⭐ Levels'),
    ('post', '📣 Shoutouts'),
  ];

  @override
  void initState() {
    super.initState();
    widget.app.refreshBuzz(filter: _filter);
  }

  @override
  void dispose() {
    _postCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitBuzz() async {
    final txt = _postCtrl.text.trim();
    if (txt.length < 2) {
      widget.app.showToast('Write at least 2 characters to buzz', isError: true);
      return;
    }
    setState(() => _posting = true);
    try {
      await widget.app.api.post('/buzz', {'text': txt});
      _postCtrl.clear();
      widget.app.showToast('Buzz posted!');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _posting = false);
  }

  Color _accentFor(String kind) {
    switch (kind) {
      case 'gift':
        return const Color(0xFFEC4899);
      case 'game':
        return const Color(0xFFF59E0B);
      case 'level':
        return const Color(0xFF10B981);
      default:
        return MigColors.brand;
    }
  }

  String _tagFor(String kind) {
    switch (kind) {
      case 'gift':
        return 'GIFT';
      case 'game':
        return 'BIG WIN';
      case 'level':
        return 'LEVEL UP';
      default:
        return 'BUZZ';
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final items = _filter == 'all'
        ? widget.app.buzzItems
        : widget.app.buzzItems.where((b) => b.kind == _filter).toList();

    return Container(
      color: pal.bg,
      child: Column(
        children: [
          // Header + Shoutout Composer
          Container(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
            decoration: BoxDecoration(
              color: pal.card,
              border: Border(bottom: BorderSide(color: pal.border)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text('⚡ Live Buzz', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900, color: pal.ink)),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text('Gifts, wins & updates', style: TextStyle(fontSize: 12, color: pal.muted)),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      icon: Icon(Icons.refresh_rounded, color: pal.muted),
                      onPressed: () => widget.app.refreshBuzz(filter: _filter),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _postCtrl,
                        maxLength: 220,
                        decoration: const InputDecoration(
                          counterText: '',
                          hintText: 'Drop a public Buzz shoutout…',
                          isDense: true,
                          contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        ),
                        onSubmitted: (_) => _submitBuzz(),
                      ),
                    ),
                    const SizedBox(width: 8),
                    MigGlossyButton(
                      label: 'Buzz',
                      loading: _posting,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                      onPressed: _submitBuzz,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: _filters.map((f) {
                      final active = _filter == f.$1;
                      return Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ChoiceChip(
                          selected: active,
                          showCheckmark: false,
                          visualDensity: VisualDensity.compact,
                          selectedColor: const Color(0xFFF45B69),
                          backgroundColor: pal.raised,
                          label: Text(
                            f.$2,
                            style: TextStyle(
                              color: active ? Colors.white : pal.ink,
                              fontWeight: FontWeight.w800,
                              fontSize: 11.5,
                            ),
                          ),
                          onSelected: (_) {
                            setState(() => _filter = f.$1);
                            widget.app.refreshBuzz(filter: _filter);
                          },
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ],
            ),
          ),

          // Live Feed
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => widget.app.refreshBuzz(filter: _filter),
              child: items.isEmpty
                  ? ListView(
                      children: [
                        const SizedBox(height: 80),
                        Center(
                          child: Text(
                            'No Buzz yet — send a gift, win a game, or post a shoutout!',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: pal.muted, fontSize: 13.5),
                          ),
                        ),
                      ],
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.all(10),
                      itemCount: items.length,
                      itemBuilder: (_, i) => _buzzCard(items[i], pal),
                    ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buzzCard(MigBuzzItem b, MigPalette pal) {
    final accent = _accentFor(b.kind);
    return Container(
      margin: const EdgeInsets.only(bottom: 9),
      decoration: BoxDecoration(
        color: pal.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: pal.border),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: Container(
          decoration: BoxDecoration(
            border: Border(left: BorderSide(color: accent, width: 4)),
          ),
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  GestureDetector(
                    onTap: b.actorId != null ? () => showUserProfileSheet(context, widget.app, b.actorId!) : null,
                    child: MigAvatar(avatar: b.actorAvatar, name: b.actorName, size: 38, activeFrame: b.actorFrame),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 5,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                              decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(999)),
                              child: Text(_tagFor(b.kind), style: const TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w900)),
                            ),
                            RoleBadgeWidget(role: b.actorRole),
                            GestureDetector(
                              onTap: b.actorId != null ? () => showUserProfileSheet(context, widget.app, b.actorId!) : null,
                              child: Text(
                                '@${b.actorName}',
                                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5, color: pal.ink),
                              ),
                            ),
                            if (b.roomName.isNotEmpty)
                              Text('in #${b.roomName}', style: TextStyle(fontSize: 11, color: pal.muted, fontWeight: FontWeight.w600)),
                          ],
                        ),
                        const SizedBox(height: 5),
                        RichText(
                          text: TextSpan(
                            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: pal.ink, height: 1.3),
                            children: [
                              WidgetSpan(
                                alignment: PlaceholderAlignment.middle,
                                child: Padding(
                                  padding: const EdgeInsets.only(right: 5),
                                  child: GiftIconWidget(
                                    icon: b.icon,
                                    size: 20,
                                    baseUrl: widget.app.api.baseUrl,
                                  ),
                                ),
                              ),
                              TextSpan(text: b.headline),
                            ],
                          ),
                        ),
                        if (b.detail.isNotEmpty) ...[
                          const SizedBox(height: 3),
                          Text(b.detail, style: TextStyle(fontSize: 12.5, color: pal.muted)),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Divider(height: 1, color: pal.border),
              const SizedBox(height: 6),
              Row(
                children: [
                  if (b.amount > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(
                        color: const Color(0x22F37714),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '💳 ${b.amount} migCredit',
                        style: const TextStyle(color: MigColors.orange, fontSize: 11.5, fontWeight: FontWeight.w800),
                      ),
                    ),
                  const Spacer(),
                  InkWell(
                    onTap: () => widget.app.toggleBuzzLike(b.id),
                    borderRadius: BorderRadius.circular(999),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: b.likedByMe ? const Color(0x24F45B69) : pal.raised,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: b.likedByMe ? const Color(0xFFF45B69) : pal.border),
                      ),
                      child: Text(
                        '${b.likedByMe ? '❤️' : '🤍'} ${b.likes}',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          color: b.likedByMe ? const Color(0xFFF45B69) : pal.ink,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
