import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'buzz_social.dart';
import 'mig_widgets.dart';
import 'photo_tools.dart';
import 'user_profile_sheet.dart';

/// "5m ago" style label from the server's UTC timestamp.
String buzzAgo(String raw) {
  if (raw.isEmpty) return '';
  final dt = DateTime.tryParse(raw.contains('T') ? raw : '${raw.replaceFirst(' ', 'T')}Z');
  if (dt == null) return raw;
  final diff = DateTime.now().toUtc().difference(dt.toUtc());
  if (diff.inSeconds < 45) return 'just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes <= 0 ? 1 : diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  if (diff.inDays < 7) return '${diff.inDays}d ago';
  final l = dt.toLocal();
  return '${l.day}/${l.month}/${l.year}';
}

/// A social-media style post card: author, text, photo, like (double-tap the photo too), comments, share, delete.
class BuzzPostCard extends StatefulWidget {
  final AppState app;
  final MigBuzzItem item;
  final bool showAuthor;
  final VoidCallback? onDeleted;
  const BuzzPostCard({super.key, required this.app, required this.item, this.showAuthor = true, this.onDeleted});

  @override
  State<BuzzPostCard> createState() => _BuzzPostCardState();
}

class _BuzzPostCardState extends State<BuzzPostCard> with SingleTickerProviderStateMixin {
  late MigBuzzItem _it = widget.item;
  late final AnimationController _pop = AnimationController(vsync: this, duration: const Duration(milliseconds: 420));
  bool _heart = false;
  bool _expanded = false;
  bool _confirmDelete = false;

  @override
  void didUpdateWidget(covariant BuzzPostCard old) {
    super.didUpdateWidget(old);
    if (old.item != widget.item) _it = widget.item;
  }

  @override
  void dispose() {
    _pop.dispose();
    super.dispose();
  }

  Future<void> _like({bool onlyIfNot = false}) async {
    if (onlyIfNot && _it.likedByMe) return;
    try {
      final r = await widget.app.api.post('/buzz/${_it.id}/like');
      if (!mounted) return;
      setState(() => _it = _it.copyWith(likes: (r['likes'] as num).toInt(), likedByMe: r['likedByMe'] == true));
      _pop.forward(from: 0);
    } catch (e) {
      widget.app.showToast('Could not update like', isError: true);
    }
  }

  Future<void> _delete() async {
    if (!_confirmDelete) {
      setState(() => _confirmDelete = true);
      Timer(const Duration(seconds: 3), () {
        if (mounted) setState(() => _confirmDelete = false);
      });
      return;
    }
    try {
      await widget.app.api.delete('/buzz/${_it.id}');
      widget.app.showToast('Post deleted');
      widget.app.buzzItems = widget.app.buzzItems.where((b) => b.id != _it.id).toList();
      widget.onDeleted?.call();
    } catch (e) {
      widget.app.showToast('Could not delete post', isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final pal = MigPalette.of(context);
    final mine = _it.actorId != null && _it.actorId == app.me?.id;
    final text = _it.text;
    final long = text.length > 160;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: _it.official
          ? BoxDecoration(
              gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0x26F97316), Color(0x14EC4899), Color(0x00FFFFFF)]),
              color: pal.card,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0x8CF97316), width: 1.5),
              boxShadow: const [BoxShadow(color: Color(0x29F97316), blurRadius: 14, offset: Offset(0, 5))],
            )
          : BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              if (widget.showAuthor) ...[
                GestureDetector(
                  onTap: _it.actorId != null ? () => showUserProfileSheet(context, app, _it.actorId!) : null,
                  child: MigAvatar(avatar: _it.actorAvatar, name: _it.actorName, size: 38, activeFrame: _it.actorFrame),
                ),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (widget.showAuthor)
                      Row(
                        children: [
                          RoleBadgeWidget(role: _it.actorRole),
                          const SizedBox(width: 4),
                          Flexible(
                            child: GestureDetector(
                              onTap: _it.actorId != null ? () => showUserProfileSheet(context, app, _it.actorId!) : null,
                              child: Text('@${_it.actorName}',
                                  maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: MigColors.usernameColor(role: _it.actorRole))),
                            ),
                          ),
                          if (_it.official) ...[
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
                              decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFFF97316), Color(0xFFEC4899)]), borderRadius: BorderRadius.circular(99)),
                              child: const Text('OFFICIAL', style: TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w900, letterSpacing: 0.6)),
                            ),
                          ],
                        ],
                      ),
                    Text('${buzzAgo(_it.createdAt)} · ${_it.audience == 'friends' ? '👥 Friends' : '🌍 Public'}', style: TextStyle(fontSize: 11.5, color: pal.muted)),
                  ],
                ),
              ),
              if (mine)
                InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: _delete,
                  child: Padding(
                    padding: const EdgeInsets.all(6),
                    child: _confirmDelete
                        ? const Text('Delete?', style: TextStyle(color: Color(0xFFDC2626), fontWeight: FontWeight.w800, fontSize: 12.5))
                        : Icon(Icons.delete_outline_rounded, size: 20, color: pal.muted),
                  ),
                ),
            ],
          ),
          if (text.isNotEmpty) ...[
            const SizedBox(height: 10),
            GestureDetector(
              onTap: long ? () => setState(() => _expanded = !_expanded) : null,
              child: Text(
                text,
                maxLines: long && !_expanded ? 4 : null,
                overflow: long && !_expanded ? TextOverflow.ellipsis : null,
                style: TextStyle(fontSize: 15.5, height: 1.45, color: pal.ink),
              ),
            ),
          ],
          if (_it.imageUrl.isNotEmpty) ...[
            const SizedBox(height: 10),
            GestureDetector(
              onDoubleTap: () async {
                setState(() => _heart = true);
                Timer(const Duration(milliseconds: 800), () {
                  if (mounted) setState(() => _heart = false);
                });
                await _like(onlyIfNot: true);
              },
              child: Stack(
                alignment: Alignment.center,
                children: [
                  ClipRRect(borderRadius: BorderRadius.circular(14), child: MigPhoto(app: app, url: _it.imageUrl, maxHeight: 360, width: double.infinity)),
                  IgnorePointer(
                    child: AnimatedScale(
                      scale: _heart ? 1.0 : 0.2,
                      duration: const Duration(milliseconds: 350),
                      curve: Curves.easeOutBack,
                      child: AnimatedOpacity(opacity: _heart ? 1 : 0, duration: const Duration(milliseconds: 250), child: const Text('❤️', style: TextStyle(fontSize: 84))),
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 10),
          Divider(height: 1, color: pal.border),
          const SizedBox(height: 4),
          Row(
            children: [
              InkWell(
                borderRadius: BorderRadius.circular(999),
                onTap: _like,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  child: Row(
                    children: [
                      ScaleTransition(
                        scale: TweenSequence<double>([
                          TweenSequenceItem(tween: Tween(begin: 1.0, end: 1.35), weight: 40),
                          TweenSequenceItem(tween: Tween(begin: 1.35, end: 1.0), weight: 60),
                        ]).animate(_pop),
                        child: Text(_it.likedByMe ? '❤️' : '🤍', style: const TextStyle(fontSize: 16)),
                      ),
                      const SizedBox(width: 5),
                      Text('${_it.likes}', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: _it.likedByMe ? const Color(0xFFEF4444) : pal.muted)),
                    ],
                  ),
                ),
              ),
              BuzzCommentButton(app: app, item: _it),
              const Spacer(),
              InkWell(
                borderRadius: BorderRadius.circular(999),
                onTap: () async {
                  final line = '${text.isNotEmpty ? '“${text.length > 120 ? text.substring(0, 120) : text}” — ' : ''}@${_it.actorName} on mig33';
                  await Clipboard.setData(ClipboardData(text: line));
                  app.showToast('Copied to share!');
                },
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  child: Text('↗ Share', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: pal.muted)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// A person's posts, for their profile. `own` only changes the empty-state wording.
class BuzzProfilePosts extends StatefulWidget {
  final AppState app;
  final int userId;
  final bool own;
  const BuzzProfilePosts({super.key, required this.app, required this.userId, this.own = false});

  @override
  State<BuzzProfilePosts> createState() => _BuzzProfilePostsState();
}

class _BuzzProfilePostsState extends State<BuzzProfilePosts> {
  List<MigBuzzItem>? _items;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/buzz/user/${widget.userId}?limit=30');
      if (!mounted) return;
      setState(() => _items = ((res['items'] as List?) ?? const []).whereType<Map>().map((m) => MigBuzzItem.fromJson(Map<String, dynamic>.from(m))).toList());
    } catch (e) {
      if (mounted) setState(() => _error = 'Could not load posts');
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final items = _items;
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(widget.own ? 'My posts' : 'Posts', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
              const Spacer(),
              if (items != null && items.isNotEmpty) Text('${items.length}', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800)),
            ],
          ),
          const SizedBox(height: 10),
          if (_error != null)
            Text(_error!, style: TextStyle(color: pal.muted))
          else if (items == null)
            const Center(child: Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))))
          else if (items.isEmpty)
            Text(widget.own ? 'You haven’t posted yet. Share something from Home!' : 'No posts to show yet.', style: TextStyle(color: pal.muted))
          else
            ...items.map((b) => BuzzPostCard(
                  key: ValueKey('pp_${b.id}'),
                  app: widget.app,
                  item: b,
                  showAuthor: false,
                  onDeleted: () => setState(() => _items = items.where((x) => x.id != b.id).toList()),
                )),
        ],
      ),
    );
  }
}
