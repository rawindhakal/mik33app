import 'package:flutter/material.dart';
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

/// "Share" sheet: pick one of your open chatrooms / DMs, or a friend, and the post lands there.
Future<void> showSharePostSheet(BuildContext context, AppState app, int postId) async {
  final pal = MigPalette.of(context);
  final note = TextEditingController();
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: pal.card,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (ctx) {
      final chats = app.openChats.values.toList()..sort((a, b) => b.lastActivity.compareTo(a.lastActivity));
      final openPeerIds = chats.where((c) => c.room.isDm).map((c) => c.room.peerId).toSet();
      final friends = app.friends.where((f) => !openPeerIds.contains(f.id)).toList();

      Future<void> sendTo(int roomId) async {
        final text = note.text.trim();
        app.sendMessage(roomId, text.isEmpty ? '[post:$postId]' : '$text [post:$postId]');
        Navigator.pop(ctx);
        app.showToast('Post shared');
      }

      Widget tile(String title, String sub, IconData icon, VoidCallback onTap) => ListTile(
            dense: true,
            leading: CircleAvatar(radius: 18, backgroundColor: pal.border, child: Icon(icon, size: 18, color: pal.ink)),
            title: Text(title, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
            subtitle: Text(sub, style: TextStyle(color: pal.muted, fontSize: 12)),
            trailing: Icon(Icons.send_rounded, size: 18, color: pal.muted),
            onTap: onTap,
          );

      return Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
        child: SizedBox(
          height: MediaQuery.of(ctx).size.height * 0.75,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 16, 18, 6),
                child: Text('Share post', style: TextStyle(color: pal.ink, fontSize: 18, fontWeight: FontWeight.w900)),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: TextField(
                  controller: note,
                  maxLength: 200,
                  decoration: const InputDecoration(hintText: 'Add a message (optional)', counterText: ''),
                ),
              ),
              Expanded(
                child: ListView(
                  children: [
                    if (chats.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(18, 8, 18, 0),
                        child: Text('YOUR OPEN CHATS', style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 0.8)),
                      ),
                    for (final c in chats)
                      tile(c.room.isDm ? '@${c.room.name.replaceFirst('@', '')}' : c.room.name, c.room.isDm ? 'Direct message' : 'Chatroom', c.room.isDm ? Icons.mail_rounded : Icons.forum_rounded,
                          () => sendTo(c.room.id)),
                    if (friends.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(18, 12, 18, 0),
                        child: Text('FRIENDS', style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 0.8)),
                      ),
                    for (final f in friends)
                      tile(f.displayName.isNotEmpty ? f.displayName : f.username, 'Send as direct message', Icons.person_rounded, () async {
                        final text = note.text.trim();
                        Navigator.pop(ctx);
                        // Open the DM quietly, send, and stay on the feed.
                        final ok = await app.openDmWith(f.id, activate: false);
                        if (!ok) return;
                        final rid = app.openChats.values.firstWhere((s) => s.room.isDm && s.room.peerId == f.id).room.id;
                        app.sendMessage(rid, text.isEmpty ? '[post:$postId]' : '$text [post:$postId]');
                        app.showToast('Post shared with ${f.username}');
                      }),
                    if (chats.isEmpty && friends.isEmpty)
                      Padding(padding: const EdgeInsets.all(24), child: Text('Open a chat or add a friend first.', style: TextStyle(color: pal.muted))),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
  note.dispose();
}
