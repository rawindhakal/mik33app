import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'done_card.dart';
import 'mig_widgets.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'photo_tools.dart';

/// A Buzz post shared into a chat travels as `[post:ID]` (optionally after a short note).
final _postToken = RegExp(r'\[post:(\d{1,9})\]');

int? sharedPostId(String content) {
  final m = _postToken.firstMatch(content);
  return m == null ? null : int.tryParse(m[1]!);
}

/// The note that was typed with the post, without the token.
String sharedPostNote(String content) => content.replaceAll(_postToken, '').trim();

String sharedPostPreview(String text) => text.replaceAll(_postToken, '📰 Shared a post');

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
      final body = post == null ? '' : (post.text.isNotEmpty ? post.text : post.detail).trim();
      final photo = post == null ? '' : (post.images.isNotEmpty ? post.images.first : post.imageUrl);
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
          final content = text.isEmpty ? '[post:$postId]' : '$text [post:$postId]';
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
                Text('Share post', style: TextStyle(color: pal.ink, fontSize: 18, fontWeight: FontWeight.w900)),
                if (post != null)
                  Container(
                    margin: const EdgeInsets.only(top: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(14)),
                    child: Row(children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: photo.isEmpty
                            ? Container(width: 48, height: 48, color: pal.card, alignment: Alignment.center, child: const Text('📝', style: TextStyle(fontSize: 22)))
                            : Image.network(photoUrl(app, photo), width: 48, height: 48, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(width: 48, height: 48)),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('@${post.actorName}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13)),
                          Text(body.isEmpty ? 'Photo post' : body, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12)),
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
                Align(
                  alignment: Alignment.centerLeft,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () async {
                      await Clipboard.setData(ClipboardData(text: '${app.api.baseUrl}/p/$postId'));
                      app.api.post('/buzz/$postId/share', {}).ignore();
                      app.showToast('Link copied');
                      if (ctx.mounted) Navigator.pop(ctx);
                    },
                    child: SizedBox(
                      width: 76,
                      child: Column(children: [
                        CircleAvatar(radius: 24, backgroundColor: pal.surfaceSoft, child: Icon(Icons.link_rounded, color: pal.ink)),
                        const SizedBox(height: 6),
                        Text('Copy link', style: TextStyle(color: pal.ink, fontSize: 11.5, fontWeight: FontWeight.w700)),
                      ]),
                    ),
                  ),
                ),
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
  app.api.post('/buzz/$postId/share', {}).ignore();
  if (context.mounted) await showDoneCard(context, icon: const Icon(Icons.send_rounded, size: 46, color: kActionColor), title: sentCount > 1 ? 'Sent to $sentCount chats' : 'Post sent');
}
