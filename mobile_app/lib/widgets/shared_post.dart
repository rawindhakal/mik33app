import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'done_card.dart';
import 'event_cards.dart';
import '../screens/compose_screen.dart';
import 'mig_widgets.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'photo_tools.dart';

/// A Buzz post shared into a chat travels as `[post:ID]` (optionally after a short note).
final _postToken = RegExp(r'\[post:(\d{1,9})\]');
final _eventToken = RegExp(r'\[event:(\d{1,9})(?:\|([^\]]*))?\]');

/// A gift shared into a chat travels as `[gift:ID]`.
final _giftToken = RegExp(r'\[gift:(\d{1,12})(?:\|([^\]]*))?\]');

int? sharedGiftId(String content) {
  final m = _giftToken.firstMatch(content);
  return m == null ? null : int.tryParse(m[1]!);
}

String sharedGiftNote(String content) => content.replaceAll(_giftToken, '').trim();

/// A gift someone sent or received, drawn on posts and inside chats.
class GiftChip extends StatelessWidget {
  final AppState app;
  final Map<String, dynamic> gift;
  const GiftChip({super.key, required this.app, required this.gift});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 6),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(16), border: Border.all(color: pal.border)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        GiftIconWidget(icon: '${gift['icon']}', size: 44, baseUrl: app.api.baseUrl),
        const SizedBox(width: 12),
        Flexible(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${gift['name']}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900)),
            Text('@${gift['from']} → @${gift['to']}', style: TextStyle(color: pal.muted, fontSize: 12)),
          ]),
        ),
      ]),
    );
  }
}

class SharedGiftCard extends StatefulWidget {
  final AppState app;
  final int giftId;
  const SharedGiftCard({super.key, required this.app, required this.giftId});

  @override
  State<SharedGiftCard> createState() => _SharedGiftCardState();
}

class _SharedGiftCardState extends State<SharedGiftCard> {
  late final Future<Map<String, dynamic>> _gift = widget.app.api.get('/store/gifts/${widget.giftId}');

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
        future: _gift,
        builder: (context, s) {
          final g = s.data?['gift'];
          if (g is Map) return GiftChip(app: widget.app, gift: Map<String, dynamic>.from(g));
          return Text(s.hasError ? '🎁 Gift unavailable' : '🎁 Loading gift…', style: TextStyle(color: MigPalette.of(context).muted, fontSize: 13));
        },
      );
}

/// A gift goes to chats as a card, or onto your profile as a post.
Future<void> showShareGiftSheet(BuildContext context, AppState app, Map<String, dynamic> gift) {
  final id = (gift['id'] as num).toInt();
  final icon = '${gift['icon']}';
  final image = isGiftImageUrl(icon);
  return _shareSheet(
    context,
    app,
    heading: 'Share gift',
    sentTitle: 'Gift shared',
    token: '[gift:$id]',
    path: '/',
    preview: (photo: image ? icon : '', icon: image ? '🎁' : icon, title: '${gift['name']}', text: '@${gift['from']} → @${gift['to']}'),
    logged: () {},
    onProfile: () async => await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ComposeScreen(app: app, gift: gift))),
  );
}

/// Your latest gifts, each one shareable.
Future<void> showMyGifts(BuildContext context, AppState app) async {
  List<Map<String, dynamic>> gifts;
  try {
    final r = await app.api.get('/store/gifts/mine');
    gifts = ((r['gifts'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  } catch (e) {
    return app.showToast('$e', isError: true);
  }
  if (!context.mounted) return;
  final picked = await showModalBottomSheet<Map<String, dynamic>>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * .7),
        child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), children: [
          const Text('My gifts', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
          if (gifts.isEmpty) const Padding(padding: EdgeInsets.all(12), child: Text('No gifts yet.')),
          for (final g in gifts)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: GiftIconWidget(icon: '${g['icon']}', size: 36, baseUrl: app.api.baseUrl),
              title: Text('${g['name']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(g['toId'] == app.me?.id ? 'from @${g['from']}' : 'to @${g['to']}'),
              trailing: TextButton(onPressed: () => Navigator.pop(ctx, g), child: const Text('Share')),
            ),
        ]),
      ),
    ),
  );
  if (picked != null && context.mounted) await showShareGiftSheet(context, app, picked);
}

int? sharedPostId(String content) {
  final m = _postToken.firstMatch(content);
  return m == null ? null : int.tryParse(m[1]!);
}

/// The note that was typed with the post, without the token.
String sharedPostNote(String content) => content.replaceAll(_postToken, '').trim();

String sharedPostPreview(String text) => text.replaceAll(_postToken, '📰 Shared a post').replaceAllMapped(_giftToken, (m) => '🎁 ${m[2] ?? 'Shared a gift'}').replaceAllMapped(_eventToken, (m) => '🎟️ ${m[2] ?? 'Shared an event'}');

/// An event shared into a chat travels as `[event:ID]`.
int? sharedEventId(String content) {
  final m = _eventToken.firstMatch(content);
  return m == null ? null : int.tryParse(m[1]!);
}

String sharedEventNote(String content) => content.replaceAll(_eventToken, '').trim();

/// Compact card for a shared event inside a chat bubble. Tap for tickets.
class SharedEventCard extends StatefulWidget {
  final AppState app;
  final int eventId;
  const SharedEventCard({super.key, required this.app, required this.eventId});

  @override
  State<SharedEventCard> createState() => _SharedEventCardState();
}

class _SharedEventCardState extends State<SharedEventCard> {
  Map<String, dynamic>? _e;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    widget.app.api.get('/events/${widget.eventId}').then((r) {
      if (mounted) setState(() => _e = Map<String, dynamic>.from(r['event'] as Map));
    }).catchError((_) {
      if (mounted) setState(() => _failed = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final e = _e;
    final pal = MigPalette.of(context);
    return SizedBox(
      width: 260,
      child: e == null
          ? Text(_failed ? '🎟️ Event unavailable' : '🎟️ Loading event…', style: TextStyle(color: pal.muted, fontSize: 13))
          : EventChip(app: widget.app, event: e),
    );
  }
}

/// Compact card for a shared post inside a chat bubble. Tap to read the whole post.
class SharedPostCard extends StatefulWidget {
  final AppState app;
  final int postId;
  const SharedPostCard({super.key, required this.app, required this.postId});

  @override
  State<SharedPostCard> createState() => _SharedPostCardState();
}

class _SharedPostCardState extends State<SharedPostCard> {
  MigBuzzItem? _item;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/buzz/${widget.postId}');
      final raw = res['item'];
      if (raw is Map && mounted) setState(() => _item = MigBuzzItem.fromJson(Map<String, dynamic>.from(raw)));
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  void _open(MigBuzzItem t) {
    final pal = MigPalette.of(context);
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: pal.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        maxChildSize: 0.95,
        builder: (_, scroll) => ListView(
          controller: scroll,
          padding: const EdgeInsets.all(16),
          children: [
            Text('@${t.actorName}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 16)),
            const SizedBox(height: 8),
            if (_bodyText(t).isNotEmpty) Text(_bodyText(t), style: TextStyle(color: pal.ink, fontSize: 15, height: 1.4)),
            for (final u in _photos(t))
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: ClipRRect(borderRadius: BorderRadius.circular(14), child: Image.network(photoUrl(widget.app, u))),
              ),
          ],
        ),
      ),
    );
  }

  String _bodyText(MigBuzzItem t) => (t.text.isNotEmpty ? t.text : t.detail).trim();
  List<String> _photos(MigBuzzItem t) => t.images.isNotEmpty ? t.images : (t.imageUrl.isNotEmpty ? [t.imageUrl] : const []);

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final t = _item;
    final photos = t == null ? const <String>[] : _photos(t);
    return GestureDetector(
      onTap: t == null ? null : () => _open(t),
      child: Container(
        width: 240,
        margin: const EdgeInsets.only(top: 4),
        decoration: BoxDecoration(
          color: pal.isDark ? const Color(0xFF111827) : const Color(0xFFF1F5F9),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: pal.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (photos.isNotEmpty)
              SizedBox(
                height: 120,
                width: double.infinity,
                child: Image.network(photoUrl(widget.app, photos.first), fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink()),
              ),
            Padding(
              padding: const EdgeInsets.all(10),
              child: t == null
                  ? Text(_failed ? '📰 Post unavailable' : '📰 Loading post…', style: TextStyle(color: pal.muted, fontSize: 13))
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('📰 @${t.actorName}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13)),
                        if (_bodyText(t).isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(_bodyText(t), maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 13, height: 1.35)),
                          ),
                        const SizedBox(height: 4),
                        Text('Tap to open', style: TextStyle(color: pal.muted, fontSize: 11)),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "Share" sheet: pick people and chats, add a note, send once. Or copy the link.
Future<void> showSharePostSheet(BuildContext context, AppState app, int postId) async {
  MigBuzzItem? post;
  try {
    final raw = (await app.api.get('/buzz/$postId'))['item'];
    if (raw is Map) post = MigBuzzItem.fromJson(Map<String, dynamic>.from(raw));
  } catch (_) {}
  if (!context.mounted) return;
  final body = post == null ? '' : (post.text.isNotEmpty ? post.text : post.detail).trim();
  return _shareSheet(
    context,
    app,
    heading: 'Share post',
    sentTitle: 'Post sent',
    token: '[post:$postId]',
    path: '/p/$postId',
    preview: post == null
        ? null
        : (photo: post.images.isNotEmpty ? post.images.first : post.imageUrl, icon: '📝', title: '@${post.actorName}', text: body.isEmpty ? 'Photo post' : body),
    logged: () => app.api.post('/buzz/$postId/share', {}).ignore(),
  );
}

/// An event goes to chats as a card, or onto your profile as a post that tags it.
Future<void> showShareEventSheet(BuildContext context, AppState app, Map<String, dynamic> event) {
  final id = (event['id'] as num).toInt();
  return _shareSheet(
    context,
    app,
    heading: 'Share event',
    sentTitle: 'Event shared',
    token: '[event:$id]',
    path: '/e/$id',
    preview: (photo: '${event['coverUrl'] ?? ''}', icon: '🎟️', title: '${event['title']}', text: eventPlace(event)),
    logged: () {},
    onProfile: () async => await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ComposeScreen(app: app, event: event))),
  );
}

Future<void> _shareSheet(
  BuildContext context,
  AppState app, {
  required String heading,
  required String sentTitle,
  required String token,
  required String path,
  required ({String photo, String icon, String title, String text})? preview,
  required VoidCallback logged,
  Future<void> Function()? onProfile,
}) async {
  final pal = MigPalette.of(context);
  final note = TextEditingController();
  final picked = <String>{};
  final sentCount = await showModalBottomSheet<int>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: pal.card,
    builder: (ctx) {
      final chats = app.openChats.values.toList()..sort((a, b) => b.lastActivity.compareTo(a.lastActivity));
      final openPeerIds = chats.where((c) => c.room.isDm).map((c) => c.room.peerId).toSet();
      final friends = app.friends.where((f) => !openPeerIds.contains(f.id)).toList();
      var busy = false;

      return StatefulBuilder(builder: (ctx, setS) {
        Widget person(String key, String name, Widget avatar) {
          final on = picked.contains(key);
          return InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => setS(() => on ? picked.remove(key) : picked.add(key)),
            child: SizedBox(
              width: 76,
              child: Column(children: [
                Stack(clipBehavior: Clip.none, children: [
                  avatar,
                  if (on)
                    Positioned(
                      right: -4,
                      bottom: -4,
                      child: Container(
                        decoration: BoxDecoration(color: kActionColor, shape: BoxShape.circle, border: Border.all(color: pal.card, width: 2)),
                        padding: const EdgeInsets.all(2),
                        child: const Icon(Icons.check_rounded, size: 13, color: Colors.white),
                      ),
                    ),
                ]),
                const SizedBox(height: 6),
                Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 11.5, fontWeight: FontWeight.w700)),
              ]),
            ),
          );
        }

        Future<void> send() async {
          setS(() => busy = true);
          final text = note.text.trim();
          final content = text.isEmpty ? token : '$text $token';
          var sent = 0;
          for (final c in chats.where((c) => picked.contains('r${c.room.id}'))) {
            app.sendMessage(c.room.id, content);
            sent++;
          }
          for (final f in friends.where((f) => picked.contains('f${f.id}'))) {
            // Open the DM quietly, send, and stay on the post.
            if (!await app.openDmWith(f.id, activate: false)) continue;
            final rid = app.openChats.values.firstWhere((s) => s.room.isDm && s.room.peerId == f.id).room.id;
            app.sendMessage(rid, content);
            sent++;
          }
          if (ctx.mounted) Navigator.pop(ctx, sent);
        }

        return Padding(
          padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(heading, style: TextStyle(color: pal.ink, fontSize: 18, fontWeight: FontWeight.w900)),
                if (preview != null)
                  Container(
                    margin: const EdgeInsets.only(top: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(14)),
                    child: Row(children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: preview.photo.isEmpty
                            ? Container(width: 48, height: 48, color: pal.card, alignment: Alignment.center, child: Text(preview.icon, style: const TextStyle(fontSize: 22)))
                            : Image.network(photoUrl(app, preview.photo), width: 48, height: 48, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(width: 48, height: 48)),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(preview.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13)),
                          Text(preview.text, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12)),
                        ]),
                      ),
                    ]),
                  ),
                const SizedBox(height: 14),
                if (chats.isEmpty && friends.isEmpty)
                  Text('Follow people who follow you back to send posts to them.', style: TextStyle(color: pal.muted, fontSize: 13))
                else
                  SizedBox(
                    height: 74,
                    child: ListView(scrollDirection: Axis.horizontal, children: [
                      for (final f in friends) person('f${f.id}', f.displayName.isNotEmpty ? f.displayName : f.username, MigAvatar(avatar: f.avatar, name: f.username, size: 48, activeFrame: f.activeFrame)),
                      for (final c in chats)
                        person('r${c.room.id}', c.room.name, CircleAvatar(radius: 24, backgroundColor: pal.surfaceSoft, child: Icon(c.room.isDm ? Icons.mail_rounded : Icons.forum_rounded, color: pal.ink))),
                    ]),
                  ),
                Divider(height: 20, color: pal.border),
                Row(children: [
                  for (final (icon, label, tap) in <(IconData, String, Future<void> Function())>[
                    if (onProfile != null) (Icons.person_rounded, 'My profile', () async {
                      Navigator.pop(ctx);
                      await onProfile();
                    }),
                    (Icons.link_rounded, 'Copy link', () async {
                      await Clipboard.setData(ClipboardData(text: '${app.api.baseUrl}$path'));
                      logged();
                      app.showToast('Link copied');
                      if (ctx.mounted) Navigator.pop(ctx);
                    }),
                  ])
                    InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: tap,
                      child: SizedBox(
                        width: 76,
                        child: Column(children: [
                          CircleAvatar(radius: 24, backgroundColor: pal.surfaceSoft, child: Icon(icon, color: pal.ink)),
                          const SizedBox(height: 6),
                          Text(label, style: TextStyle(color: pal.ink, fontSize: 11.5, fontWeight: FontWeight.w700)),
                        ]),
                      ),
                    ),
                ]),
                if (picked.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  TextField(
                    controller: note,
                    maxLength: 200,
                    decoration: InputDecoration(hintText: 'Add a message (optional)', counterText: '', filled: true, fillColor: pal.surfaceSoft, border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none)),
                  ),
                  const SizedBox(height: 10),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: kActionColor, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14)),
                    onPressed: busy ? null : send,
                    child: Text(picked.length > 1 ? 'Send to ${picked.length}' : 'Send', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                  ),
                ],
              ]),
            ),
          ),
        );
      });
    },
  );
  if (sentCount == null || sentCount == 0) return;
  logged();
  if (context.mounted) await showDoneCard(context, icon: const Icon(Icons.send_rounded, size: 46, color: kActionColor), title: sentCount > 1 ? 'Sent to $sentCount chats' : sentTitle);
}
