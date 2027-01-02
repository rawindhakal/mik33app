import '../widgets/leave_room_dialog.dart';
import '../widgets/how_to.dart';
import '../widgets/room_game_launcher.dart';
import '../widgets/buzz_social.dart';
import '../widgets/stickers.dart';
import '../widgets/shared_post.dart';
import '../widgets/photo_tools.dart';
import '../widgets/emote_sheet.dart';
import '../widgets/emojis.dart';
import '../widgets/room_fx.dart';
import '../widgets/chat_extras.dart';
import '../widgets/room_menu.dart';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/room_game_panel.dart';
import '../widgets/user_profile_sheet.dart';
import '../widgets/mig_icons.dart';

/// Exact MigX-themed Dark Obsidian Chatroom & Private DM screen.
/// Games can ONLY be started by typing commands (/royalebattle, /lowcard, /dice, /teenpatti);
/// once started, the non-scrollable responsive MigX game GUI opens at the top automatically.
class ChatScreen extends StatefulWidget {
  final AppState app;
  final OpenChatSession session;

  const ChatScreen({
    super.key,
    required this.app,
    required this.session,
  });

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> with WidgetsBindingObserver {
  static const _mxCoral = Color(0xFFFF2E63);
  static const _mxBotGreen = Color(0xFF22C55E);
  static const _mxBotBlue = Color(0xFF60A5FA);
  static const _mxSysOrange = Color(0xFFF97316);

  final _inputCtrl = TextEditingController();
  final _inputFocus = FocusNode();
  bool _focusHooked = false;
  final _scrollCtrl = ScrollController();
  Timer? _typingTimer;
  int _lastMsgId = 0;
  double _listHeight = 0;
  int _unreadBelow = 0;
  bool _gameCollapsed = false;
  bool _pinnedToBottom = true;
  bool _showScrollDown = false;
  bool _lastHasGame = false;
  MigMessage? _replyingTo;
  String? _mentionQuery;
  int _mentionStart = -1;

  static const _quickEmotes = [
    '😀', '😂', '😍', '😎', '🥳', '😜', '😭', '😡', '👍', '🔥',
    '❤️', '🌹', '🎉', '👑', '💎', '🃏', '🎲', '⚔️', '🙏', '✨',
    ':)', ':D', ';)', ':P', '<3', '(y)', '(h)', '(rose)', '(star)', '(hug)',
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scrollCtrl.addListener(_onScroll);
    _lastMsgId = widget.session.messages.isNotEmpty ? widget.session.messages.last.id : 0;
    _scrollToBottom(jump: true, force: true);
    widget.app.loadChatTheme();
  }

  void _onScroll() {
    if (!_scrollCtrl.hasClients) return;
    final pos = _scrollCtrl.position;
    final below = pos.maxScrollExtent - pos.pixels;
    final atBottom = below < 40;
    _pinnedToBottom = atBottom;
    widget.session.holdHistory = !atBottom;
    if (below > 150 && !_showScrollDown && mounted) setState(() => _showScrollDown = true);
    if (atBottom && (_showScrollDown || _unreadBelow > 0) && mounted) {
      setState(() {
        _showScrollDown = false;
        _unreadBelow = 0;
      });
    }
  }

  @override
  void didUpdateWidget(covariant ChatScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.session.room.id != widget.session.room.id) {
      _pinnedToBottom = true;
      _showScrollDown = false;
      _unreadBelow = 0;
      _replyingTo = null;
      _mentionQuery = null;
      _mentionStart = -1;
      _lastMsgId = widget.session.messages.isNotEmpty ? widget.session.messages.last.id : 0;
      _scrollToBottom(jump: true, force: true);
    }
  }

  // The keyboard opening or closing changes what has to be shown.
  @override
  void didChangeMetrics() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _typingTimer?.cancel();
    _scrollCtrl.removeListener(_onScroll);
    _inputCtrl.dispose();
    _inputFocus.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  void _scrollToBottom({bool jump = false, bool force = false}) {
    if (!force && !_pinnedToBottom) {
      if (!_showScrollDown && mounted) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && !_pinnedToBottom && !_showScrollDown) {
            setState(() => _showScrollDown = true);
          }
        });
      }
      return;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scrollCtrl.hasClients) return;
      final target = _scrollCtrl.position.maxScrollExtent;
      if (jump) {
        _scrollCtrl.jumpTo(target);
      } else {
        _scrollCtrl.animateTo(
          target,
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOut,
        );
      }
      _pinnedToBottom = true;
      widget.session.holdHistory = false;
      _unreadBelow = 0;
      if (_showScrollDown && mounted) setState(() => _showScrollDown = false);
    });
  }

  void _updateMentionQuery() {
    if (widget.session.room.isDm) {
      if (_mentionQuery != null) setState(() { _mentionQuery = null; _mentionStart = -1; });
      return;
    }
    final text = _inputCtrl.text;
    final sel = _inputCtrl.selection.baseOffset;
    final pos = (sel < 0 || sel > text.length) ? text.length : sel;
    final before = text.substring(0, pos);
    final match = RegExp(r'(?:^|\s)@([a-zA-Z0-9_]{0,20})$').firstMatch(before);
    if (match == null) {
      if (_mentionQuery != null) setState(() { _mentionQuery = null; _mentionStart = -1; });
      return;
    }
    final q = (match.group(1) ?? '').toLowerCase();
    final start = pos - q.length - 1;
    if (_mentionQuery != q || _mentionStart != start) {
      setState(() {
        _mentionQuery = q;
        _mentionStart = start;
      });
    }
  }

  List<MigUser> _filteredMentions() {
    final q = _mentionQuery;
    if (q == null) return const [];
    final myId = widget.app.me?.id;
    final list = widget.session.participants
        .where((p) => p.id != myId && p.username.isNotEmpty)
        .where((p) => q.isEmpty || p.username.toLowerCase().contains(q))
        .toList();
    list.sort((a, b) {
      final aReal = a.id > 0 ? 0 : 1;
      final bReal = b.id > 0 ? 0 : 1;
      if (aReal != bReal) return aReal.compareTo(bReal);
      final aPre = a.username.toLowerCase().startsWith(q) ? 0 : 1;
      final bPre = b.username.toLowerCase().startsWith(q) ? 0 : 1;
      if (aPre != bPre) return aPre.compareTo(bPre);
      return a.username.toLowerCase().compareTo(b.username.toLowerCase());
    });
    return list.take(8).toList();
  }

  void _insertMention(String username) {
    final clean = username.toLowerCase();
    final text = _inputCtrl.text;
    final sel = _inputCtrl.selection.baseOffset;
    final pos = (sel < 0 || sel > text.length) ? text.length : sel;
    final start = (_mentionStart >= 0 && _mentionStart <= pos) ? _mentionStart : pos;
    final inserted = '@$clean ';
    final nextText = text.replaceRange(start, pos, inserted);
    final nextPos = start + inserted.length;
    _inputCtrl.value = TextEditingValue(
      text: nextText,
      selection: TextSelection.collapsed(offset: nextPos),
    );
    setState(() {
      _mentionQuery = null;
      _mentionStart = -1;
    });
    _inputFocus.requestFocus();
  }

  void _send([String? overrideText]) {
    final txt = (overrideText ?? _inputCtrl.text).trim();
    if (txt.isEmpty) return;
    Map<String, dynamic>? replyPayload;
    if (overrideText == null && _replyingTo != null) {
      final r = _replyingTo!;
      final rUser = (r.author?.isBot ?? false)
          ? (r.botDisplayName.isNotEmpty ? r.botDisplayName : 'BOT')
          : (r.author?.username ?? 'user');
      replyPayload = {
        'id': r.id,
        'username': rUser,
        'text': stickerText(r.content.length > 140 ? r.content.substring(0, 140) : r.content),
      };
    }
    if (overrideText == null) {
      _inputCtrl.clear();
      if (_replyingTo != null || _mentionQuery != null) {
        setState(() {
          _replyingTo = null;
          _mentionQuery = null;
          _mentionStart = -1;
        });
      }
    }
    _pinnedToBottom = true;
    if (widget.session.room.isDm) {
      _typingTimer?.cancel();
      widget.app.sendTyping(widget.session.room.id, false);
    }
    widget.app.sendMessage(widget.session.room.id, txt, replyTo: replyPayload);
    _scrollToBottom(force: true);
  }

  // The picker sits where the keyboard was, at the same height, and stays open so several can be picked.
  static double _kbHeight = 0;
  bool _emoteOpen = false;
  Offset? _tapStart;
  Future<dynamic>? _emoteCatalog;

  void _showEmotePicker() {
    if (_emoteOpen) {
      setState(() => _emoteOpen = false);
      _inputFocus.requestFocus();
      return;
    }
    _emoteCatalog ??= widget.app.api.get('/store/catalog');
    _inputFocus.unfocus();
    setState(() => _emoteOpen = true);
  }

  // Backspace for the panel: takes off a whole emoji token, or one character.
  void _backspace() {
    final text = _inputCtrl.text;
    var sel = _inputCtrl.selection;
    if (!sel.isValid) sel = TextSelection.collapsed(offset: text.length);
    if (!sel.isCollapsed) {
      _inputCtrl.value = TextEditingValue(
        text: text.replaceRange(sel.start, sel.end, ''),
        selection: TextSelection.collapsed(offset: sel.start),
      );
      return;
    }
    final pos = sel.start;
    if (pos == 0) return;
    final before = text.substring(0, pos);
    final tok = RegExp(r':[a-z]{2}_[a-z]+: ?$').firstMatch(before);
    final cut = tok?.start ?? before.characters.skipLast(1).string.length;
    _inputCtrl.value = TextEditingValue(
      text: text.substring(0, cut) + text.substring(pos),
      selection: TextSelection.collapsed(offset: cut),
    );
  }

  Widget _emotePanel(MigPalette pal) {
    final h = _kbHeight > 150 ? _kbHeight : MediaQuery.of(context).size.height * 0.38;
    return Container(
      height: h,
      decoration: BoxDecoration(color: pal.card, border: Border(top: BorderSide(color: pal.border))),
      child: EmoteSheet(
        api: widget.app.api,
        emotes: _quickEmotes,
        catalog: _emoteCatalog!,
        onClose: () {
          setState(() => _emoteOpen = false);
          _inputFocus.requestFocus();
        },
        onSticker: (token) => _send(token),
        onBackspace: _backspace,
        onPick: (e) {
          // Goes in where the cursor is, so it can sit between words.
          final text = _inputCtrl.text;
          final sel = _inputCtrl.selection;
          final start = sel.isValid ? sel.start : text.length;
          final before = text.substring(0, start);
          final after = text.substring(sel.isValid ? sel.end : start).replaceFirst(RegExp('^ '), '');
          final piece = '${before.isEmpty || before.endsWith(' ') ? '' : ' '}$e ';
          _inputCtrl.value = TextEditingValue(
            text: '$before$piece$after',
            selection: TextSelection.collapsed(offset: before.length + piece.length),
          );
        },
      ),
    );
  }

  Future<void> _showGiftPicker() async {
    try {
      final res = await widget.app.api.get('/store/catalog');
      final gifts = ((res['gifts'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      if (!mounted) return;

      final pal = MigPalette.of(context);
      final participants = widget.session.participants.where((p) => p.id != widget.app.me?.id).toList();
      int? selectedRecipient = participants.isNotEmpty ? participants.first.id : null;
      bool toAll = false;
      // In a country room that country's gifts open first; elsewhere they live under Countries.
      final cc = RegExp(r'^country-([a-z]{2})$').firstMatch(widget.session.room.slug)?.group(1)?.toUpperCase() ?? '';
      String giftTab = cc.isNotEmpty ? 'local' : 'all';
      bool inTab(Map<String, dynamic> g) {
        final gc = (g['country'] ?? '').toString();
        if (giftTab == 'local') return gc == cc;
        return giftTab == 'countries' ? gc.isNotEmpty : gc.isEmpty;
      }

      showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        backgroundColor: pal.card,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setS) => SizedBox(
            height: MediaQuery.of(ctx).size.height * 0.65,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('Send Virtual Gift', style: TextStyle(color: pal.ink, fontSize: 16, fontWeight: FontWeight.w900)),
                      const Spacer(),
                      Text('${widget.app.me?.mikCredit ?? 0} mivooCredit', style: TextStyle(fontWeight: FontWeight.w800, color: pal.isDark ? const Color(0xFFFCD34D) : MigColors.orangeBottom)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (!widget.session.room.isDm)
                    Row(
                      children: [
                        FilterChip(
                          selected: toAll,
                          label: const Text('Send to ALL'),
                          onSelected: (v) => setS(() => toAll = v),
                        ),
                        const SizedBox(width: 8),
                        if (!toAll && participants.isNotEmpty)
                          Expanded(
                            child: DropdownButton<int>(
                              dropdownColor: pal.card,
                              style: TextStyle(color: pal.ink),
                              isExpanded: true,
                              value: selectedRecipient,
                              items: participants
                                  .map((p) => DropdownMenuItem(value: p.id, child: Text('@${p.username}')))
                                  .toList(),
                              onChanged: (v) => setS(() => selectedRecipient = v),
                            ),
                          ),
                      ],
                    ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    children: [
                      for (final t in [if (cc.isNotEmpty) ('local', widget.session.room.name.replaceAll(' Official', '')), ('all', 'Gifts'), ('countries', '🌏 Countries')])
                        ChoiceChip(label: Text(t.$2), selected: giftTab == t.$1, onSelected: (_) => setS(() => giftTab = t.$1)),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Expanded(
                    child: GridView.builder(
                      itemCount: gifts.where(inTab).length,
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 3,
                        childAspectRatio: 0.92,
                        crossAxisSpacing: 8,
                        mainAxisSpacing: 8,
                      ),
                      itemBuilder: (_, i) {
                        final g = gifts.where(inTab).elementAt(i);
                        return GiftTile(
                          name: (g['name'] ?? '').toString(),
                          icon: (g['icon'] ?? '🎁').toString(),
                          price: (g['price'] is num) ? (g['price'] as num).toInt() : 0,
                          color: giftColorFromHex(g['color']?.toString()),
                          baseUrl: widget.app.api.baseUrl,
                          onTap: () async {
                            try {
                              await widget.app.api.post('/store/gift', {
                                'roomId': widget.session.room.id,
                                'recipientId': toAll ? null : selectedRecipient,
                                'toAll': toAll,
                                'code': g['code'],
                              });
                              await widget.app.refreshMe();
                              if (ctx.mounted) Navigator.pop(ctx);
                            } catch (e) {
                              widget.app.showToast(e.toString(), isError: true);
                            }
                          },
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  void _showParticipantsSheet() {
    final pal = MigPalette.of(context);
    final parts = widget.session.participants;
    showModalBottomSheet(
      context: context,
      backgroundColor: pal.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('In Room (${parts.length})', style: TextStyle(color: pal.ink, fontSize: 16, fontWeight: FontWeight.w900)),
            const SizedBox(height: 10),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 360),
              child: ListView.separated(
                shrinkWrap: true,
                itemCount: parts.length,
                separatorBuilder: (_, _) => Divider(height: 1, color: pal.divider),
                itemBuilder: (_, i) {
                  final p = parts[i];
                  return ListTile(
                    dense: true,
                    leading: widget.session.room.isDm
                        ? MigAvatar(avatar: p.avatar, name: p.username, size: 34, activeFrame: p.activeFrame)
                        : null,
                    title: Row(
                      children: [
                        RoleBadgeWidget(userId: p.id, role: p.role, roomRole: p.roomRole, isBot: p.isBot),
                        const SizedBox(width: 6),
                        Text(
                          p.username,
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: pal.isDark
                                ? _darkRoleColor(p.role, p.roomRole, p.isBot, p.id == widget.app.me?.id, p.id)
                                : MigColors.usernameColor(role: p.role, roomRole: p.roomRole, isBot: p.isBot, isSelf: p.id == widget.app.me?.id, userId: p.id),
                          ),
                        ),
                      ],
                    ),
                    subtitle: Text('Level ${p.level}', style: TextStyle(color: pal.muted, fontSize: 11.5)),
                    trailing: p.id != widget.app.me?.id
                        ? IconButton(
                            icon: Icon(Icons.chat_bubble_outline_rounded, color: pal.brandText),
                            onPressed: () {
                              Navigator.pop(ctx);
                              widget.app.openDmWith(p.id);
                            },
                          )
                        : null,
                    onTap: () {
                      Navigator.pop(ctx);
                      showUserProfileSheet(context, widget.app, p.id);
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  bool _canModerateRoom() {
    final me = widget.app.me;
    if (me == null) return false;
    if (me.isStaff || widget.session.room.ownerId == me.id) return true;
    for (final p in widget.session.participants) {
      if (p.id == me.id && (p.roomRole == 'admin' || p.roomRole == 'mod')) return true;
    }
    return false;
  }

  void _showMessageActions(MigMessage m) {
    if (m.isSystem || m.isAction || m.isDeleted || (m.author?.isBot ?? false)) return;
    final pal = MigPalette.of(context);
    final authorName = (m.author?.isBot ?? false)
        ? (m.botDisplayName.isNotEmpty ? m.botDisplayName : 'BOT')
        : (m.author?.username ?? 'user');
    final canDelete = !m.isDeleted && (m.userId == widget.app.me?.id || _canModerateRoom());
    HapticFeedback.lightImpact();
    showModalBottomSheet(
      context: context,
      backgroundColor: pal.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '@$authorName',
                style: const TextStyle(color: MigColors.brand, fontWeight: FontWeight.w800, fontSize: 13),
              ),
              if (m.content.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 2, bottom: 8),
                  child: Text(
                    stickerText(m.content),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: pal.muted, fontSize: 12),
                  ),
                ),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: ['👍', '❤️', '😂', '🔥', '🎉', '😮'].map((emoji) {
                  return InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () {
                      Navigator.pop(ctx);
                      widget.app.reactMessage(m.id, emoji, roomId: widget.session.room.id);
                    },
                    child: Padding(padding: const EdgeInsets.all(8), child: Text(emoji, style: const TextStyle(fontSize: 25))),
                  );
                }).toList(),
              ),
              Divider(color: pal.divider),
              if (!m.isDeleted)
                ListTile(
                  dense: true,
                  leading: const Icon(Icons.reply_rounded, color: MigColors.brand),
                  title: Text('Reply to this text', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                  onTap: () {
                    Navigator.pop(ctx);
                    setState(() => _replyingTo = m);
                    _inputFocus.requestFocus();
                  },
                ),
              if (!m.isDeleted && m.content.isNotEmpty)
                ListTile(
                  dense: true,
                  leading: Icon(Icons.copy_rounded, color: pal.muted),
                  title: Text('Copy text', style: TextStyle(color: pal.ink)),
                  onTap: () {
                    Navigator.pop(ctx);
                    Clipboard.setData(ClipboardData(text: m.content));
                    widget.app.showToast('Copied text');
                  },
                ),
              if (m.author != null && !(m.author!.isBot) && !widget.session.room.isDm)
                ListTile(
                  dense: true,
                  leading: Icon(Icons.alternate_email_rounded, color: pal.muted),
                  title: Text('Tag @${m.author!.username}', style: TextStyle(color: pal.ink)),
                  onTap: () {
                    Navigator.pop(ctx);
                    final cur = _inputCtrl.text;
                    final next = '${cur.isEmpty ? '' : '${cur.trimRight()} '}@${m.author!.username.toLowerCase()} ';
                    _inputCtrl.value = TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length));
                    _inputFocus.requestFocus();
                  },
                ),
              if (m.author != null && !(m.author!.isBot))
                ListTile(
                  dense: true,
                  leading: Icon(Icons.person_rounded, color: pal.muted),
                  title: Text('View @${m.author!.username}', style: TextStyle(color: pal.ink)),
                  onTap: () {
                    Navigator.pop(ctx);
                    showUserProfileSheet(context, widget.app, m.author!.id);
                  },
                ),
              if (m.author != null && m.author!.id > 0 && m.author!.id != widget.app.me?.id)
                ListTile(
                  dense: true,
                  leading: Icon(Icons.chat_rounded, color: pal.muted),
                  title: Text('Private Message @${m.author!.username}', style: TextStyle(color: pal.ink)),
                  onTap: () {
                    Navigator.pop(ctx);
                    widget.app.openDmWith(m.author!.id);
                  },
                ),
              if (canDelete)
                ListTile(
                  dense: true,
                  leading: const Icon(Icons.delete_outline_rounded, color: _mxCoral),
                  title: const Text('Delete message', style: TextStyle(color: _mxCoral, fontWeight: FontWeight.w700)),
                  onTap: () async {
                    Navigator.pop(ctx);
                    try {
                      await widget.app.api.delete('/messages/${m.id}?roomId=${widget.session.room.id}');
                    } catch (e) {
                      widget.app.showToast(e.toString(), isError: true);
                    }
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  Color _darkRoleColor(String? role, String? roomRole, bool isBot, bool isSelf, [int? userId]) {
    final tier = MigColors.resolveRoleTier(role: role, roomRole: roomRole, isBot: isBot, userId: userId);
    final custom = MigColors.customColor(tier);
    if (custom != null && !(tier == 'user' && isSelf)) return custom;
    if (tier == 'bot') return _mxBotGreen;
    // The spec colours, lightened so they read on the dark chat background.
    final spec = MigColors.specRoles[tier]?.$1;
    if (spec != null) return Color.lerp(spec, Colors.white, 0.3)!;
    return isSelf ? const Color(0xFF4ADE80) : const Color(0xFF398BD8);
  }

  bool _isGameActivityFlood(MigMessage m) {
    final isBot = m.author?.isBot ?? false;
    if (!isBot) return false;
    if (m.gameTag == 'result') return false;
    if (m.gameTag == 'activity') return true;
    final t = m.content;
    if (RegExp(r'Bets locked|wins with|Hand-category result|WINS|Showdown|won [\d,]+ credits|eliminated|winner', caseSensitive: false).hasMatch(t)) {
      return false;
    }
    if (RegExp(r'bet [\d,]+|Bets are OPEN|Arena is now LIVE|joined|drew ', caseSensitive: false).hasMatch(t)) {
      return true;
    }
    return false;
  }

  static const _emoteMap = {
    ':)': '🙂',
    ':-)': '🙂',
    ':D': '😄',
    ':-D': '😄',
    ';)': '😉',
    ';-)': '😉',
    ':P': '😜',
    ':-P': '😜',
    ':(': '😢',
    ':-(': '😢',
    '<3': '❤️',
    '(y)': '👍',
    '(h)': '❤️',
    '(rose)': '🌹',
    '(star)': '⭐',
    '(hug)': '🤗',
  };

  String _formatEmotes(String text) => text.splitMapJoin(emojiToken, onMatch: (m) => m[0]!, onNonMatch: _formatShortcuts);

  String _formatShortcuts(String text) {
    var out = text;
    _emoteMap.forEach((code, emoji) {
      if (out.contains(code)) out = out.replaceAll(code, emoji);
    });
    return out;
  }

  Widget _circleHeaderBtn({
    required String icon,
    required MigPalette pal,
    required VoidCallback onTap,
    String? tooltip,
  }) {
    final btn = InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        width: 30,
        height: 30,
        decoration: BoxDecoration(
          color: pal.isDark ? Colors.white.withValues(alpha: 0.06) : const Color(0xFFEEF4F9),
          shape: BoxShape.circle,
        ),
        alignment: Alignment.center,
        child: MigIcon(icon, size: 17, color: pal.isDark ? const Color(0xFFCBD5E1) : const Color(0xFF475569)),
      ),
    );
    return tooltip != null ? Tooltip(message: tooltip, child: btn) : btn;
  }

  // Photos going up right now: shown from the device with a round progress ring until they are sent.
  final List<PhotoUpload> _uploads = [];

  Future<void> _sendPhoto() async {
    final roomId = widget.session.room.id;
    final bytes = await pickLocalPhoto(context, widget.app);
    if (bytes == null || !mounted || widget.session.room.id != roomId) return;
    final caption = _inputCtrl.text.trim();
    // The server rejects commands as captions, so leave those in the box.
    final useCaption = !caption.startsWith('/') && !caption.startsWith('!');
    if (useCaption) _inputCtrl.clear();
    final up = PhotoUpload(bytes)..caption = useCaption ? caption : '';
    setState(() => _uploads.add(up));
    _scrollToBottom(force: true);
    _runUpload(up, roomId);
  }

  Future<void> _runUpload(PhotoUpload up, int roomId) async {
    await up.start(widget.app);
    if (!mounted || !_uploads.contains(up)) return;
    final url = up.url;
    if (url == null) return;
    widget.app.sendMessage(roomId, up.caption, imageUrl: url);
    setState(() => _uploads.remove(up));
  }

  Widget _uploadRow(PhotoUpload up, int roomId, MigPalette pal) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Align(
        alignment: Alignment.centerRight,
        child: Stack(
          children: [
            UploadThumb(upload: up, width: 200, onRetry: () => _runUpload(up, roomId)),
            Positioned(
              right: 4,
              top: 4,
              child: InkWell(
                onTap: () => setState(() => _uploads.remove(up)),
                child: const CircleAvatar(radius: 11, backgroundColor: Colors.black54, child: Icon(Icons.close, size: 13, color: Colors.white)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _composerCircleBtn({
    required String icon,
    required MigPalette pal,
    required VoidCallback onTap,
    String? tooltip,
  }) {
    final btn = InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          color: pal.isDark ? Colors.transparent : const Color(0xFFEEF4F9),
          shape: BoxShape.circle,
        ),
        alignment: Alignment.center,
        child: MigIcon(icon, size: 20, color: pal.isDark ? const Color(0xFFCBD5E1) : const Color(0xFF475569)),
      ),
    );
    return tooltip != null ? Tooltip(message: tooltip, child: btn) : btn;
  }

  Widget _buildWelcomeBanner(OpenChatSession s, MigPalette pal) {
    final info = s.roomInfo;
    final rName = (info['name'] ?? s.room.name).toString();
    final rIcon = (info['icon'] ?? s.room.icon).toString();
    final rDesc = (info['description'] ?? s.room.description).toString().trim();
    final rOwner = (info['ownerName'] ?? 'admin').toString();
    final rAnn = (info['announcement'] ?? '').toString().trim();
    const baseStyle = TextStyle(fontFamily: 'PlusJakartaSans', fontSize: 13, height: 1.42, color: _mxSysOrange, fontWeight: FontWeight.w800);
    const boldStyle = TextStyle(fontFamily: 'PlusJakartaSans', fontSize: 13, height: 1.42, color: _mxSysOrange, fontWeight: FontWeight.w900);
    const roomPrefixStyle = TextStyle(fontFamily: 'PlusJakartaSans', fontSize: 13, height: 1.42, color: _mxSysOrange, fontWeight: FontWeight.w800);

    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(
            color: pal.muted.withValues(alpha: 0.25),
            width: 1,
          ),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 1.5, horizontal: 4),
            child: RichText(
              text: TextSpan(
                style: baseStyle,
                children: [
                  TextSpan(text: '$rName: ', style: roomPrefixStyle),
                  TextSpan(text: '$rName ${rIcon.trim()}'.trim(), style: boldStyle),
                  if (rDesc.isNotEmpty) TextSpan(text: '\n$rDesc'),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 1.5, horizontal: 4),
            child: RichText(
              text: TextSpan(
                style: baseStyle,
                children: [
                  TextSpan(text: '$rName: ', style: roomPrefixStyle),
                  const TextSpan(text: 'This chatroom is managed by '),
                  TextSpan(text: rOwner, style: boldStyle),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 1.5, horizontal: 4),
            child: RichText(
              text: TextSpan(
                style: baseStyle,
                children: [
                  TextSpan(text: 'Currently in room (${s.participants.length}): ', style: boldStyle),
                  if (s.participants.isEmpty)
                    const TextSpan(text: 'loading…')
                  else
                    for (int i = 0; i < s.participants.length; i++) ...[
                      if (i > 0) const TextSpan(text: ', '),
                      TextSpan(
                        text: s.participants[i].username,
                        style: TextStyle(
                          color: pal.isDark
                              ? _darkRoleColor(s.participants[i].role, s.participants[i].roomRole, false, s.participants[i].id == widget.app.me?.id, s.participants[i].id)
                              : MigColors.usernameColor(role: s.participants[i].role, roomRole: s.participants[i].roomRole, isBot: false, userId: s.participants[i].id, isSelf: s.participants[i].id == widget.app.me?.id),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                ],
              ),
            ),
          ),
          if (rAnn.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 1.5, horizontal: 4),
              child: RichText(
                text: TextSpan(
                  style: baseStyle,
                  children: [
                    TextSpan(text: '$rName: ', style: roomPrefixStyle),
                    TextSpan(text: '📢  (Announcement): $rAnn'),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _filterToggle(MigPalette pal) {
    final cur = widget.app.gameChatFilter;
    Widget pill(String key, String label) {
      final active = cur == key;
      return GestureDetector(
        onTap: () => widget.app.setGameChatFilter(key),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
          decoration: BoxDecoration(
            color: active ? MigColors.brand : Colors.transparent,
            borderRadius: BorderRadius.circular(999),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w800,
              color: active ? Colors.white : (pal.isDark ? const Color(0xFF94A3B8) : const Color(0xFF475569)),
            ),
          ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: const Color(0x2494A3B8),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: const Color(0x3D94A3B8)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          pill('all', 'All'),
          pill('results', 'Results'),
        ],
      ),
    );
  }

  Future<void> _confirmDeleteRoom(MigRoom room) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete "${room.name}"?'),
        content: const Text('This chatroom will be permanently removed.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: _mxCoral, foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await widget.app.api.delete('/rooms/${room.id}');
      widget.app.closeRoom(room.id);
      widget.app.refreshRooms();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bg = chatBackgrounds[widget.app.chatBg];
    if (bg == null || widget.app.chatBg == 'classic') return _buildChat(context);
    final base = Theme.of(context);
    final want = bg.$3 ? Brightness.dark : Brightness.light;
    if (base.brightness == want) return _buildChat(context);
    return Theme(
      data: base.copyWith(
        brightness: want,
        colorScheme: ColorScheme.fromSeed(seedColor: base.colorScheme.primary, brightness: want),
      ),
      child: Builder(builder: _buildChat),
    );
  }

  Widget _buildChat(BuildContext context) {
    final pal = MigPalette.of(context);
    if (!_focusHooked) {
      _focusHooked = true;
      _inputFocus.addListener(() {
        if (_inputFocus.hasFocus && _emoteOpen && mounted) setState(() => _emoteOpen = false);
      });
    }
    final s = widget.session;
    final room = s.room;
    // With the keyboard up there is no room for the game table, so it folds into its bar.
    final keyboardOpen = View.of(context).viewInsets.bottom > 0;
    final kbNow = View.of(context).viewInsets.bottom / View.of(context).devicePixelRatio;
    if (kbNow > 150 && kbNow > _kbHeight) _kbHeight = kbNow;
    // The game folds away while the keyboard or the emoji panel is up, and comes back after.
    final gameCollapsed = _gameCollapsed || keyboardOpen || _emoteOpen;
    final hasOpenGame = s.gameState != null && !gameCollapsed && widget.app.gameDisplay != 'text';
    final filterResultsOnly = !room.isDm && widget.app.gameChatFilter == 'results';
    final hideGaBot = !room.isDm && !widget.app.gaChatMsgs;
    final visibleMessages = s.messages.where((m) {
      if (filterResultsOnly && _isGameActivityFlood(m)) return false;
      if (hideGaBot && (m.author?.isBot ?? false) && m.gameTag.isNotEmpty) return false;
      return true;
    }).toList();
    final showWelcome = !room.isDm;
    // Game Arena card reveal takes over most of the screen.
    final revealing = widget.session.gameState?['type'] == 'royalebattle' && widget.session.gameState?['state'] == 'reveal';
    final flappyRun = widget.session.gameState?['type'] == 'flappyrun' && widget.session.gameState?['state'] == 'playing';
    final maxGameH = MediaQuery.sizeOf(context).height * (flappyRun ? 0.75 : revealing ? 0.43 : 0.48);
    final canDeleteRoom = !room.isSystem &&
        !room.isDm &&
        (room.ownerId == widget.app.me?.id || (widget.app.me?.unlocks['isAdmin'] == true));
    final capsuleShadow = pal.isDark
        ? const <BoxShadow>[]
        : const [BoxShadow(color: Color(0x0F0F172A), blurRadius: 8, offset: Offset(0, 2))];

    final lastId = s.messages.isNotEmpty ? s.messages.last.id : 0;
    if (lastId != _lastMsgId) {
      final fresh = s.messages.reversed.takeWhile((m) => m.id != _lastMsgId).length.clamp(1, 99);
      final isMine = s.messages.isNotEmpty && s.messages.last.userId == widget.app.me?.id;
      _lastMsgId = lastId;
      if (!isMine && !_pinnedToBottom) _unreadBelow += fresh;
      _scrollToBottom(force: isMine);
    } else if (hasOpenGame != _lastHasGame) {
      _lastHasGame = hasOpenGame;
      if (_pinnedToBottom) _scrollToBottom(force: true);
    }

    final screen = Container(
      decoration: chatBackgrounds.containsKey(widget.app.chatBg) && widget.app.chatBg != 'classic'
          ? BoxDecoration(color: chatBackgrounds[widget.app.chatBg]!.$2)
          : chatBackground(widget.app.chatTheme, pal.isDark ? const Color(0xFF131824) : const Color(0xFFF5F8FC), pal.isDark),
      child: Column(
        children: [
          // Top MigX Capsule Header (identical to Web .mx-room-capsule)
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 4),
            child: Container(
              height: 40,
              padding: const EdgeInsets.only(left: 12, right: 6),
              decoration: BoxDecoration(
                color: pal.capsule,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: pal.border),
                boxShadow: capsuleShadow,
              ),
              child: Row(
                children: [
                  Container(
                    width: 9,
                    height: 9,
                    decoration: const BoxDecoration(
                      color: _mxBotGreen,
                      shape: BoxShape.circle,
                      boxShadow: [BoxShadow(color: Color(0x3822C55E), spreadRadius: 2)],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Row(
                      children: [
                        if (room.isDm && room.peerRole != null && room.peerRole!.isNotEmpty) ...[
                          RoleBadgeWidget(userId: room.peerId, role: room.peerRole),
                          const SizedBox(width: 5),
                        ],
                        Flexible(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                          Text(
                            room.isDm ? '@${room.name}' : room.name,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: room.isDm
                                  ? (pal.isDark
                                      ? _darkRoleColor(room.peerRole, null, false, false)
                                      : MigColors.usernameColor(userId: room.peerId, role: room.peerRole, isBot: false, isSelf: false))
                                  : pal.ink,
                              fontWeight: FontWeight.w800,
                              fontSize: 13.5,
                            ),
                          ),
                          Text(
                            room.isDm ? 'Private chat' : '${s.liveCount}/${room.capacity} online',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: pal.muted, fontSize: 10, height: 1.1, fontWeight: FontWeight.w600),
                          ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (!room.isDm) ...[
                    // The All / Results switch only matters while a game is running here.
                    if (s.gameState != null) ...[
                      _filterToggle(pal),
                      const SizedBox(width: 4),
                    ],
                    if (widget.app.isOn('gifts')) _circleHeaderBtn(
                      icon: 'gift',
                      pal: pal,
                      tooltip: 'Send a gift',
                      onTap: _showGiftPicker,
                    ),
                    const SizedBox(width: 3),
                    _circleHeaderBtn(
                      icon: 'friends',
                      pal: pal,
                      tooltip: 'People in room',
                      onTap: _showParticipantsSheet,
                    ),
                  ],
                  if (canDeleteRoom) ...[
                    const SizedBox(width: 3),
                    _circleHeaderBtn(
                      icon: 'trash',
                      pal: pal,
                      tooltip: 'Delete room',
                      onTap: () => _confirmDeleteRoom(room),
                    ),
                  ],
                  const SizedBox(width: 3),
                  Tooltip(
                    message: 'Room menu',
                    child: InkWell(
                      onTap: () => showRoomMenu(
                        context,
                        widget.app,
                        s,
                        send: _send,
                        onParticipants: _showParticipantsSheet,
                        onExit: () => confirmLeaveRoom(context, widget.app, room.id),
                        canModerate: _canModerateRoom(),
                        onGift: _showGiftPicker,
                      ),
                      borderRadius: BorderRadius.circular(999),
                      child: Container(
                        width: 30,
                        height: 30,
                        decoration: BoxDecoration(
                          color: pal.isDark ? Colors.white.withValues(alpha: 0.06) : const Color(0xFFEEF4F9),
                          shape: BoxShape.circle,
                        ),
                        alignment: Alignment.center,
                        child: Icon(Icons.more_vert_rounded, size: 18, color: pal.isDark ? const Color(0xFFCBD5E1) : const Color(0xFF475569)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 3),
                  _circleHeaderBtn(
                    icon: 'close',
                    pal: pal,
                    tooltip: 'Leave room',
                    onTap: () => confirmLeaveRoom(context, widget.app, room.id),
                  ),
                ],
              ),
            ),
          ),

          // High-density Web-matched chat stream on TOP with floating jump-to-latest pill
          Expanded(
            child: Stack(
              children: [
                LayoutBuilder(builder: (_, box) {
                  // The keyboard, game panel or reply bar changed the room for messages: stay at the newest.
                  if (box.maxHeight != _listHeight) {
                    _listHeight = box.maxHeight;
                    if (_pinnedToBottom) _scrollToBottom(jump: true, force: true);
                  }
                  return Listener(
                  // A tap on the message area closes the keyboard and the emoji panel.
                  onPointerDown: (e) => _tapStart = e.position,
                  onPointerUp: (e) {
                    final st = _tapStart;
                    _tapStart = null;
                    if (st != null && (e.position - st).distance < 10 && (_emoteOpen || _inputFocus.hasFocus)) {
                      _inputFocus.unfocus();
                      if (_emoteOpen) setState(() => _emoteOpen = false);
                    }
                  },
                  child: ListView.builder(
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  controller: _scrollCtrl,
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  itemCount: visibleMessages.length + (showWelcome ? 1 : 0) + _uploads.length,
                  itemBuilder: (_, i) {
                    if (showWelcome && i == 0) {
                      return _buildWelcomeBanner(s, pal);
                    }
                    final mi = showWelcome ? i - 1 : i;
                    if (mi >= visibleMessages.length) return _uploadRow(_uploads[mi - visibleMessages.length], room.id, pal);
                    final msg = visibleMessages[mi];
                    return _buildMessageRow(msg, pal);
                  },
                ));
                }),
                if (_showScrollDown)
                  Positioned(
                    right: 14,
                    bottom: 8,
                    child: Material(
                      color: _unreadBelow > 0 ? const Color(0xFFEF4444) : MigColors.brand,
                      elevation: 3,
                      borderRadius: BorderRadius.circular(999),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(999),
                        onTap: () => _scrollToBottom(force: true),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _unreadBelow > 0 ? '↓ $_unreadBelow new' : '↓ Latest',
                                style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),

          if (room.isDm && s.typingUsers.isNotEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(14, 0, 14, 4),
              child: Text(
                '${s.typingUsers.take(3).join(', ')} ${s.typingUsers.length == 1 ? 'is' : 'are'} typing…',
                style: TextStyle(fontSize: 11.5, color: pal.muted, fontStyle: FontStyle.italic),
              ),
            ),

          // Floating Capsule Composer (exact Web .mx-composer-wrap: @mention picker + Reply preview + [😊] [🎁] [Input] [➤])
          Padding(
            padding: EdgeInsets.fromLTRB(8, 4, 8, hasOpenGame ? 5 : 8),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_mentionQuery != null) ...[
                  Builder(builder: (_) {
                    final matches = _filteredMentions();
                    if (matches.isEmpty) return const SizedBox.shrink();
                    return Container(
                      margin: const EdgeInsets.only(bottom: 6),
                      constraints: const BoxConstraints(maxHeight: 210),
                      decoration: BoxDecoration(
                        color: pal.card,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: pal.border),
                        boxShadow: capsuleShadow,
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.fromLTRB(12, 7, 12, 4),
                            child: Text(
                              'TAG PARTICIPANT (NOTIFIES ON MIGALERT)',
                              style: TextStyle(color: pal.muted, fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 0.4),
                            ),
                          ),
                          Flexible(
                            child: ListView.builder(
                              shrinkWrap: true,
                              padding: const EdgeInsets.fromLTRB(6, 0, 6, 6),
                              itemCount: matches.length,
                              itemBuilder: (_, idx) {
                                final p = matches[idx];
                                final col = pal.isDark
                                    ? _darkRoleColor(p.role, p.roomRole, false, false)
                                    : MigColors.usernameColor(role: p.role, roomRole: p.roomRole, isBot: false);
                                return InkWell(
                                  borderRadius: BorderRadius.circular(9),
                                  onTap: () => _insertMention(p.username),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                                    child: Row(
                                      children: [
                                        if (widget.session.room.isDm) ...[
                                          MigAvatar(avatar: p.avatar, name: p.username, size: 26),
                                          const SizedBox(width: 8),
                                        ],
                                        RoleBadgeWidget(userId: p.id, role: p.role, roomRole: p.roomRole, isBot: false),
                                        const SizedBox(width: 4),
                                        Expanded(
                                          child: Text(
                                            '@${p.username}',
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(color: col, fontWeight: FontWeight.w800, fontSize: 13),
                                          ),
                                        ),
                                        Text('Lv.${p.level}', style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w700)),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                          ),
                        ],
                      ),
                    );
                  }),
                ],
                if (_replyingTo != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 5),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: pal.card,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: MigColors.brand.withValues(alpha: 0.45)),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.reply_rounded, size: 16, color: MigColors.brand),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                'Replying to @${(_replyingTo!.author?.isBot ?? false) ? (_replyingTo!.botDisplayName.isNotEmpty ? _replyingTo!.botDisplayName : 'BOT') : (_replyingTo!.author?.username ?? 'user')}',
                                style: const TextStyle(color: MigColors.brand, fontSize: 11.5, fontWeight: FontWeight.w800),
                              ),
                              Text(
                                stickerText(_replyingTo!.content),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(color: pal.muted, fontSize: 12),
                              ),
                            ],
                          ),
                        ),
                        InkWell(
                          onTap: () => setState(() => _replyingTo = null),
                          borderRadius: BorderRadius.circular(99),
                          child: Padding(
                            padding: const EdgeInsets.all(4),
                            child: Icon(Icons.close_rounded, size: 16, color: pal.muted),
                          ),
                        ),
                      ],
                    ),
                  ),
                if (s.gameState != null && gameCollapsed)
                  GestureDetector(
                    onTap: () {
                      _inputFocus.unfocus();
                      setState(() => _gameCollapsed = false);
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: pal.capsule,
                        borderRadius: const BorderRadius.vertical(top: Radius.circular(18)),
                        border: Border(
                          top: BorderSide(color: pal.border),
                          left: BorderSide(color: pal.border),
                          right: BorderSide(color: pal.border),
                        ),
                        boxShadow: capsuleShadow,
                      ),
                      child: Row(
                        children: [
                          Text(
                            '${s.gameState!['label'] ?? 'Game'} · ${s.gameState!['state'] == 'betting' ? 'Bets open' : s.gameState!['state']}',
                            style: TextStyle(color: pal.ink, fontSize: 12.5, fontWeight: FontWeight.w800),
                          ),
                          const Spacer(),
                          if (((s.gameState!['pool'] ?? s.gameState!['pot']) is num) &&
                              ((s.gameState!['pool'] ?? s.gameState!['pot']) as num) > 0)
                            Container(
                              margin: const EdgeInsets.only(right: 6),
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0x24FBBF24),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                'Pool ${s.gameState!['pool'] ?? s.gameState!['pot']}',
                                style: TextStyle(
                                  color: pal.isDark ? const Color(0xFFFCD34D) : const Color(0xFFB45309),
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          Container(
                            width: 26,
                            height: 26,
                            decoration: BoxDecoration(
                              color: pal.isDark ? Colors.white.withValues(alpha: 0.08) : const Color(0xFFEEF4F9),
                              shape: BoxShape.circle,
                            ),
                            alignment: Alignment.center,
                            child: Text('▲', style: TextStyle(color: pal.muted, fontSize: 10)),
                          ),
                        ],
                      ),
                    ),
                  ),
                Container(
                  height: 44,
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                    color: pal.capsule,
                    borderRadius: (s.gameState != null && gameCollapsed)
                        ? const BorderRadius.vertical(bottom: Radius.circular(22))
                        : BorderRadius.circular(999),
                    border: Border.all(color: pal.border),
                    boxShadow: capsuleShadow,
                  ),
                  child: Row(
                    children: [
                      _composerCircleBtn(icon: 'smile', pal: pal, tooltip: 'Emoticons & Emojis', onTap: _showEmotePicker),
                      const SizedBox(width: 4),
                      if (widget.app.isOn('chat_photos')) _composerCircleBtn(icon: 'camera', pal: pal, tooltip: 'Send a photo', onTap: _sendPhoto),
                      const SizedBox(width: 2),
                      Expanded(
                        child: TextField(
                          controller: _inputCtrl,
                          focusNode: _inputFocus,
                          // Line height leaves room for letters that hang below (g, y, j).
                          style: TextStyle(color: pal.ink, fontSize: 14, height: 1.5),
                          strutStyle: StrutStyle.disabled,
                          // One line that follows the cursor, the same as the web.
                          maxLines: 1,
                          textAlignVertical: TextAlignVertical.center,
                          keyboardType: TextInputType.text,
                          textInputAction: TextInputAction.send,
                          onSubmitted: (_) => _send(),
                          onChanged: (v) {
                            _updateMentionQuery();
                            if (room.isDm) {
                              widget.app.sendTyping(room.id, v.isNotEmpty);
                              _typingTimer?.cancel();
                              _typingTimer = Timer(const Duration(seconds: 2), () {
                                widget.app.sendTyping(room.id, false);
                              });
                            }
                          },
                          decoration: InputDecoration(
                            hintText: 'Type a message…',
                            hintStyle: TextStyle(color: pal.isDark ? const Color(0xFF7C8AA3) : pal.muted, fontSize: 14),
                            border: InputBorder.none,
                            enabledBorder: InputBorder.none,
                            focusedBorder: InputBorder.none,
                            filled: false,
                            isDense: true,
                            contentPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                          ),
                        ),
                      ),
                      const SizedBox(width: 4),
                      GestureDetector(
                        onTap: _send,
                        child: Container(
                          width: 36,
                          height: 36,
                          decoration: const BoxDecoration(color: _mxCoral, shape: BoxShape.circle),
                          alignment: Alignment.center,
                          child: const MigIcon('send', color: Colors.white, size: 18),
                        ),
                      ),
                    ],
                  ),
                ),
                if (_emoteOpen) _emotePanel(pal),
              ],
            ),
          ),

          // Idle game room: pick a bid and start from here; the others join with the same bid.
          if (s.gameState == null && !room.isDm && roomLauncherKind(room.slug, room.name) != null)
            Container(
              decoration: BoxDecoration(
                color: pal.card,
                border: Border(top: BorderSide(color: pal.border)),
                borderRadius: const BorderRadius.vertical(top: Radius.circular(18)),
              ),
              child: RoomGameLauncher(
                accent: MigAccent.of(widget.app.accentKey).gradient,
                minBid: roomLauncherKind(room.slug, room.name)!.min,
                bids: roomLauncherKind(room.slug, room.name)!.bids,
                gameName: roomLauncherKind(room.slug, room.name)!.name,
                icon: roomLauncherKind(room.slug, room.name)!.icon,
                onHowTo: () => showHowTo(context, widget.app.api.baseUrl,
                    id: const {'Big Game': 'biggame', 'LowCard': 'lowcard', 'Cricket': 'cricket', 'Teen Patti': 'teenpatti'}[roomLauncherKind(room.slug, room.name)!.name] ?? ''),
                onCommand: (cmd) {
                  widget.app.gameCommandSent(room.id, cmd);
                  _send(cmd);
                },
              ),
            ),

          // Live MigX Bidding / Game Interface on BOTTOM (<= 48% height, matching Web .room-gamepanel)
          if (hasOpenGame)
            // Neon edge around the game table.
            Container(
              padding: const EdgeInsets.fromLTRB(2, 2, 2, 0),
              decoration: const BoxDecoration(
                gradient: LinearGradient(colors: [Color(0xFF8B5CF6), Color(0xFF38BDF8), Color(0xFFF97316)]),
                borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
                boxShadow: [BoxShadow(color: Color(0x4038BDF8), blurRadius: 14, offset: Offset(0, -3))],
              ),
              clipBehavior: Clip.antiAlias,
              child: Container(
                decoration: BoxDecoration(color: pal.card, borderRadius: const BorderRadius.vertical(top: Radius.circular(18))),
                clipBehavior: Clip.antiAlias,
                child: ConstrainedBox(
                constraints: BoxConstraints(maxHeight: maxGameH),
                child: SingleChildScrollView(
                  physics: const ClampingScrollPhysics(),
                  child: RoomGamePanel(
                    app: widget.app,
                    game: s.gameState!,
                    teenPattiHand: s.teenPattiHand,
                    selfUserId: widget.app.me?.id,
                    collapsed: gameCollapsed,
                    canStop: !s.room.isSystem || (widget.app.me?.isStaff ?? false),
                    onToggleCollapse: () => setState(() => _gameCollapsed = true),
                    onCommand: (cmd) {
                      widget.app.gameCommandSent(s.room.id, cmd);
                      _send(cmd);
                    },
                  ),
                ),
              ),
              ),
            ),
        ],
      ),
    );
    final party = widget.app.celebration;
    // Always a Stack, so the chat keeps its state when a celebration starts or ends.
    return Stack(
      children: [
        Positioned.fill(child: screen),
        if (s.idleMinutes > 0) Positioned.fill(child: _idleCover(s)),
        if (party != null && party.roomId == room.id) Positioned.fill(child: CelebrationOverlay(party)),
      ],
    );
  }

  /// Removed for being quiet too long: rejoining is a new visit, with only new messages.
  Widget _idleCover(OpenChatSession s) => ColoredBox(
        color: const Color(0xEB080B12),
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Text('💤', style: TextStyle(fontSize: 40)),
              const SizedBox(height: 8),
              const Text('Disconnected for inactivity', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w900)),
              const SizedBox(height: 6),
              Text('You were quiet for ${s.idleMinutes} minutes. Rejoin to see new messages.', textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFCBD5E1), fontSize: 13)),
              const SizedBox(height: 16),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: _mxCoral, foregroundColor: Colors.white, minimumSize: const Size(200, 46)),
                onPressed: () => widget.app.openRoom(s.room),
                child: const Text('Rejoin room'),
              ),
              TextButton(onPressed: () => widget.app.closeRoom(s.room.id), child: const Text('Close', style: TextStyle(color: Color(0xFFCBD5E1)))),
            ]),
          ),
        ),
      );

  /// A small white card (rank over suit) for tokens like K♠ or 10♥, same look as the web chat.
  WidgetSpan _miniCard(String rank, String suit) {
    final cardFg = switch (suit) {
      '♥' => const Color(0xFFDC2626), // red
      '♠' => const Color(0xFF0F172A), // black
      '♦' => const Color(0xFF2563EB), // blue
      '♣' => const Color(0xFF16A34A), // green
      _ => const Color(0xFF0F172A),
    };
    return WidgetSpan(
      alignment: PlaceholderAlignment.middle,
      child: Container(
        width: 17,
        height: 23,
        margin: const EdgeInsets.symmetric(horizontal: 2, vertical: 1),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(3),
          border: Border.all(color: const Color(0x280F172A)),
          boxShadow: const [BoxShadow(color: Color(0x18000000), blurRadius: 2, offset: Offset(0, 1))],
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(rank, style: TextStyle(color: cardFg, fontSize: 9.5, fontWeight: FontWeight.w900, height: 1.0)),
            // Android draws the suits with its colour emoji font, so the glyph is tinted to the suit colour.
            ColorFiltered(
              colorFilter: ColorFilter.mode(cardFg, BlendMode.srcIn),
              child: Text(suit, style: const TextStyle(fontSize: 9, height: 1.05)),
            ),
          ],
        ),
      ),
    );
  }

  /// Plain text with any cards inside it drawn as mini cards.
  List<InlineSpan> _textWithCards(String text, TextStyle style) {
    final out = <InlineSpan>[];
    final cardRe = RegExp(r'(10|[2-9JQKA])([♠♥♦♣])');
    var last = 0;
    for (final m in cardRe.allMatches(text)) {
      if (m.start > last) {
        out.addAll(buildGiftInlineSpans(text.substring(last, m.start), style, iconSize: 20, baseUrl: widget.app.api.baseUrl));
      }
      out.add(_miniCard(m.group(1)!, m.group(2)!));
      last = m.end;
    }
    if (last < text.length) {
      out.addAll(buildGiftInlineSpans(text.substring(last), style, iconSize: 20, baseUrl: widget.app.api.baseUrl));
    }
    return out;
  }

  List<InlineSpan> _buildBotSpans(String text, bool isDark) {
    final botColor = isDark ? _mxBotBlue : const Color(0xFF1D74D8);
    text = text.replaceAll('\u{1F0A0}', '🃏'); // the card-back glyph has no font on Android
    final plain = TextStyle(color: botColor);
    final bold = TextStyle(color: botColor, fontWeight: FontWeight.w800);
    final spans = <InlineSpan>[];
    // *bold* parts can hold cards too ("drew *K♠*"), so cards are drawn inside both.
    final boldRe = RegExp(r'\*([^*\n]+)\*');
    var last = 0;
    for (final m in boldRe.allMatches(text)) {
      if (m.start > last) spans.addAll(_textWithCards(text.substring(last, m.start), plain));
      spans.addAll(_textWithCards(m.group(1)!, bold));
      last = m.end;
    }
    if (last < text.length) spans.addAll(_textWithCards(text.substring(last), plain));
    return spans;
  }

  /// Near-black tier colours are lightened so they stay visible.
  Color _giftTier(Color? c, MigPalette pal) {
    var t = c ?? const Color(0xFFF97316);
    if (t.computeLuminance() < 0.05) t = pal.isDark ? const Color(0xFF9CA3AF) : const Color(0xFF374151);
    return t;
  }

  TextStyle _giftText(MigPalette pal) => TextStyle(fontFamily: 'PlusJakartaSans', 
        color: pal.isDark ? const Color(0xFFE2E8F0) : const Color(0xFF334155),
        fontWeight: FontWeight.w400,
        fontSize: 13.5,
        height: 1.45,
      );

  /// One tier-coloured card used for single gifts AND gift showers: tinted gradient, thin outline, rounded accent bar.
  Widget _giftCard(Color tier, MigPalette pal, {required Widget child, VoidCallback? onTap}) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 380),
      curve: Curves.easeOutBack,
      builder: (_, t, c) => Opacity(opacity: t.clamp(0.0, 1.0), child: Transform.scale(scale: 0.94 + 0.06 * t, child: c)),
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 4, horizontal: 4),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          boxShadow: [BoxShadow(color: tier.withValues(alpha: 0.16), blurRadius: 10, offset: const Offset(0, 2))],
        ),
        child: Material(
          color: Colors.transparent,
          clipBehavior: Clip.antiAlias,
          borderRadius: BorderRadius.circular(14),
          child: Ink(
            decoration: BoxDecoration(
              gradient: LinearGradient(colors: [tier.withValues(alpha: pal.isDark ? 0.2 : 0.12), tier.withValues(alpha: 0.03)]),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: tier.withValues(alpha: 0.4), width: 1.2),
            ),
            child: InkWell(
              onTap: onTap,
              child: IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(8, 8, 0, 8),
                      child: Container(width: 4, decoration: BoxDecoration(color: tier, borderRadius: BorderRadius.circular(3))),
                    ),
                    Expanded(child: Padding(padding: const EdgeInsets.fromLTRB(10, 8, 12, 8), child: child)),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Gift shower text: the *GIFT SHOWER* label becomes a small tier-coloured pill, the rest stays light.
  List<InlineSpan> _showerSpans(String text, TextStyle base, Color tier) {
    final spans = <InlineSpan>[];
    final re = RegExp(r'\*([^*]+)\*');
    int last = 0;
    for (final m in re.allMatches(text)) {
      if (m.start > last) {
        spans.addAll(buildGiftInlineSpans(text.substring(last, m.start), base, iconSize: 20, baseUrl: widget.app.api.baseUrl));
      }
      spans.add(WidgetSpan(
        alignment: PlaceholderAlignment.middle,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2),
          decoration: BoxDecoration(color: tier, borderRadius: BorderRadius.circular(99)),
          child: Text(m.group(1) ?? '', style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w700, letterSpacing: 1.1)),
        ),
      ));
      last = m.end;
    }
    if (last < text.length) {
      spans.addAll(buildGiftInlineSpans(text.substring(last), base, iconSize: 20, baseUrl: widget.app.api.baseUrl));
    }
    return spans;
  }

  Widget _bubble(MigPalette pal, {required bool isSelf, required bool isBot, required Widget child}) {
    final acc = MigAccent.of(widget.app.accentKey).primary;
    if (widget.app.chatStyle == 'bubbles' && !isBot) {
      // Messenger-style: your lines on the right in the accent colour, others on the left.
      return Align(
        alignment: isSelf ? Alignment.centerRight : Alignment.centerLeft,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.84),
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 2),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            decoration: BoxDecoration(
              color: isSelf ? acc.withValues(alpha: pal.isDark ? 0.28 : 0.16) : pal.raised,
              borderRadius: BorderRadius.only(
                topLeft: const Radius.circular(18),
                topRight: const Radius.circular(18),
                bottomLeft: Radius.circular(isSelf ? 18 : 4),
                bottomRight: Radius.circular(isSelf ? 4 : 18),
              ),
            ),
            child: child,
          ),
        ),
      );
    }
    // MigX flat rows: no bubble, a faint tint for your own lines, an accent rail for bots.
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: isSelf ? acc.withValues(alpha: pal.isDark ? 0.10 : 0.07) : Colors.transparent,
        borderRadius: BorderRadius.circular(6),
        border: isBot ? Border(left: BorderSide(color: MigColors.brand.withValues(alpha: 0.6), width: 2.5)) : null,
      ),
      child: child,
    );
  }

  /// Local HH:mm from the server's UTC timestamp.
  String _clock(String raw) {
    if (raw.isEmpty) return '';
    final dt = DateTime.tryParse(raw.contains('T') ? raw : '${raw.replaceFirst(' ', 'T')}Z');
    if (dt == null) return '';
    final l = dt.toLocal();
    return '${l.hour.toString().padLeft(2, '0')}:${l.minute.toString().padLeft(2, '0')}';
  }

  Widget _buildMessageRow(MigMessage m, MigPalette pal) {
    if (m.isSystem) {
      if (m.gameTag == 'private_gift') {
        final body = m.content.replaceFirst(RegExp(r'^🎁\s*'), '');
        return TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: const Duration(milliseconds: 380),
          curve: Curves.easeOutBack,
          builder: (_, t, child) => Opacity(opacity: t.clamp(0.0, 1.0), child: Transform.scale(scale: 0.9 + 0.1 * t, child: child)),
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              gradient: LinearGradient(colors: [const Color(0xFF22C55E).withValues(alpha: 0.16), const Color(0xFF38BDF8).withValues(alpha: 0.14)]),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFF22C55E).withValues(alpha: 0.5)),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('🎁', style: TextStyle(fontSize: 24)),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Gift sent', style: TextStyle(color: pal.isDark ? const Color(0xFF4ADE80) : const Color(0xFF16A34A), fontWeight: FontWeight.w900, fontSize: 14)),
                      const SizedBox(height: 2),
                      Text(body, style: TextStyle(color: pal.ink, fontSize: 13, height: 1.45)),
                      const SizedBox(height: 3),
                      Text('Only visible to you', style: TextStyle(color: pal.muted, fontSize: 10.5, fontWeight: FontWeight.w800)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      }
      final isPrivWarn = m.gameTag == 'private_warn' ||
          RegExp(r'^[⚠️❌🚫🔇🔒⏳⚔️]').hasMatch(m.content.trim());
      if (isPrivWarn) {
        return Container(
          margin: const EdgeInsets.symmetric(vertical: 2),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(
            color: pal.isDark ? const Color(0x1FF59E0B) : const Color(0xFFFFFBEB),
            borderRadius: BorderRadius.circular(6),
            border: const Border(left: BorderSide(color: Color(0xFFF59E0B), width: 3)),
          ),
          child: RichText(
            text: TextSpan(
              style: TextStyle(fontFamily: 'PlusJakartaSans', 
                fontSize: 12.5,
                height: 1.4,
                fontWeight: FontWeight.w600,
                color: pal.isDark ? const Color(0xFFFCD34D) : const Color(0xFF92400E),
              ),
              children: [
                if (m.gameTag == 'private_warn')
                  const TextSpan(
                    text: 'Only visible to you · ',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
                  ),
                TextSpan(text: m.content),
              ],
            ),
          ),
        );
      }
      final joined = m.content.endsWith('has entered.');
      if (joined || m.content.endsWith('has left.')) {
        return Center(
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 3),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            decoration: BoxDecoration(color: pal.capsule, borderRadius: BorderRadius.circular(999), border: Border.all(color: pal.border)),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.circle, size: 7, color: joined ? const Color(0xFF22C55E) : const Color(0xFF94A3B8)),
                const SizedBox(width: 6),
                Flexible(child: Text(m.content, style: const TextStyle(fontSize: 12.5, color: _mxSysOrange, fontWeight: FontWeight.w800))),
              ],
            ),
          ),
        );
      }
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 4),
        child: Text(
          m.content,
          style: const TextStyle(fontSize: 13, height: 1.4, color: _mxSysOrange, fontWeight: FontWeight.w800),
        ),
      );
    }

    final a = m.author;
    final isBot = a?.isBot ?? false;
    final isSelf = m.userId == widget.app.me?.id;
    final botNameColor = pal.isDark ? _mxBotGreen : const Color(0xFF15803D);
    final nameColor = isBot
        ? botNameColor
        : (pal.isDark
            ? _darkRoleColor(a?.role, m.roomRole, false, isSelf, a?.id)
            : MigColors.usernameColor(userId: a?.id, role: a?.role, roomRole: m.roomRole, isBot: false, isSelf: isSelf));

    if (m.isAction) {
      final isShower = m.content.contains('*GIFT SHOWER*');
      if (isShower) {
        final sgm = RegExp(r'\[gc:([0-9a-fA-F]{6})\|').firstMatch(m.content);
        final tier = _giftTier(sgm == null ? null : giftColorFromHex(sgm.group(1)), pal);
        final base = _giftText(pal);
        return _giftCard(
          tier,
          pal,
          onTap: m.isDeleted || m.author == null ? null : () => showUserProfileSheet(context, widget.app, m.author!.id),
          child: m.isDeleted
              ? Text('action removed', style: TextStyle(color: pal.muted, fontStyle: FontStyle.italic, fontSize: 13))
              : RichText(
                  text: TextSpan(
                    style: base,
                    children: withEmojis(buildGiftInlineSpans(
                      _formatEmotes(m.content),
                      base,
                      iconSize: 20,
                      baseUrl: widget.app.api.baseUrl,
                      nameColor: tier,
                      plain: (t) => _showerSpans(t, base, tier),
                    )),
                  ),
                ),
        );
      }
      final actionStyle = TextStyle(fontFamily: 'PlusJakartaSans', 
        color: m.isDeleted ? pal.muted : nameColor,
        fontStyle: FontStyle.italic,
        fontSize: 13.5,
        height: 1.4,
      );
      final gcm = RegExp(r'\[gc:([0-9a-fA-F]{6})\|').firstMatch(m.content);
      if (gcm != null) {
        final tier = _giftTier(giftColorFromHex(gcm.group(1)), pal);
        final base = _giftText(pal);
        return _giftCard(
          tier,
          pal,
          child: m.isDeleted
              ? Text('✦ action removed', style: actionStyle)
              : RichText(
                  text: TextSpan(
                    style: base,
                    children: withEmojis(buildGiftInlineSpans(
                      '✦ ${_formatEmotes(m.content)}',
                      base,
                      iconSize: 20,
                      baseUrl: widget.app.api.baseUrl,
                      nameColor: tier,
                    )),
                  ),
                ),
        );
      }
      return Container(
        margin: const EdgeInsets.symmetric(vertical: 2, horizontal: 4),
        child: m.isDeleted
            ? Text('✦ action removed', style: actionStyle)
            : RichText(
                text: TextSpan(
                  style: actionStyle,
                  children: withEmojis(buildGiftInlineSpans(
                    '✦ ${_formatEmotes(m.content)}',
                    actionStyle,
                    iconSize: 22,
                    baseUrl: widget.app.api.baseUrl,
                  )),
                ),
              ),
      );
    }

    final botLabel = m.gameTag == 'bet_table'
        ? (m.botDisplayName.isNotEmpty ? m.botDisplayName : 'Game Arena Bot')
        : (m.botDisplayName.isNotEmpty
            ? m.botDisplayName
            : (a?.displayName.isNotEmpty == true ? a!.displayName : 'BOT'));
    final displayAuthor = isBot ? botLabel : (a?.username ?? 'user');
    final colonColor = nameColor;
    final myId = widget.app.me?.id;
    final isBetTable = m.gameTag == 'bet_table';

    final canLongPress = !isBot && !m.isDeleted;
    return InkWell(
      onLongPress: canLongPress ? () => _showMessageActions(m) : null,
      borderRadius: BorderRadius.circular(6),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 1, horizontal: 2),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.start,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Flexible(
              fit: FlexFit.tight,
              child: _bubble(pal, isSelf: isSelf, isBot: isBot, child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (m.replyToUser.isNotEmpty && !m.isDeleted)
              Container(
                margin: const EdgeInsets.only(bottom: 2),
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: MigColors.brand.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(5),
                  border: const Border(left: BorderSide(color: MigColors.brand, width: 2.5)),
                ),
                child: Text(
                  '↩️ @${m.replyToUser}: ${stickerText(m.replyToText)}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w600),
                ),
              ),
            RichText(
              text: TextSpan(
                style: TextStyle(fontFamily: 'PlusJakartaSans', color: pal.ink, fontSize: 13, height: 1.4),
                children: [
                  if (a != null && !isBot)
                    WidgetSpan(
                      alignment: PlaceholderAlignment.middle,
                      child: Padding(
                        padding: const EdgeInsets.only(right: 4),
                        child: RoleBadgeWidget(userId: a.id, role: a.role, roomRole: m.roomRole, isBot: false),
                      ),
                    ),
                  if (a != null) ...[
                    if (!isBot && a.id != 0)
                      // Only the name opens the profile, not the message text.
                      WidgetSpan(
                        alignment: PlaceholderAlignment.baseline,
                        baseline: TextBaseline.alphabetic,
                        child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: () => showUserProfileSheet(context, widget.app, a.id),
                          // Name and colon live in one widget so the colon can never drift off the name.
                          child: Text.rich(TextSpan(children: [
                            TextSpan(text: displayAuthor, style: TextStyle(color: nameColor, fontWeight: FontWeight.w800)),
                            TextSpan(text: ':', style: TextStyle(color: colonColor, fontWeight: FontWeight.w800)),
                          ]), style: const TextStyle(fontSize: 13, height: 1.4)),
                        ),
                      )
                    else
                      TextSpan(
                        text: '$displayAuthor:',
                        style: TextStyle(color: nameColor, fontWeight: FontWeight.w800),
                      ),
                    const TextSpan(text: ' '),
                  ],
                  if (m.isDeleted)
                    TextSpan(
                      text: 'message deleted',
                      style: TextStyle(color: pal.muted, fontStyle: FontStyle.italic),
                    )
                  else if (stickerId(m.content) != null)
                    WidgetSpan(child: StickerImage(stickerId(m.content)!))
                  else if (customStickerId(m.content) != null)
                    WidgetSpan(child: CustomStickerImage(customStickerId(m.content)!))
                  else if (sharedPostId(m.content) != null) ...[
                    if (sharedPostNote(m.content).isNotEmpty) TextSpan(text: '${sharedPostNote(m.content)}\n'),
                    WidgetSpan(child: SharedPostCard(app: widget.app, postId: sharedPostId(m.content)!)),
                  ]
                  else if (sharedGiftId(m.content) != null) ...[
                    if (sharedGiftNote(m.content).isNotEmpty) TextSpan(text: '${sharedGiftNote(m.content)}\n'),
                    WidgetSpan(child: SharedGiftCard(app: widget.app, giftId: sharedGiftId(m.content)!)),
                  ]
                  else if (sharedEventId(m.content) != null) ...[
                    if (sharedEventNote(m.content).isNotEmpty) TextSpan(text: '${sharedEventNote(m.content)}\n'),
                    WidgetSpan(child: SharedEventCard(app: widget.app, eventId: sharedEventId(m.content)!)),
                  ]
                  else if (isBetTable)
                    TextSpan(
                      text: _formatEmotes(m.content),
                      style: TextStyle(
                        color: pal.isDark ? const Color(0xFF38BDF8) : const Color(0xFF0284C7),
                        fontWeight: FontWeight.w600,
                      ),
                    )
                  else if (isBot)
                    ...withEmojis(_buildBotSpans(_formatEmotes(m.content), pal.isDark))
                  else
                    ...withEmojis(_buildMentionSpans(_formatEmotes(m.content), pal)),
                  if (_clock(m.createdAt).isNotEmpty)
                    WidgetSpan(
                      alignment: PlaceholderAlignment.baseline,
                      baseline: TextBaseline.alphabetic,
                      child: Padding(
                        padding: const EdgeInsets.only(left: 7),
                        child: Text(_clock(m.createdAt), style: TextStyle(color: pal.muted.withValues(alpha: 0.85), fontSize: 10.5, fontWeight: FontWeight.w600)),
                      ),
                    ),
                ],
              ),
            ),
            if (m.imageUrl.isNotEmpty && !m.isDeleted)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: MigPhoto(app: widget.app, url: m.imageUrl),
              ),
            if (m.reactions.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 3),
                child: Wrap(
                  spacing: 5,
                  runSpacing: 4,
                  children: m.reactions.map((r) {
                    final users = (r['users'] as List?)?.map((u) => u is num ? u.toInt() : -1).toList() ?? const <int>[];
                    final isMine = myId != null && users.contains(myId);
                    return InkWell(
                      onTap: () => showMessageReactors(context, widget.app,
                          messageId: m.id, roomId: widget.session.room.id, reactions: m.reactions.whereType<Map>().toList(), emoji: (r['emoji'] ?? '').toString()),
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: isMine ? MigColors.brand.withValues(alpha: 0.16) : pal.capsule,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: isMine ? MigColors.brand : pal.border),
                        ),
                        child: Text(
                          '${r['emoji']} ${r['count']}',
                          style: TextStyle(
                            color: isMine ? MigColors.brand : pal.ink,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
          ],
        )),
            ),
            if (isSelf) const SizedBox(width: 2),
          ],
        ),
      ),
    );
  }

  List<InlineSpan> _buildMentionSpans(String text, MigPalette pal) {
    final myU = (widget.app.me?.username ?? '').toLowerCase();
    final re = RegExp(r'(^|\s)(@[a-zA-Z0-9_]{2,24})');
    final spans = <InlineSpan>[];
    int last = 0;
    for (final m in re.allMatches(text)) {
      if (m.start > last) spans.add(TextSpan(text: text.substring(last, m.start)));
      final pre = m.group(1) ?? '';
      final tag = m.group(2) ?? '';
      if (pre.isNotEmpty) spans.add(TextSpan(text: pre));
      final isMe = myU.isNotEmpty && tag.substring(1).toLowerCase() == myU;
      spans.add(TextSpan(
        text: tag,
        style: TextStyle(
          color: isMe
              ? (pal.isDark ? const Color(0xFFFCD34D) : const Color(0xFFB45309))
              : (pal.isDark ? const Color(0xFF38BDF8) : const Color(0xFF0284C7)),
          fontWeight: FontWeight.w800,
          backgroundColor: isMe
              ? const Color(0x38F59E0B)
              : (pal.isDark ? const Color(0x2438BDF8) : const Color(0x1A0284C7)),
        ),
      ));
      last = m.end;
    }
    if (last < text.length) spans.add(TextSpan(text: text.substring(last)));
    return spans.isEmpty ? [TextSpan(text: text)] : spans;
  }
}
