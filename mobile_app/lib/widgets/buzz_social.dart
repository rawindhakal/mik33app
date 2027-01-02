import 'dart:async';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import 'done_card.dart';
import '../core/countries.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'buzz_post_card.dart' show buzzAgo;
import 'mig_widgets.dart';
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
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.mode_comment_outlined, size: 20, color: pal.muted, semanticLabel: 'Comment'),
          if (item.comments > 0) Text(' ${item.comments}', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: pal.muted)),
        ]),
      ),
    );
  }
}

class CommentSheet extends StatefulWidget {
  final AppState app;
  final int buzzId;
  final int postAuthorId;
  /// On the post page: [header] (the post) scrolls with the comments and [actions] sit beside the input.
  final Widget? header;
  final List<Widget> actions;
  const CommentSheet({super.key, required this.app, required this.buzzId, required this.postAuthorId, this.header, this.actions = const []});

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

  Widget _badge(String label, Color color) => Container(
        margin: const EdgeInsets.only(left: 6, top: 2),
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
        decoration: BoxDecoration(color: color.withValues(alpha: .13), borderRadius: BorderRadius.circular(99)),
        child: Text(label, style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.w800)),
      );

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
                Row(children: [
                  Flexible(child: Text('${c['username']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5, color: MigColors.usernameColor(role: c['role']?.toString(), username: '${c['username']}')))),
                  if (c['isAuthor'] == true) _badge('Author', const Color(0xFFFF2E63)),
                ]),
                const SizedBox(height: 2),
                LinkedText(app: widget.app, text: '${c['content']}', style: TextStyle(color: pal.ink, fontSize: 14, height: 1.4)),
                Wrap(children: [
                  Padding(padding: const EdgeInsets.only(right: 14, top: 3), child: Text(buzzAgo('${c['createdAt'] ?? ''}'), style: TextStyle(fontSize: 11.5, color: pal.muted))),
                  act('${liked ? '❤️' : '🤍'}${likes > 0 ? ' $likes' : ''}', () => _like(c), color: liked ? const Color(0xFFE5484D) : null),
                  if (c['authorLiked'] == true) Padding(padding: const EdgeInsets.only(right: 8), child: _badge('Author liked', pal.muted)),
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
    final header = widget.header;
    final rows = [
      for (final c in top) ...[
        _row(c, pal),
        for (final r in kids[(c['id'] as num).toInt()] ?? const <Map>[]) _row(r, pal, reply: true),
      ],
    ];
    final empty = Center(child: Padding(padding: const EdgeInsets.all(12), child: Text('No comments yet — be the first.', style: TextStyle(color: pal.muted))));
    final body = Column(
      children: [
        if (header == null) Text('Comments', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
        Expanded(
          child: header != null
              ? ListView(padding: const EdgeInsets.all(12), children: [header, const SizedBox(height: 4), if (_loading) const Center(child: CircularProgressIndicator()) else if (rows.isEmpty) empty else ...rows])
              : _loading
                  ? const Center(child: CircularProgressIndicator())
                  : rows.isEmpty
                      ? empty
                      : ListView(padding: const EdgeInsets.all(14), children: rows),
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
        Container(
          decoration: header != null ? BoxDecoration(color: pal.card, border: Border(top: BorderSide(color: pal.border))) : null,
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 6, 6, 8),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _ctrl,
                      focusNode: _focus,
                      maxLength: 220,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _send(),
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(counterText: '', hintText: header != null ? 'Say something…' : 'Add a comment…', isDense: true),
                    ),
                  ),
                  if (header == null || _ctrl.text.trim().isNotEmpty)
                    IconButton(onPressed: _sending ? null : _send, icon: const Icon(Icons.send_rounded, color: MigColors.brand))
                  else
                    ...widget.actions,
                ],
              ),
            ),
          ),
        ),
      ],
    );
    if (header != null) return body; // the page's Scaffold already makes room for the keyboard
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(height: MediaQuery.sizeOf(context).height * 0.68, child: body),
    );
  }
}

// ---------------------------------------------------------------- reactors, report, tip, people

Widget _personTile(BuildContext context, AppState app, Map u, {Widget? trailing, VoidCallback? onTap}) {
  final pal = MigPalette.of(context);
  return ListTile(
    dense: true,
    leading: MigAvatar(avatar: u['avatar'] is Map ? Map<String, dynamic>.from(u['avatar'] as Map) : const {}, name: '${u['username']}', size: 38),
    title: Text('@${u['username']}', style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: u['role']?.toString(), username: '${u['username']}'))),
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
  ('minor_safety', 'A child is at risk'),
  ('other', 'Something else'),
];

Future<void> showReportSheet(BuildContext context, AppState app, String kind, int id) async {
  final what = kind == 'post' ? 'post' : 'comment';
  final reason = await _sheet<String>(context, (ctx) {
    final pal = MigPalette.of(ctx);
    return SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text('Report this $what', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 17)),
        const SizedBox(height: 2),
        Text('Why? The author won’t know it was you.', style: TextStyle(color: pal.muted, fontSize: 12.5)),
        const SizedBox(height: 6),
        for (final r in _reasons)
          ListTile(
            title: Text(r.$2, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
            trailing: Icon(Icons.chevron_right_rounded, color: pal.muted),
            onTap: () => Navigator.pop(ctx, r.$1),
          ),
        const SizedBox(height: 8),
      ]),
    );
  });
  if (reason == null) return;
  try {
    final res = await app.api.post(kind == 'post' ? '/buzz/$id/report' : '/buzz/comments/$id/report', {'reason': reason});
    if (!context.mounted) return;
    final again = res['already'] == true;
    await showDoneCard(context,
        icon: const Icon(Icons.check_rounded, size: 52, color: Color(0xFF16A34A)),
        title: again ? 'Already reported' : 'Report sent',
        sub: again ? 'Our moderators have it.' : 'Thanks — our moderators will take a look.');
  } catch (e) {
    app.showToast(e.toString(), isError: true);
  }
}

/// Asks for an optional comment; returns it (maybe empty) or null when dismissed.
Future<String?> showRepostSheet(BuildContext context) async {
  final ctrl = TextEditingController();
  final text = await _sheet<String>(context, (ctx) {
    final pal = MigPalette.of(ctx);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 12 + MediaQuery.viewInsetsOf(ctx).bottom),
      child: SafeArea(
        top: false,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Repost', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 18)),
          const SizedBox(height: 2),
          Text('Your followers will see it on your profile and in their feed.', style: TextStyle(color: pal.muted, fontSize: 12.5)),
          const SizedBox(height: 12),
          TextField(
            controller: ctrl,
            minLines: 2,
            maxLines: 4,
            maxLength: 220,
            decoration: InputDecoration(hintText: 'Add your thoughts (optional)', counterText: '', filled: true, fillColor: pal.surfaceSoft, border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none)),
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: kActionColor, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14)),
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            icon: const Icon(Icons.repeat_rounded),
            label: const Text('Repost now', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          ),
        ]),
      ),
    );
  });
  return text;
}

Color _giftColor(Object? hex) {
  final v = int.tryParse('${hex ?? ''}'.replaceAll('#', ''), radix: 16);
  return v == null ? MigColors.brand : Color(0xFF000000 | v);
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
  final balance = (cat['mikCredit'] as num?)?.toInt() ?? 0;
  String? sel = gifts.isNotEmpty ? '${gifts.first['code']}' : null;
  String tab = 'All';
  String query = '';
  bool busy = false;
  final countryNames = {for (final c in migCountries) c.code: c.name};
  final sent = await _sheet<Map>(context, (ctx) {
    final pal = MigPalette.of(ctx);
    return StatefulBuilder(builder: (ctx, setS) {
      // Search matches the gift name, its category and, for country gifts, the country.
      final list = gifts.where((g) {
        if (query.isEmpty) return tab == 'All' || g['category'] == tab;
        return '${g['name']} ${g['category']} ${countryNames[g['country']] ?? ''}'.toLowerCase().contains(query);
      }).toList();
      final chosen = gifts.where((g) => '${g['code']}' == sel).firstOrNull;
      final short = chosen != null && ((chosen['price'] as num?)?.toInt() ?? 0) > balance;
      final inset = MediaQuery.viewInsetsOf(ctx).bottom;
      return Padding(
        padding: EdgeInsets.only(bottom: inset),
        child: SizedBox(
          height: (MediaQuery.sizeOf(ctx).height - inset) * 0.72,
          child: Column(children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(children: [
                MigAvatar(avatar: item.actorAvatar, name: item.actorName, size: 40),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Send a gift', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 16)),
                    Text('to @${item.actorName}', style: TextStyle(color: pal.muted, fontSize: 12.5)),
                  ]),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(99)),
                  child: Text('💳 $balance', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 13)),
                ),
              ]),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
              child: TextField(
                onChanged: (v) => setS(() => query = v.trim().toLowerCase()),
                decoration: InputDecoration(
                  isDense: true,
                  filled: true,
                  fillColor: pal.surfaceSoft,
                  hintText: 'Search ${gifts.length} gifts',
                  prefixIcon: const Icon(Icons.search_rounded, size: 20),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(99), borderSide: BorderSide.none),
                ),
              ),
            ),
            SizedBox(
              height: 40,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
                for (final c in cats)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(c),
                      selected: query.isEmpty && c == tab,
                      showCheckmark: false,
                      shape: const StadiumBorder(),
                      side: BorderSide.none,
                      backgroundColor: pal.surfaceSoft,
                      selectedColor: pal.ink,
                      labelStyle: TextStyle(color: query.isEmpty && c == tab ? pal.card : pal.muted, fontWeight: FontWeight.w800, fontSize: 12.5),
                      onSelected: (_) => setS(() => tab = c),
                    ),
                  ),
              ]),
            ),
            Expanded(
              child: list.isEmpty
                  ? Center(child: Text('No gift matches that.', style: TextStyle(color: pal.muted)))
                  : GridView.builder(
                      padding: const EdgeInsets.all(12),
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 4, mainAxisSpacing: 6, crossAxisSpacing: 6, childAspectRatio: 0.82),
                      itemCount: list.length,
                      itemBuilder: (_, i) {
                        final g = list[i];
                        final on = sel == '${g['code']}';
                        final color = _giftColor(g['color']);
                        return InkWell(
                          onTap: () => setS(() => sel = '${g['code']}'),
                          borderRadius: BorderRadius.circular(16),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 160),
                            padding: const EdgeInsets.symmetric(horizontal: 3),
                            decoration: BoxDecoration(
                              color: on ? color.withValues(alpha: 0.13) : Colors.transparent,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: on ? color : Colors.transparent, width: 2),
                            ),
                            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                              AnimatedScale(
                                scale: on ? 1.2 : 1,
                                duration: const Duration(milliseconds: 220),
                                curve: Curves.easeOutBack,
                                child: SizedBox(height: 40, child: Center(child: GiftIconWidget(icon: '${g['icon']}', size: 34, baseUrl: app.api.baseUrl))),
                              ),
                              const SizedBox(height: 4),
                              Text('${g['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 11.5, fontWeight: FontWeight.w800)),
                              Text('💳 ${g['price']}', style: TextStyle(color: pal.muted, fontSize: 11)),
                            ]),
                          ),
                        );
                      },
                    ),
            ),
            Divider(height: 1, color: pal.border),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                child: Row(children: [
                  if (chosen != null) ...[
                    GiftIconWidget(icon: '${chosen['icon']}', size: 34, baseUrl: app.api.baseUrl),
                    const SizedBox(width: 8),
                  ],
                  Expanded(
                    child: chosen == null
                        ? const SizedBox.shrink()
                        : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${chosen['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 13.5)),
                            Text('💳 ${chosen['price']}', style: TextStyle(color: pal.muted, fontSize: 12)),
                          ]),
                  ),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: kActionColor, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12)),
                    onPressed: chosen == null || short || busy
                        ? null
                        : () async {
                            setS(() => busy = true);
                            try {
                              final r = await app.api.post('/buzz/${item.id}/tip', {'code': sel});
                              if (ctx.mounted) Navigator.pop(ctx, {'gift': chosen, 'tips': r['tips']});
                            } catch (e) {
                              app.showToast(e.toString(), isError: true);
                              if (ctx.mounted) setS(() => busy = false);
                            }
                          },
                    child: Text(short ? 'Not enough credit' : 'Send 🎁', style: const TextStyle(fontWeight: FontWeight.w900)),
                  ),
                ]),
              ),
            ),
          ]),
        ),
      );
    });
  });
  if (sent == null) return;
  onDone((sent['tips'] as num?)?.toInt() ?? item.tips + 1);
  app.refreshMe();
  final gift = sent['gift'] as Map;
  if (context.mounted) {
    await showDoneCard(context, icon: GiftIconWidget(icon: '${gift['icon']}', size: 58, baseUrl: app.api.baseUrl), title: 'Gift sent!', sub: '${gift['name']} → @${item.actorName}');
  }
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
                  title: Text('@${t['username']}', style: TextStyle(color: MigColors.usernameColor(username: '${t['username']}'), fontWeight: FontWeight.w800)),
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
                                : OutlinedButton(onPressed: () => _toggle(u), child: Text(u['following'] == true ? 'Following' : widget.kind == 'followers' && widget.userId == widget.app.me?.id ? 'Follow back' : 'Follow'))),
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
