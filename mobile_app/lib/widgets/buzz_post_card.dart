import 'dart:async';
import 'dart:ui' show ImageFilter;
import 'package:url_launcher/url_launcher.dart';
import '../core/api_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'buzz_social.dart';
import 'card_style.dart';
import 'done_card.dart';
import 'event_cards.dart';
import 'like_state.dart';
import 'mig_widgets.dart';
import 'photo_tools.dart';
import 'shared_post.dart';
import 'user_profile_sheet.dart';
import '../screens/discover_screen.dart';
import 'place_picker.dart';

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

/// A social-media style post card: reactions (tap = ❤️, hold = pick), threaded comments, repost, gift, report, ⋯ menu for own posts.
class BuzzPostCard extends StatefulWidget {
  final AppState app;
  final MigBuzzItem item;
  final bool showAuthor;
  final VoidCallback? onDeleted;
  final VoidCallback? onChanged;
  /// On the post page the author and the like, comment and save buttons live in the page's own bars.
  final bool detail;
  final ValueChanged<MigBuzzItem>? onItem;
  const BuzzPostCard({super.key, required this.app, required this.item, this.showAuthor = true, this.onDeleted, this.onChanged, this.detail = false, this.onItem});

  @override
  State<BuzzPostCard> createState() => _BuzzPostCardState();
}

class _BuzzPostCardState extends State<BuzzPostCard> {
  late MigBuzzItem _it = widget.item;
  bool _heart = false;
  bool _expanded = false;

  @override
  void didUpdateWidget(covariant BuzzPostCard old) {
    super.didUpdateWidget(old);
    if (old.item != widget.item) _it = widget.item;
  }

  /// The post whose numbers we show: the original when this card is a repost.
  MigBuzzItem get _t => _it.target;

  void _setTarget(MigBuzzItem Function(MigBuzzItem) f) {
    setState(() => _it = _it.original != null ? _it.copyWith(original: f(_it.original!)) : f(_it));
    widget.onItem?.call(_it);
  }

  Future<void> _react(String emoji) async {
    HapticFeedback.selectionClick();
    try {
      final r = await widget.app.api.post('/buzz/${_t.id}/react', {'emoji': emoji});
      if (!mounted) return;
      final rx = <String, int>{};
      ((r['reactions'] as Map?) ?? const {}).forEach((k, v) => rx['$k'] = (v as num).toInt());
      _setTarget((t) => t.copyWith(likes: (r['likes'] as num).toInt(), reactions: rx, myReaction: (r['myReaction'] ?? '').toString(), likedByMe: (r['myReaction'] ?? '') != ''));
      noteLike(_t.id, _t.likedByMe, _t.likes);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _save() async {
    HapticFeedback.selectionClick();
    final saved = _t.savedByMe;
    try {
      final r = saved ? await widget.app.api.delete('/buzz/${_t.id}/save') : await widget.app.api.post('/buzz/${_t.id}/save', {});
      if (!mounted) return;
      _setTarget((t) => t.copyWith(savedByMe: r['saved'] == true || (!saved && r['saved'] != false), saves: (r['saves'] as num?)?.toInt() ?? t.saves + (saved ? -1 : 1)));
      widget.app.showToast(saved ? 'Removed from saved' : 'Saved 🔖');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  void _picker() {
    HapticFeedback.mediumImpact();
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final pal = MigPalette.of(ctx);
        return SafeArea(
          child: Center(
            child: Container(
              margin: const EdgeInsets.all(20),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                for (final e in kBuzzReactions)
                  InkWell(
                    borderRadius: BorderRadius.circular(99),
                    onTap: () {
                      Navigator.pop(ctx);
                      _react(e);
                    },
                    child: Padding(padding: const EdgeInsets.all(8), child: Text(e, style: const TextStyle(fontSize: 28))),
                  ),
              ]),
            ),
          ),
        );
      },
    );
  }

  Future<void> _repost() async {
    final t = _t;
    try {
      if (t.repostedByMe) {
        await widget.app.api.delete('/buzz/${t.id}/repost');
        widget.app.showToast('Repost removed');
        _setTarget((x) => x.copyWith(reposts: (x.reposts - 1).clamp(0, 1 << 30), repostedByMe: false));
      } else {
        final text = await showRepostSheet(context);
        if (text == null) return;
        await widget.app.api.post('/buzz/${t.id}/repost', {'text': text});
        _setTarget((x) => x.copyWith(reposts: x.reposts + 1, repostedByMe: true));
        widget.onChanged?.call();
        if (mounted) await showDoneCard(context, icon: const Icon(Icons.repeat_rounded, size: 46, color: kActionColor), title: 'Reposted!', sub: 'It’s on your profile now.');
      }
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _more() async {
    final pal = MigPalette.of(context);
    final act = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: pal.card,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (!_it.isRepost) ListTile(leading: const Icon(Icons.edit_outlined), title: const Text('Edit text (first 15 min)'), onTap: () => Navigator.pop(ctx, 'edit')),
          ListTile(leading: const Icon(Icons.push_pin_outlined), title: Text(_it.pinned ? 'Unpin from profile' : 'Pin to my profile'), onTap: () => Navigator.pop(ctx, 'pin')),
          ListTile(leading: const Icon(Icons.visibility_outlined), title: const Text('Who can see this'), onTap: () => Navigator.pop(ctx, 'aud')),
          ListTile(leading: const Icon(Icons.delete_outline, color: Color(0xFFDC2626)), title: const Text('Delete', style: TextStyle(color: Color(0xFFDC2626))), onTap: () => Navigator.pop(ctx, 'del')),
        ]),
      ),
    );
    if (act == null || !mounted) return;
    final api = widget.app.api;
    try {
      switch (act) {
        case 'pin':
          final r = await api.post('/buzz/${_it.id}/pin');
          widget.app.showToast(r['pinned'] == true ? 'Pinned to your profile' : 'Unpinned');
          widget.onChanged?.call();
        case 'del':
          await api.delete('/buzz/${_it.id}');
          widget.app.showToast('Post deleted');
          widget.app.buzzItems = widget.app.buzzItems.where((b) => b.id != _it.id).toList();
          widget.onDeleted?.call();
        case 'edit':
          final ctrl = TextEditingController(text: _it.text);
          final ok = await showDialog<bool>(
            context: context,
            builder: (ctx) => AlertDialog(
              title: const Text('Edit post'),
              content: TextField(controller: ctrl, maxLength: 20000, maxLines: 8, minLines: 4),
              actions: [
                TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save')),
              ],
            ),
          );
          if (ok == true) {
            await api.patch('/buzz/${_it.id}', {'text': ctrl.text});
            widget.app.showToast('Post updated');
            widget.onChanged?.call();
            widget.app.refreshBuzz();
          }
        case 'aud':
          final v = await showDialog<String>(
            context: context,
            builder: (ctx) => SimpleDialog(title: const Text('Who can see this?'), children: [
              for (final a in const ['public', 'followers', 'friends', 'private'])
                SimpleDialogOption(onPressed: () => Navigator.pop(ctx, a), child: Text(audienceLabel(a) + (a == _it.audience ? '  ✓' : ''))),
            ]),
          );
          if (v != null) {
            await api.patch('/buzz/${_it.id}', {'audience': v});
            widget.onChanged?.call();
            widget.app.refreshBuzz();
          }
      }
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _notInterested() async {
    final id = _t.id;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Not interested?'),
        content: const Text('This post leaves your feed and you will see fewer like it.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Hide')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await widget.app.api.post('/buzz/$id/not-interested', {});
      hiddenPosts.value = {...hiddenPosts.value, id};
      widget.app.showToast('Got it: hidden from your feed');
      widget.onDeleted?.call();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Widget _photos(MigBuzzItem p, {double h = 440}) {
    final imgs = p.allImages;
    if (imgs.isEmpty) return const SizedBox.shrink();
    final app = widget.app;
    Widget body;
    if (imgs.length == 1) {
      body = _SinglePhoto(app: app, url: imgs[0], maxHeight: h);
    } else {
      // Instagram-style carousel: swipe sideways, counter and dots.
      body = _PhotoCarousel(app: app, urls: imgs);
    }
    return GestureDetector(
      onDoubleTap: () {
        setState(() => _heart = true);
        Timer(const Duration(milliseconds: 800), () {
          if (mounted) setState(() => _heart = false);
        });
        if (_t.myReaction.isEmpty) _react('❤️');
      },
      child: Stack(alignment: Alignment.center, children: [
        body,
        IgnorePointer(
          child: AnimatedScale(
            scale: _heart ? 1.0 : 0.2,
            duration: const Duration(milliseconds: 350),
            curve: Curves.easeOutBack,
            child: AnimatedOpacity(opacity: _heart ? 1 : 0, duration: const Duration(milliseconds: 250), child: const Text('❤️', style: TextStyle(fontSize: 84))),
          ),
        ),
      ]),
    );
  }

  Widget _embedded(MigBuzzItem? o, MigPalette pal) {
    if (o == null) {
      return Container(
        margin: const EdgeInsets.only(top: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(14), border: Border.all(color: pal.border)),
        child: Text('This post is no longer available.', style: TextStyle(color: pal.muted, fontStyle: FontStyle.italic)),
      );
    }
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(14), border: Border.all(color: pal.border)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        GestureDetector(
          onTap: o.actorId != null ? () => showUserProfileSheet(context, widget.app, o.actorId!) : null,
          child: Row(children: [
            MigAvatar(avatar: o.actorAvatar, name: o.actorName, size: 24, activeFrame: o.actorFrame),
            const SizedBox(width: 8),
            Text('@${o.actorName}', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: MigColors.usernameColor(role: o.actorRole, username: o.actorName))),
            Text('  ·  ${buzzAgo(o.createdAt)}', style: TextStyle(color: pal.muted, fontSize: 12)),
          ]),
        ),
        if (o.text.isNotEmpty) ...[
          const SizedBox(height: 6),
          LinkedText(app: widget.app, text: o.text, style: TextStyle(fontSize: 14.5, height: 1.4, color: pal.ink)),
        ],
        if (o.allImages.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: _photos(o, h: 260)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    final pal = MigPalette.of(context);
    final mine = _it.actorId != null && _it.actorId == app.me?.id;
    final t = _t;
    final text = _it.text;
    final long = text.length > 220 || '\n'.allMatches(text).length >= 5;
    final mineTarget = t.actorId != null && t.actorId == app.me?.id;
    final total = t.reactions.values.fold<int>(0, (a, b) => a + b);
    final top3 = (t.reactions.entries.toList()..sort((a, b) => b.value.compareTo(a.value))).take(3).map((e) => e.key).join();
    Widget footBtn(String label, VoidCallback? onTap, {bool on = false, VoidCallback? onLong}) => InkWell(
          borderRadius: BorderRadius.circular(999),
          onTap: onTap,
          onLongPress: onLong,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            child: Text(label, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5, color: on ? const Color(0xFFEF4444) : (onTap == null ? pal.muted.withValues(alpha: 0.5) : pal.muted))),
          ),
        );
    // Icon-only footer action; the label stays for screen readers and long-press tooltips.
    Widget footIcon(IconData icon, String label, VoidCallback? onTap, {Color? color, int count = 0}) => Tooltip(
          message: label,
          child: InkWell(
            borderRadius: BorderRadius.circular(999),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 20, color: color ?? (onTap == null ? pal.muted.withValues(alpha: 0.4) : pal.muted)),
                if (count > 0) Text(' $count', style: TextStyle(color: pal.muted, fontSize: 12.5, fontWeight: FontWeight.w600)),
              ]),
            ),
          ),
        );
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
          if (_it.pinned) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('📌 Pinned post', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800, fontSize: 12))),
          if (_it.isRepost) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('🔁 @${_it.actorName} reposted', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800, fontSize: 12))),
          Row(
            children: [
              if ((widget.showAuthor && !widget.detail) || _it.isRepost) ...[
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
                    if ((widget.showAuthor && !widget.detail) || _it.isRepost)
                      Row(
                        children: [
                          RoleBadgeWidget(userId: _it.actorId, role: _it.actorRole),
                          const SizedBox(width: 4),
                          Flexible(
                            child: GestureDetector(
                              onTap: _it.actorId != null ? () => showUserProfileSheet(context, app, _it.actorId!) : null,
                              child: Text('@${_it.actorName}',
                                  maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: MigColors.usernameColor(role: _it.actorRole, username: _it.actorName))),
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
                    Text('${buzzAgo(_it.createdAt)} · ${audienceLabel(_it.audience)}${_it.editedAt.isNotEmpty ? ' · edited' : ''}', style: TextStyle(fontSize: 11.5, color: pal.muted)),
                  ],
                ),
              ),
              if (mine)
                InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: _more,
                  child: Padding(padding: const EdgeInsets.all(6), child: Icon(Icons.more_horiz_rounded, size: 22, color: pal.muted)),
                ),
            ],
          ),
          if (!_it.isRepost && _it.title.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_it.title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900, color: pal.ink, height: 1.3))),
          if (text.isNotEmpty && !_it.isRepost && _it.cardStyle.isNotEmpty && _it.allImages.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 320), child: QuoteCard(text: text, style: _it.cardStyle))),
            )
          else if (text.isNotEmpty) ...[
            const SizedBox(height: 10),
            GestureDetector(
              onTap: long ? () => setState(() => _expanded = !_expanded) : null,
              child: LinkedText(
                app: app,
                text: text,
                onTag: (tag) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TagScreen(app: app, tag: tag))),
                maxLines: long && !_expanded ? 4 : null,
                style: TextStyle(fontSize: 15.5, height: 1.45, color: pal.ink),
              ),
            ),
            if (long)
              GestureDetector(
                onTap: () => setState(() => _expanded = !_expanded),
                child: Padding(
                  padding: const EdgeInsets.only(top: 4, bottom: 2),
                  child: Text(_expanded ? 'See less' : 'See more', style: const TextStyle(color: Color(0xFFF26A2E), fontWeight: FontWeight.w800, fontSize: 13.5)),
                ),
              ),
          ],
          if (!_it.isRepost && _it.videoUrl.isNotEmpty) ...[
            const SizedBox(height: 10),
            InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () => launchUrl(Uri.parse('${ApiService.defaultBaseUrl}${_it.videoUrl}'), mode: LaunchMode.externalApplication),
              child: Container(
                height: 150,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: Colors.black, borderRadius: BorderRadius.circular(14)),
                child: const Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.play_circle_fill_rounded, color: Colors.white, size: 52),
                  SizedBox(height: 4),
                  Text('Tap to watch video', style: TextStyle(color: Colors.white70, fontSize: 12)),
                ]),
              ),
            ),
          ],
          if (!_it.isRepost && _it.place.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: GestureDetector(onTap: _it.placeId == null ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PlaceScreen(app: app, placeId: _it.placeId!))), child: Text('📍 ${_it.placeIcon.isNotEmpty ? '${_it.placeIcon} ' : ''}${_it.place}', style: TextStyle(fontSize: 12.5, color: _it.placeId != null ? const Color(0xFF0EA5E9) : pal.muted, fontWeight: FontWeight.w700)))),
          if (!_it.isRepost && _it.event != null) EventChip(app: app, event: _it.event!),
          if (!_it.isRepost && _it.gift != null) GiftChip(app: app, gift: _it.gift!),
          if (_it.isRepost && _it.original?.gift != null) GiftChip(app: app, gift: _it.original!.gift!),
          if (_it.isRepost && _it.original?.event != null) EventChip(app: app, event: _it.original!.event!),
          if (_it.isRepost)
            _embedded(_it.original, pal)
          else if (_it.allImages.isNotEmpty) ...[
            const SizedBox(height: 10),
            _photos(_it),
          ],
          if (total > 0 || t.comments > 0 || t.reposts > 0 || t.tips > 0)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Row(children: [
                if (total > 0)
                  InkWell(
                    onTap: () => showReactorsSheet(context, app, t.id),
                    child: Text('$top3 $total', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13)),
                  ),
                if (t.comments > 0) Padding(padding: const EdgeInsets.only(left: 12), child: Text('${t.comments} comment${t.comments == 1 ? '' : 's'}', style: TextStyle(color: pal.muted, fontSize: 12.5))),
                if (t.reposts > 0) Padding(padding: const EdgeInsets.only(left: 12), child: Text('${t.reposts} repost${t.reposts == 1 ? '' : 's'}', style: TextStyle(color: pal.muted, fontSize: 12.5))),
                if (t.tips > 0) InkWell(onTap: () => showTippersSheet(context, app, t.id), child: Padding(padding: const EdgeInsets.fromLTRB(12, 4, 0, 4), child: Text('🎁 ${t.tips} · see who', style: const TextStyle(color: MigColors.brand, fontSize: 12.5, fontWeight: FontWeight.w800)))),
              ]),
            ),
          const SizedBox(height: 8),
          Divider(height: 1, color: pal.border),
          const SizedBox(height: 4),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (!widget.detail) footBtn('${t.myReaction.isEmpty ? '🤍' : t.myReaction} ${t.likes}', () => _react(t.myReaction.isEmpty ? '❤️' : t.myReaction), on: t.myReaction.isNotEmpty, onLong: _picker),
              if (!widget.detail && app.isOn('comments')) BuzzCommentButton(app: app, item: t),
              if (app.isOn('reposts') && !mineTarget && !(_it.isRepost && _it.original == null))
                footIcon(Icons.repeat, t.repostedByMe ? 'Reposted' : 'Repost', t.audience == 'public' ? _repost : null, color: t.repostedByMe ? const Color(0xFF22C55E) : null),
              if (!widget.detail && t.audience == 'public' && !(_it.isRepost && _it.original == null))
                footIcon(t.savedByMe ? Icons.bookmark : Icons.bookmark_border, t.savedByMe ? 'Saved' : 'Save', _save, color: t.savedByMe ? const Color(0xFFF59E0B) : null, count: t.saves),
              if (app.isOn('reposts') && t.audience == 'public' && !(_it.isRepost && _it.original == null))
                footIcon(Icons.ios_share, 'Share to a chat', () => showSharePostSheet(context, app, t.id)),
              if (app.isOn('post_tips') && !mineTarget && !t.official && !(_it.isRepost && _it.original == null))
                footBtn('🎁', () => showTipSheet(context, app, t, (n) => _setTarget((x) => x.copyWith(tips: n)))),
              if (!mineTarget && !t.official && !_it.isRepost) footIcon(Icons.visibility_off_outlined, 'Not interested', _notInterested),
              if (!mineTarget && !(_it.isRepost && _it.original == null)) footIcon(Icons.outlined_flag, 'Report this post', () => showReportSheet(context, app, 'post', t.id)),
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
  List<GridNote>? _items;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/buzz/user/${widget.userId}?limit=60&layout=grid');
      if (!mounted) return;
      setState(() => _items = ((res['items'] as List?) ?? const []).whereType<Map>().map((m) => GridNote.fromJson(Map<String, dynamic>.from(m))).toList());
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
          SocialStrip(app: widget.app, userId: widget.userId, own: widget.own),
          const SizedBox(height: 10),
          if (_error != null)
            Text(_error!, style: TextStyle(color: pal.muted))
          else if (items == null)
            const Center(child: Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))))
          else if (items.isEmpty)
            Text(widget.own ? 'You haven’t posted yet. Share something from Home!' : 'No posts to show yet.', style: TextStyle(color: pal.muted))
          else
            NotesGrid(app: widget.app, notes: items),
        ],
      ),
    );
  }
}

/// A blurred, dimmed copy of the photo that fills the space the photo itself does not.
Widget _blurredBackdrop(String url) => ClipRect(
      child: ImageFiltered(
        imageFilter: ImageFilter.blur(sigmaX: 22, sigmaY: 22, tileMode: TileMode.clamp),
        child: Image.network(url, fit: BoxFit.cover, color: Colors.black38, colorBlendMode: BlendMode.darken, errorBuilder: (_, _, _) => const SizedBox.shrink()),
      ),
    );

/// One photo, shown whole (never cropped); tap to open it full screen.
class _SinglePhoto extends StatelessWidget {
  final AppState app;
  final String url;
  final double maxHeight;
  const _SinglePhoto({required this.app, required this.url, required this.maxHeight});

  @override
  Widget build(BuildContext context) {
    final full = photoUrl(app, url);
    return GestureDetector(
      onTap: () => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white),
          body: InteractiveViewer(maxScale: 5, child: Center(child: Image.network(full))),
        ),
      )),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: Stack(children: [
          Positioned.fill(child: _blurredBackdrop(full)),
          ConstrainedBox(
            constraints: BoxConstraints(minHeight: 160, maxHeight: maxHeight < 160 ? 160 : maxHeight),
            child: SizedBox(
              width: double.infinity,
              child: Image.network(full, fit: BoxFit.contain, errorBuilder: (_, _, _) => const Center(child: Text('Photo unavailable'))),
            ),
          ),
        ]),
      ),
    );
  }
}

/// Swipeable photo carousel with a 1/N counter and page dots; tap a photo to open it full screen.
class _PhotoCarousel extends StatefulWidget {
  final AppState app;
  final List<String> urls;
  const _PhotoCarousel({required this.app, required this.urls});

  @override
  State<_PhotoCarousel> createState() => _PhotoCarouselState();
}

class _PhotoCarouselState extends State<_PhotoCarousel> {
  int _i = 0;

  void _open(int start) {
    Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(
      fullscreenDialog: true,
      builder: (_) => Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white),
        body: PageView(
          controller: PageController(initialPage: start),
          children: [
            for (final u in widget.urls) Center(child: InteractiveViewer(maxScale: 5, child: Image.network(photoUrl(widget.app, u)))),
          ],
        ),
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final n = widget.urls.length;
    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: AspectRatio(
        aspectRatio: 1,
        child: Stack(
          children: [
            Positioned.fill(
              child: ColoredBox(
                color: const Color(0xFF0B0F17),
                child: PageView.builder(
                  itemCount: n,
                  onPageChanged: (v) => setState(() => _i = v),
                  itemBuilder: (_, k) => GestureDetector(
                    onTap: () => _open(k),
                    child: Stack(fit: StackFit.expand, children: [
                      _blurredBackdrop(photoUrl(widget.app, widget.urls[k])),
                      Image.network(
                        photoUrl(widget.app, widget.urls[k]),
                        fit: BoxFit.contain,
                        errorBuilder: (_, _, _) => const Center(child: Text('Photo unavailable', style: TextStyle(color: Colors.white54))),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 10,
              right: 10,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(99)),
                child: Text('${_i + 1}/$n', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
              ),
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 8,
              child: IgnorePointer(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    for (var k = 0; k < n; k++)
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 200),
                        margin: const EdgeInsets.symmetric(horizontal: 2.5),
                        width: k == _i ? 16 : 6,
                        height: 6,
                        decoration: BoxDecoration(color: k == _i ? Colors.white : Colors.white54, borderRadius: BorderRadius.circular(99)),
                      ),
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
