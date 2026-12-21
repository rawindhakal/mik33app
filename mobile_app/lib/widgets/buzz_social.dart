import 'dart:async';
import 'package:flutter/gestures.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/countries.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'buzz_post_card.dart' show buzzAgo;
import 'mig_widgets.dart';
import 'photo_tools.dart';
import 'place_picker.dart';
import 'user_profile_sheet.dart';

const kBuzzReactions = ['❤️', '👍', '😂', '😮', '😢', '🔥'];

const _audiences = <String, (String, String)>{
  'public': ('🌍', 'Public'),
  'followers': ('👥', 'Followers'),
  'friends': ('🤝', 'Friends'),
  'private': ('🔒', 'Only me'),
};

String audienceLabel(String a) {
  final v = _audiences[a] ?? _audiences['public']!;
  return '${v.$1} ${v.$2}';
}

/// Text with @mentions and #hashtags highlighted. Tapping a mention opens the profile, a hashtag calls [onTag].
class LinkedText extends StatelessWidget {
  final AppState app;
  final String text;
  final TextStyle style;
  final int? maxLines;
  final void Function(String tag)? onTag;
  const LinkedText({super.key, required this.app, required this.text, required this.style, this.maxLines, this.onTag});

  @override
  Widget build(BuildContext context) {
    final re = RegExp(r'(@[A-Za-z0-9_.]{2,24}|#[\p{L}\p{M}\p{N}_]{2,30})', unicode: true);
    final spans = <InlineSpan>[];
    var last = 0;
    for (final m in re.allMatches(text)) {
      if (m.start > last) spans.add(TextSpan(text: text.substring(last, m.start)));
      final tok = m.group(0)!;
      spans.add(TextSpan(
        text: tok,
        style: const TextStyle(color: Color(0xFF0EA5E9), fontWeight: FontWeight.w800),
        recognizer: tok.startsWith('#') && onTag != null ? (TapGestureRecognizer()..onTap = () => onTag!(tok.substring(1))) : null,
      ));
      last = m.end;
    }
    if (last < text.length) spans.add(TextSpan(text: text.substring(last)));
    return Text.rich(TextSpan(style: style, children: spans), maxLines: maxLines, overflow: maxLines != null ? TextOverflow.ellipsis : null);
  }
}

Future<T?> _sheet<T>(BuildContext context, Widget Function(BuildContext) builder) {
  final pal = MigPalette.of(context);
  return showModalBottomSheet<T>(context: context, isScrollControlled: true, showDragHandle: true, backgroundColor: pal.card, builder: builder);
}

// ---------------------------------------------------------------- comments

/// "💬 n" button that opens the comment thread of a Buzz post.
class BuzzCommentButton extends StatelessWidget {
  final AppState app;
  final MigBuzzItem item;
  const BuzzCommentButton({super.key, required this.app, required this.item});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return InkWell(
      borderRadius: BorderRadius.circular(999),
      onTap: () => _sheet(context, (_) => CommentSheet(app: app, buzzId: item.id, postAuthorId: item.actorId ?? 0)),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        child: Text('💬 ${item.comments > 0 ? '${item.comments} ' : ''}Comment', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: pal.muted)),
      ),
    );
  }
}

class CommentSheet extends StatefulWidget {
  final AppState app;
  final int buzzId;
  final int postAuthorId;
  const CommentSheet({super.key, required this.app, required this.buzzId, required this.postAuthorId});

  @override
  State<CommentSheet> createState() => _CommentSheetState();
}

class _CommentSheetState extends State<CommentSheet> {
  final _ctrl = TextEditingController();
  final _focus = FocusNode();
  List<Map> _list = const [];
  bool _loading = true;
  bool _sending = false;
  int? _replyTo;
  String _replyName = '';
  StreamSubscription? _sub;

  @override
  void initState() {
    super.initState();
    _load();
    _sub = widget.app.buzzCommented.listen((id) {
      if (id == widget.buzzId) _load();
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    _ctrl.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _apply(Map res) {
    if (!mounted) return;
    setState(() {
      _list = ((res['comments'] as List?) ?? []).whereType<Map>().toList();
      _loading = false;
    });
  }

  Future<void> _load() async {
    try {
      _apply(await widget.app.api.get('/buzz/${widget.buzzId}/comments'));
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _send() async {
    final text = _ctrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      _apply(await widget.app.api.post('/buzz/${widget.buzzId}/comments', {'text': text, if (_replyTo != null) 'parentId': _replyTo}));
      _ctrl.clear();
      _replyTo = null;
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _sending = false);
  }

  Future<void> _like(Map c) async {
    try {
      await widget.app.api.post('/buzz/comments/${c['id']}/like');
      await _load();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _delete(Map c) async {
    try {
      await widget.app.api.delete('/buzz/comments/${c['id']}');
      await _load();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Widget _row(Map c, MigPalette pal, {bool reply = false}) {
    final me = widget.app.me?.id;
    final mine = c['userId'] == me;
    final liked = c['likedByMe'] == true;
    final likes = (c['likes'] as num?)?.toInt() ?? 0;
    Widget act(String label, VoidCallback onTap, {Color? color}) => InkWell(
          onTap: onTap,
          child: Padding(padding: const EdgeInsets.only(right: 14, top: 3), child: Text(label, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: color ?? pal.muted))),
        );
    return Padding(
      padding: EdgeInsets.only(left: reply ? 38 : 0, bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          GestureDetector(
            onTap: () => showUserProfileSheet(context, widget.app, (c['userId'] as num).toInt()),
            child: MigAvatar(avatar: c['avatar'] is Map ? Map<String, dynamic>.from(c['avatar'] as Map) : const {}, name: '${c['username']}', size: 30),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                  decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(16)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${c['username']}', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: MigColors.usernameColor(role: c['role']?.toString()))),
                    LinkedText(app: widget.app, text: '${c['content']}', style: TextStyle(color: pal.ink, fontSize: 14, height: 1.35)),
                  ]),
                ),
                Row(children: [
                  Padding(padding: const EdgeInsets.only(left: 6, right: 14, top: 3), child: Text(buzzAgo('${c['createdAt'] ?? ''}'), style: TextStyle(fontSize: 11.5, color: pal.muted))),
                  act('${liked ? '❤️' : '🤍'}${likes > 0 ? ' $likes' : ''}', () => _like(c), color: liked ? const Color(0xFFE5484D) : null),
                  act('Reply', () {
                    setState(() {
                      _replyTo = (c['parentId'] as num?)?.toInt() ?? (c['id'] as num).toInt();
                      _replyName = '${c['username']}';
                    });
                    _ctrl.text = '@${c['username']} ';
                    _ctrl.selection = TextSelection.collapsed(offset: _ctrl.text.length);
                    _focus.requestFocus();
                  }),
                  if (!mine) act('Report', () => showReportSheet(context, widget.app, 'comment', (c['id'] as num).toInt())),
                  if (mine || widget.postAuthorId == me) act('Delete', () => _delete(c)),
                ]),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final top = _list.where((c) => c['parentId'] == null).toList();
    final kids = <int, List<Map>>{};
    for (final c in _list.where((c) => c['parentId'] != null)) {
      kids.putIfAbsent((c['parentId'] as num).toInt(), () => []).add(c);
    }
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.68,
        child: Column(
          children: [
            Text('Comments', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : top.isEmpty
                      ? Center(child: Text('No comments yet — be the first.', style: TextStyle(color: pal.muted)))
                      : ListView(
                          padding: const EdgeInsets.all(14),
                          children: [
                            for (final c in top) ...[
                              _row(c, pal),
                              for (final r in kids[(c['id'] as num).toInt()] ?? const <Map>[]) _row(r, pal, reply: true),
                            ],
                          ],
                        ),
            ),
            if (_replyTo != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: Row(children: [
                  Text('Replying to @$_replyName', style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w700)),
                  const Spacer(),
                  InkWell(
                    onTap: () => setState(() {
                      _replyTo = null;
                      _ctrl.clear();
                    }),
                    child: Icon(Icons.close_rounded, size: 18, color: pal.muted),
                  ),
                ]),
              ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 4, 8, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _ctrl,
                        focusNode: _focus,
                        maxLength: 220,
                        textInputAction: TextInputAction.send,
                        onSubmitted: (_) => _send(),
                        decoration: const InputDecoration(counterText: '', hintText: 'Add a comment…', isDense: true),
                      ),
                    ),
                    IconButton(onPressed: _sending ? null : _send, icon: const Icon(Icons.send_rounded, color: MigColors.brand)),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- reactors, report, tip, people

Widget _personTile(BuildContext context, AppState app, Map u, {Widget? trailing, VoidCallback? onTap}) {
  final pal = MigPalette.of(context);
  return ListTile(
    dense: true,
    leading: MigAvatar(avatar: u['avatar'] is Map ? Map<String, dynamic>.from(u['avatar'] as Map) : const {}, name: '${u['username']}', size: 38),
    title: Text('@${u['username']}', style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: u['role']?.toString()))),
    trailing: trailing,
    onTap: onTap ?? () => showUserProfileSheet(context, app, (u['id'] as num).toInt()),
    tileColor: pal.card,
  );
}

/// Who reacted to a post, with a tab per emoji.
Future<void> showReactorsSheet(BuildContext context, AppState app, int buzzId) {
  return _sheet(context, (_) => _ReactorsSheet(app: app, buzzId: buzzId));
}

class _ReactorsSheet extends StatefulWidget {
  final AppState app;
  final int buzzId;
  const _ReactorsSheet({required this.app, required this.buzzId});
  @override
  State<_ReactorsSheet> createState() => _ReactorsSheetState();
}

class _ReactorsSheetState extends State<_ReactorsSheet> {
  List<Map>? _users;
  String _tab = 'all';

  @override
  void initState() {
    super.initState();
    widget.app.api.get('/buzz/${widget.buzzId}/reactions').then((r) {
      if (mounted) setState(() => _users = ((r['reactions'] as List?) ?? const []).whereType<Map>().map((m) => {...m, 'id': m['userId']}).toList());
    }).catchError((e) {
      widget.app.showToast(e.toString(), isError: true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final users = _users;
    final counts = <String, int>{};
    for (final u in users ?? const <Map>[]) {
      counts['${u['emoji']}'] = (counts['${u['emoji']}'] ?? 0) + 1;
    }
    final shown = users == null ? const <Map>[] : users.where((u) => _tab == 'all' || u['emoji'] == _tab).toList();
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.55,
      child: Column(children: [
        Text('Reactions · ${users?.length ?? 0}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
        const SizedBox(height: 8),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            for (final e in ['all', ...counts.keys])
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ChoiceChip(
                  label: Text(e == 'all' ? 'All ${users?.length ?? 0}' : '$e ${counts[e]}'),
                  selected: _tab == e,
                  onSelected: (_) => setState(() => _tab = e),
                ),
              ),
          ]),
        ),
        Expanded(
          child: users == null
              ? const Center(child: CircularProgressIndicator())
              : shown.isEmpty
                  ? Center(child: Text('No reactions yet.', style: TextStyle(color: pal.muted)))
                  : ListView(children: [for (final u in shown) _personTile(context, widget.app, u, trailing: Text('${u['emoji']}', style: const TextStyle(fontSize: 22)))]),
        ),
      ]),
    );
  }
}

/// Who reacted to a chat message with [emoji] (or any emoji). Tap the button to add or remove your own.
Future<void> showMessageReactors(BuildContext context, AppState app, {required int messageId, required int roomId, required List<Map> reactions, String? emoji}) {
  return _sheet(context, (ctx) {
    final pal = MigPalette.of(ctx);
    return FutureBuilder<List<Map>>(
      future: () async {
        final ids = <int>{};
        for (final r in reactions) {
          if (emoji != null && r['emoji'] != emoji) continue;
          for (final u in (r['users'] as List?) ?? const []) {
            if (u is num) ids.add(u.toInt());
          }
        }
        final qs = messageId > 0 ? '' : '?userIds=${ids.join(',')}&emoji=${Uri.encodeComponent(emoji ?? '')}';
        final res = await app.api.get('/messages/$messageId/reactors$qs');
        final out = <Map>[];
        for (final g in ((res['reactions'] as List?) ?? const []).whereType<Map>()) {
          if (emoji != null && g['emoji'] != emoji) continue;
          for (final u in ((g['users'] as List?) ?? const []).whereType<Map>()) {
            out.add({...u, 'emoji': g['emoji']});
          }
        }
        return out;
      }(),
      builder: (_, snap) {
        final mine = reactions.any((r) => (emoji == null || r['emoji'] == emoji) && ((r['users'] as List?) ?? const []).contains(app.me?.id));
        return SizedBox(
          height: MediaQuery.sizeOf(ctx).height * 0.5,
          child: Column(children: [
            Text(emoji != null ? 'Reacted with $emoji' : 'Reactions', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
            Expanded(
              child: !snap.hasData
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(children: [for (final u in snap.data!) _personTile(ctx, app, u, trailing: Text('${u['emoji']}', style: const TextStyle(fontSize: 22)))]),
            ),
            if (emoji != null)
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
                  child: SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () {
                        app.reactMessage(messageId, emoji, roomId: roomId);
                        Navigator.pop(ctx);
                      },
                      child: Text(mine ? 'Remove my $emoji' : 'React with $emoji too'),
                    ),
                  ),
                ),
              ),
          ]),
        );
      },
    );
  });
}

const _reasons = [
  ('spam', 'Spam or fake'),
  ('abuse', 'Harassment or hate'),
  ('adult', 'Adult or explicit content'),
  ('scam', 'Scam or fraud'),
  ('other', 'Something else'),
];

Future<void> showReportSheet(BuildContext context, AppState app, String kind, int id) {
  return _sheet(context, (ctx) {
    final pal = MigPalette.of(ctx);
    return SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text('Report this ${kind == 'post' ? 'post' : 'comment'}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
        const SizedBox(height: 6),
        for (final r in _reasons)
          ListTile(
            title: Text(r.$2, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
            trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
            onTap: () async {
              Navigator.pop(ctx);
              try {
                await app.api.post(kind == 'post' ? '/buzz/$id/report' : '/buzz/comments/$id/report', {'reason': r.$1});
                app.showToast('Thanks — our team will review it.');
              } catch (e) {
                app.showToast(e.toString(), isError: true);
              }
            },
          ),
        const SizedBox(height: 8),
      ]),
    );
  });
}

Future<void> showTipSheet(BuildContext context, AppState app, MigBuzzItem item, void Function(int tips) onDone) async {
  Map cat;
  try {
    cat = await app.api.get('/store/catalog');
  } catch (e) {
    app.showToast(e.toString(), isError: true);
    return;
  }
  if (!context.mounted) return;
  final gifts = ((cat['gifts'] as List?) ?? const []).whereType<Map>().toList();
  final cats = <String>{'All', for (final g in gifts) if (g['category'] != null) '${g['category']}'}.toList();
  String? sel = gifts.isNotEmpty ? '${gifts.first['code']}' : null;
  String tab = 'All';
  String query = '';
  final countryNames = {for (final c in migCountries) c.code: c.name};
  await _sheet(context, (ctx) {
    final pal = MigPalette.of(ctx);
    return StatefulBuilder(builder: (ctx, setS) {
      // Search matches the gift name, its category and, for country gifts, the country.
      final list = gifts.where((g) {
        if (query.isEmpty) return tab == 'All' || g['category'] == tab;
        return '${g['name']} ${g['category']} ${countryNames[g['country']] ?? ''}'.toLowerCase().contains(query);
      }).toList();
      final chosen = gifts.where((g) => '${g['code']}' == sel).firstOrNull;
      final inset = MediaQuery.viewInsetsOf(ctx).bottom;
      return Padding(
        padding: EdgeInsets.only(bottom: inset),
        child: SizedBox(
          height: (MediaQuery.sizeOf(ctx).height - inset) * 0.72,
          child: Column(children: [
            Text('Send a gift to @${item.actorName}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
              child: TextField(
                onChanged: (v) => setS(() => query = v.trim().toLowerCase()),
                decoration: InputDecoration(
                  isDense: true,
                  hintText: 'Search ${gifts.length} gifts',
                  prefixIcon: const Icon(Icons.search_rounded, size: 20),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(99)),
                ),
              ),
            ),
            SizedBox(
              height: 40,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
                for (final c in cats)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(label: Text(c), selected: query.isEmpty && c == tab, showCheckmark: false, onSelected: (_) => setS(() => tab = c)),
                  ),
              ]),
            ),
            Expanded(
              child: list.isEmpty
                  ? Center(child: Text('No gift matches that.', style: TextStyle(color: pal.muted)))
                  : GridView.builder(
                      padding: const EdgeInsets.all(12),
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 4, mainAxisSpacing: 8, crossAxisSpacing: 8, childAspectRatio: 0.9),
                      itemCount: list.length,
                      itemBuilder: (_, i) {
                        final g = list[i];
                        return InkWell(
                          onTap: () => setS(() => sel = '${g['code']}'),
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            decoration: BoxDecoration(
                              color: pal.surfaceSoft,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: sel == '${g['code']}' ? MigColors.brand : Colors.transparent, width: 2),
                            ),
                            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                              SizedBox(height: 34, child: Center(child: GiftIconWidget(icon: '${g['icon']}', size: 30, baseUrl: app.api.baseUrl))),
                              Text('${g['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 11, fontWeight: FontWeight.w800)),
                              Text('💳 ${g['price']}', style: TextStyle(color: pal.muted, fontSize: 10.5)),
                            ]),
                          ),
                        );
                      },
                    ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
                child: SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: chosen == null
                        ? null
                        : () async {
                            try {
                              final r = await app.api.post('/buzz/${item.id}/tip', {'code': sel});
                              app.showToast('Gift sent! 🎁');
                              if (ctx.mounted) Navigator.pop(ctx);
                              onDone((r['tips'] as num?)?.toInt() ?? item.tips + 1);
                              app.refreshMe();
                            } catch (e) {
                              app.showToast(e.toString(), isError: true);
                            }
                          },
                    child: Text(chosen == null ? 'Send gift' : 'Send ${chosen['name']} · ${chosen['price']}'),
                  ),
                ),
              ),
            ),
          ]),
        ),
      );
    });
  });
}

/// Who sent gifts on a post.
Future<void> showTippersSheet(BuildContext context, AppState app, int buzzId) async {
  List tips;
  try {
    tips = ((await app.api.get('/buzz/$buzzId/tips'))['tips'] as List?) ?? const [];
  } catch (e) {
    app.showToast(e.toString(), isError: true);
    return;
  }
  if (!context.mounted) return;
  await _sheet(context, (ctx) {
    final pal = MigPalette.of(ctx);
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.6),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Gifts on this post · ${tips.length}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
          Flexible(
            child: ListView(shrinkWrap: true, children: [
              for (final t in tips.whereType<Map>())
                ListTile(
                  leading: MigAvatar(avatar: t['avatar'] is Map ? Map<String, dynamic>.from(t['avatar'] as Map) : const {}, name: '${t['username']}', activeFrame: '${t['activeFrame'] ?? ''}', size: 40),
                  title: Text('@${t['username']}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                  subtitle: Text('sent ${t['gift']}', style: TextStyle(color: pal.muted)),
                  trailing: GiftIconWidget(icon: '${t['icon']}', size: 30, baseUrl: app.api.baseUrl),
                  onTap: () {
                    Navigator.pop(ctx);
                    showUserProfileSheet(context, app, (t['userId'] as num).toInt());
                  },
                ),
            ]),
          ),
        ]),
      ),
    );
  });
}

Future<void> showPeopleSheet(BuildContext context, AppState app, int userId, String kind) {
  return _sheet(context, (_) => _PeopleSheet(app: app, userId: userId, kind: kind));
}

class _PeopleSheet extends StatefulWidget {
  final AppState app;
  final int userId;
  final String kind;
  const _PeopleSheet({required this.app, required this.userId, required this.kind});
  @override
  State<_PeopleSheet> createState() => _PeopleSheetState();
}

class _PeopleSheetState extends State<_PeopleSheet> {
  List<Map>? _users;

  @override
  void initState() {
    super.initState();
    widget.app.api.get('/social/${widget.kind}/${widget.userId}').then((r) {
      if (mounted) setState(() => _users = ((r['users'] as List?) ?? const []).whereType<Map>().map((m) => Map.from(m)).toList());
    }).catchError((e) {
      widget.app.showToast(e.toString(), isError: true);
    });
  }

  Future<void> _toggle(Map u) async {
    try {
      final id = (u['id'] as num).toInt();
      if (u['following'] == true) {
        await widget.app.api.delete('/social/follow/$id');
      } else {
        await widget.app.api.post('/social/follow/$id');
      }
      setState(() => u['following'] = !(u['following'] == true));
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final users = _users;
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.6,
      child: Column(children: [
        Text('${widget.kind == 'followers' ? 'Followers' : 'Following'} · ${users?.length ?? 0}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
        Expanded(
          child: users == null
              ? const Center(child: CircularProgressIndicator())
              : users.isEmpty
                  ? Center(child: Text('Nobody yet.', style: TextStyle(color: pal.muted)))
                  : ListView(children: [
                      for (final u in users)
                        _personTile(context, widget.app, u,
                            trailing: u['isMe'] == true
                                ? null
                                : OutlinedButton(onPressed: () => _toggle(u), child: Text(u['following'] == true ? 'Following' : 'Follow'))),
                    ]),
        ),
      ]),
    );
  }
}

/// Posts / Followers / Following / Friends counts and the Follow + Mute buttons on a profile.
class SocialStrip extends StatefulWidget {
  final AppState app;
  final int userId;
  final bool own;
  const SocialStrip({super.key, required this.app, required this.userId, this.own = false});
  @override
  State<SocialStrip> createState() => _SocialStripState();
}

class _SocialStripState extends State<SocialStrip> {
  Map? _d;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/social/profile/${widget.userId}');
      if (mounted) setState(() => _d = r);
    } catch (_) {}
  }

  Future<void> _act(Future<Map<String, dynamic>> Function() f) async {
    try {
      await f();
      await _load();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    if (d == null) return const SizedBox.shrink();
    final pal = MigPalette.of(context);
    final rel = (d['relation'] as Map?) ?? const {};
    Widget stat(String label, Object? n, [VoidCallback? onTap]) => Expanded(
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(12),
            child: Container(
              margin: const EdgeInsets.symmetric(horizontal: 3),
              padding: const EdgeInsets.symmetric(vertical: 8),
              decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(12)),
              child: Column(children: [
                Text('${n ?? 0}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 17)),
                Text(label, style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w700)),
              ]),
            ),
          ),
        );
    final following = rel['following'] == true;
    final muted = rel['muted'] == true;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(children: [
        Row(children: [
          stat('Posts', d['posts']),
          stat('Followers', d['followers'], () => showPeopleSheet(context, widget.app, widget.userId, 'followers')),
          stat('Following', d['following'], () => showPeopleSheet(context, widget.app, widget.userId, 'following')),
          stat('Friends', d['friends']),
        ]),
        if (!widget.own) ...[
          const SizedBox(height: 8),
          Row(children: [
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3),
                child: rel['official'] == true
                    ? const OutlinedButton(onPressed: null, child: Text('Official · everyone follows'))
                    : FilledButton(
                        style: following ? FilledButton.styleFrom(backgroundColor: pal.surfaceSoft, foregroundColor: pal.ink) : FilledButton.styleFrom(backgroundColor: const Color(0xFFF97316)),
                        onPressed: () => _act(() => following ? widget.app.api.delete('/social/follow/${widget.userId}') : widget.app.api.post('/social/follow/${widget.userId}')),
                        child: Text(following ? 'Following ✓' : '+ Follow'),
                      ),
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3),
                child: OutlinedButton(
                  onPressed: () => _act(() => muted ? widget.app.api.delete('/social/mute/${widget.userId}') : widget.app.api.post('/social/mute/${widget.userId}')),
                  child: Text(muted ? 'Unmute posts' : 'Mute posts'),
                ),
              ),
            ),
          ]),
        ],
      ]),
    );
  }
}

// ---------------------------------------------------------------- composer

/// Post box: up to 10 photos (shown from the device while they upload) and a 4-way audience.
class BuzzComposer extends StatefulWidget {
  final AppState app;
  const BuzzComposer({super.key, required this.app});

  @override
  State<BuzzComposer> createState() => _BuzzComposerState();
}

class _BuzzComposerState extends State<BuzzComposer> {
  final _ctrl = TextEditingController();
  final List<PhotoUpload> _photos = [];
  final _titleCtrl = TextEditingController();
  PlaceChoice? _place; // a real place from the map data, or a typed name
  PlaceChoice? _suggested; // nearest business, offered with one tap; nothing is attached until tapped
  final _focus = FocusNode();
  String _audience = 'public';
  bool _posting = false;

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (mounted) setState(() {});
      if (_focus.hasFocus && _place == null && _suggested == null) _suggest();
    });
  }

  /// The composer stays small until you use it.
  bool get _open => _focus.hasFocus || _ctrl.text.isNotEmpty || _titleCtrl.text.isNotEmpty || _photos.isNotEmpty || _place != null;

  Future<void> _suggest() async {
    // Only when location permission was already given: no pop-up out of nowhere.
    try {
      if (await Geolocator.checkPermission() != LocationPermission.whileInUse && await Geolocator.checkPermission() != LocationPermission.always) return;
    } catch (_) {
      return;
    }
    final p = await suggestNearbyPlace(widget.app);
    if (mounted && p != null && _place == null) setState(() => _suggested = p);
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _focus.dispose();
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _post() async {
    final text = _ctrl.text.trim();
    if (_photos.any((p) => p.failed)) {
      widget.app.showToast('A photo failed to upload: tap it to retry or remove it', isError: true);
      return;
    }
    if (_photos.any((p) => p.url == null)) {
      widget.app.showToast('Wait for the photo to finish uploading…', isError: true);
      return;
    }
    if (_photos.isEmpty && text.length < 2 && _titleCtrl.text.trim().length < 2) {
      widget.app.showToast('Write something or add a photo', isError: true);
      return;
    }
    setState(() => _posting = true);
    try {
      await widget.app.api.post('/buzz', {
        'text': text,
        'images': [for (final p in _photos) p.url],
        'audience': _audience,
        if (_titleCtrl.text.trim().isNotEmpty) 'title': _titleCtrl.text.trim(),
        if (_place?.id != null) 'placeId': _place!.id else if (_place != null) 'place': _place!.name,
      });
      _ctrl.clear();
      _titleCtrl.clear();
      _place = null;
      _suggested = null;
      _photos.clear();
      widget.app.showToast('Posted!');
      await widget.app.refreshBuzz();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _posting = false);
  }

  bool get _ready => _ctrl.text.trim().length >= 2 || _photos.isNotEmpty || _titleCtrl.text.trim().length >= 2;

  Future<void> _addPhoto() async {
    if (_photos.length >= 10) {
      widget.app.showToast('You can add up to 10 photos', isError: true);
      return;
    }
    final bytes = await pickLocalPhoto(context, widget.app);
    if (bytes == null || !mounted) return;
    final up = PhotoUpload(bytes);
    setState(() => _photos.add(up));
    up.start(widget.app);
  }

  Widget _tool(MigPalette pal, Widget child, {VoidCallback? onTap}) => Material(
        color: Theme.of(context).colorScheme.primary.withValues(alpha: .12),
        borderRadius: BorderRadius.circular(99),
        child: InkWell(
          borderRadius: BorderRadius.circular(99),
          onTap: onTap,
          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), child: child),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final me = widget.app.me;
    final accent = Theme.of(context).colorScheme.primary;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (me != null) ...[
              MigAvatar(avatar: me.avatar, name: me.username, size: 42, activeFrame: me.activeFrame),
              const SizedBox(width: 12),
            ],
            Expanded(
              child: TextField(
                controller: _ctrl,
                focusNode: _focus,
                maxLength: 20000,
                minLines: 2,
                maxLines: 8,
                onChanged: (_) => setState(() {}),
                keyboardType: TextInputType.multiline,
                style: const TextStyle(fontSize: 15, height: 1.4),
                decoration: InputDecoration(
                  counterText: '',
                  hintText: "What's on your mind?",
                  hintStyle: TextStyle(color: pal.muted),
                  isDense: true,
                  filled: true,
                  fillColor: pal.muted.withValues(alpha: .12),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: accent, width: 1.5)),
                ),
              ),
            ),
          ],
        ),
        if (_open) ...[
          const SizedBox(height: 8),
          TextField(
            controller: _titleCtrl,
            maxLength: 40,
            onChanged: (_) => setState(() {}),
            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            decoration: InputDecoration(counterText: '', hintText: 'Title (optional, shown on your note)', hintStyle: TextStyle(color: pal.muted, fontWeight: FontWeight.w400), isDense: true, filled: true, fillColor: pal.muted.withValues(alpha: .08), contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none)),
          ),
          if (_place != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: InputChip(label: Text('📍 ${_place!.id != null ? '${_place!.icon} ' : ''}${_place!.name}'), onDeleted: () => setState(() => _place = null)),
            )
          else if (_suggested != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: ActionChip(label: Text('📍 Check in at ${_suggested!.icon} ${_suggested!.name}?'), onPressed: () => setState(() { _place = _suggested; _suggested = null; })),
            ),
        ],
        if (_photos.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              for (var i = 0; i < _photos.length; i++)
                Stack(children: [
                  UploadThumb(
                    upload: _photos[i],
                    width: 74,
                    height: 74,
                    radius: BorderRadius.circular(12),
                    onRetry: () => _photos[i].start(widget.app),
                  ),
                  Positioned(
                    right: 2,
                    top: 2,
                    child: InkWell(
                      onTap: () => setState(() => _photos.removeAt(i)),
                      child: const CircleAvatar(radius: 10, backgroundColor: Colors.black54, child: Icon(Icons.close, size: 12, color: Colors.white)),
                    ),
                  ),
                ]),
            ]),
          ),
        const SizedBox(height: 12),
        Divider(height: 1, color: pal.border),
        const SizedBox(height: 12),
        Row(
          children: [
            // Wraps to a second line on narrow phones instead of pushing Post off the screen.
            Expanded(child: Wrap(spacing: 8, runSpacing: 8, children: [
            _tool(
              pal,
              Row(mainAxisSize: MainAxisSize.min, children: [
                const Text('🖼️', style: TextStyle(fontSize: 15)),
                const SizedBox(width: 6),
                Text(_photos.isEmpty ? 'Photo' : 'Photo ${_photos.length}/10', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700, fontSize: 12.5)),
              ]),
              onTap: _addPhoto,
            ),
            _tool(
              pal,
              DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: _audience,
                  isDense: true,
                  dropdownColor: pal.card,
                  iconSize: 18,
                  style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700, fontSize: 12.5),
                  items: [for (final e in _audiences.entries) DropdownMenuItem(value: e.key, child: Text('${e.value.$1} ${e.value.$2}'))],
                  onChanged: (v) => setState(() => _audience = v ?? 'public'),
                ),
              ),
            ),
            _tool(
              pal,
              Row(mainAxisSize: MainAxisSize.min, children: [
                const Text('📍', style: TextStyle(fontSize: 15)),
                const SizedBox(width: 6),
                Text('Check in', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700, fontSize: 12.5)),
              ]),
              onTap: () async {
                final r = await pickPlace(context, widget.app);
                if (r != null && mounted) setState(() { _place = r; _suggested = null; });
              },
            ),
            ])),
            const SizedBox(width: 8),
            FilledButton(
              style: FilledButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 12),
                shape: const StadiumBorder(),
                textStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
              ),
              onPressed: (_posting || !_ready) ? null : _post,
              child: Text(_posting ? '…' : 'Post'),
            ),
          ],
        ),
      ],
    );
  }
}
