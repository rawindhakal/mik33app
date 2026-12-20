import 'package:flutter/material.dart';

import '../core/app_state.dart';
import '../core/theme.dart';
import '../screens/community_screens.dart';
import 'chat_extras.dart';
import 'user_profile_sheet.dart';
import 'how_to.dart';

/// Chat backgrounds you can pick in Chat appearance: key -> (label, colour, dark?).
const Map<String, (String, Color, bool)> chatBackgrounds = {
  'classic': ('Classic', Color(0xFFFFFFFF), false),
  'beige': ('Beige', Color(0xFFF1E7D8), false),
  'mint': ('Mint', Color(0xFFE2F3E7), false),
  'sky': ('Sky', Color(0xFFDCE9F7), false),
  'lavender': ('Lavender', Color(0xFFE9E4F7), false),
  'charcoal': ('Charcoal', Color(0xFF1F262E), true),
  'slate': ('Slate', Color(0xFF0C1A26), true),
  'midnight': ('Midnight', Color(0xFF150F28), true),
  'ocean': ('Ocean', Color(0xFF06222E), true),
  'forest': ('Forest', Color(0xFF0B1A10), true),
  'paper': ('Paper', Color(0xFFF2E8D0), false),
};

const _langs = [
  ('auto', 'Automatic', 'From your country'),
  ('en', 'English', ''),
  ('ne', 'नेपाली', ''),
  ('hi', 'हिन्दी', ''),
];
String langName(AppState app) {
  final cur = app.translateTo;
  if (cur == 'auto') {
    final l = _langs.firstWhere((e) => e.$1 == app.translateLang, orElse: () => _langs[1]);
    return l.$2;
  }
  return _langs.firstWhere((e) => e.$1 == cur, orElse: () => _langs[1]).$2;
}

Future<T?> _sheet<T>(BuildContext context, Widget Function(BuildContext) builder) {
  final pal = MigPalette.of(context);
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: pal.isDark ? const Color(0xFF151B27) : const Color(0xFFF1F3F7),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
    showDragHandle: true,
    builder: builder,
  );
}

class _Card extends StatelessWidget {
  final List<Widget> children;
  const _Card(this.children);
  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 14),
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(20)),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < children.length; i++) ...[
            children[i],
            if (i < children.length - 1) Divider(height: 1, indent: 66, color: pal.border.withValues(alpha: 0.6)),
          ],
        ],
      ),
    );
  }
}

class _Row extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? sub;
  final VoidCallback? onTap;
  final Widget? trailing;
  final Color? color;
  const _Row({required this.icon, required this.title, this.sub, this.onTap, this.trailing, this.color});
  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final c = color ?? pal.ink;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
        child: Row(
          children: [
            Icon(icon, size: 24, color: color ?? pal.muted),
            const SizedBox(width: 22),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: TextStyle(color: c, fontSize: 16, fontWeight: FontWeight.w600)),
                  if (sub != null && sub!.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(sub!, style: TextStyle(color: pal.muted, fontSize: 13)),
                    ),
                ],
              ),
            ),
            ?trailing,
          ],
        ),
      ),
    );
  }
}

Widget _switch(bool v, ValueChanged<bool> on) => Switch(
      value: v,
      onChanged: on,
      activeThumbColor: Colors.white,
      activeTrackColor: MigColors.brand,
    );

// ───────────────────────────── Room menu ─────────────────────────────

/// The ⋮ menu of a chatroom: info, people, favourite, moderation, appearance, translation and exit.
Future<void> showRoomMenu(
  BuildContext context,
  AppState app,
  OpenChatSession session, {
  required void Function(String command) send,
  required VoidCallback onParticipants,
  required VoidCallback onExit,
  required bool canModerate,
  VoidCallback? onGift,
}) async {
  final room = session.room;
  if (room.isDm) return _showDmMenu(context, app, session, onExit: onExit, onGift: onGift);
  await _sheet<void>(
    context,
    (ctx) => ListenableBuilder(
      listenable: app,
      builder: (ctx, _) {
        final fav = app.favRoomIds.contains(room.id);
        return SafeArea(
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _Card([
                  _Row(
                    icon: Icons.auto_awesome_rounded,
                    title: 'Chat tools',
                    sub: 'Theme, disappearing messages, entry effect',
                    onTap: () {
                      Navigator.pop(ctx);
                      showChatTools(context, app, room.id);
                    },
                  ),
                  if (!room.isDm)
                    _Row(
                      icon: Icons.help_outline_rounded,
                      title: 'How to play games',
                      onTap: () {
                        Navigator.pop(ctx);
                        showHowTo(context, app.api.baseUrl);
                      },
                    ),
                  _Row(
                    icon: Icons.info_outline_rounded,
                    title: 'Room info',
                    onTap: () {
                      Navigator.pop(ctx);
                      _showRoomInfo(context, app, session);
                    },
                  ),
                  if (!room.isDm)
                    _Row(
                      icon: Icons.people_outline_rounded,
                      title: 'Participants',
                      sub: '${session.liveCount} in the room',
                      onTap: () {
                        Navigator.pop(ctx);
                        onParticipants();
                      },
                    ),
                  if (!room.isDm)
                    _Row(
                      icon: fav ? Icons.star_rounded : Icons.star_border_rounded,
                      title: fav ? 'Remove from favourites' : 'Add to favourites',
                      trailing: fav ? const Icon(Icons.star_rounded, color: Color(0xFFF5A524), size: 22) : null,
                      onTap: () => app.toggleFavRoom(room.id),
                    ),
                  if (canModerate && !room.isDm)
                    _Row(
                      icon: Icons.shield_outlined,
                      title: 'Moderation tools',
                      sub: 'Lock, silence, announce, kick, ban',
                      onTap: () {
                        Navigator.pop(ctx);
                        showModerationSheet(context, app, session, send: send);
                      },
                    ),
                  _Row(
                    icon: Icons.toll_outlined,
                    title: 'Check coins',
                    onTap: () {
                      Navigator.pop(ctx);
                      final me = app.me;
                      ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
                        content: Text('💳 ${me?.mikCredit ?? 0} migCredit'),
                      ));
                    },
                  ),
                ]),
                _Card([
                  _Row(
                    icon: Icons.palette_outlined,
                    title: 'Chat appearance',
                    sub: 'Chat style, background and bubbles',
                    onTap: () {
                      Navigator.pop(ctx);
                      showChatAppearance(context, app);
                    },
                  ),
                  if (!room.isDm)
                    _Row(
                      icon: Icons.sports_esports_outlined,
                      title: 'Game display',
                      sub: app.gameDisplay == 'full' ? 'Full game panel' : 'Text only',
                      trailing: _switch(app.gameDisplay == 'full', (v) => app.setChatPref('game', v ? 'full' : 'text')),
                      onTap: () => app.setChatPref('game', app.gameDisplay == 'full' ? 'text' : 'full'),
                    ),
                  _Row(
                    icon: Icons.translate_rounded,
                    title: 'Auto-translate: ${app.autoTranslate ? 'On' : 'Off'}',
                    sub: 'Messages in other languages show in yours',
                    trailing: _switch(app.autoTranslate, (v) => app.setChatPref('auto', v)),
                    onTap: () => app.setChatPref('auto', !app.autoTranslate),
                  ),
                  _Row(
                    icon: Icons.notes_rounded,
                    title: 'Translate to: ${langName(app)}',
                    sub: app.translateTo == 'auto' ? 'Automatic, from your country' : 'Tap to change',
                    onTap: () => _pickLanguage(context, app),
                  ),
                ]),
                _Card([
                  _Row(
                    icon: Icons.logout_rounded,
                    title: 'Exit room',
                    color: const Color(0xFFE5484D),
                    onTap: () {
                      Navigator.pop(ctx);
                      onExit();
                    },
                  ),
                ]),
              ],
            ),
          ),
        );
      },
    ),
  );
}

Future<void> _pickLanguage(BuildContext context, AppState app) {
  return _sheet<void>(
    context,
    (ctx) => SafeArea(
      child: ListenableBuilder(
        listenable: app,
        builder: (_, _) => Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _Card([
              for (final (k, name, sub) in _langs)
                _Row(
                  icon: app.translateTo == k ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
                  title: name,
                  sub: sub,
                  color: app.translateTo == k ? MigColors.brand : null,
                  onTap: () {
                    app.setChatPref('to', k);
                    Navigator.pop(ctx);
                  },
                ),
            ]),
          ],
        ),
      ),
    ),
  );
}

Future<void> _showRoomInfo(BuildContext context, AppState app, OpenChatSession s) async {
  Map<String, dynamic> info = {};
  try {
    info = await app.api.get('/rooms/${s.room.id}/info');
  } catch (_) {}
  if (!context.mounted) return;
  final pal = MigPalette.of(context);
  String line(String k, Object? v) => '$k: $v';
  await _sheet<void>(
    context,
    (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(22, 0, 22, 22),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${s.room.icon}  ${info['name'] ?? s.room.name}', style: TextStyle(color: pal.ink, fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            if ('${info['description'] ?? ''}'.isNotEmpty)
              Text('${info['description']}', style: TextStyle(color: pal.muted, fontSize: 14)),
            const SizedBox(height: 14),
            for (final t in [
              line('Admin', '@${info['owner'] ?? '—'}'),
              line('Moderators', (info['mods'] as List? ?? const []).isEmpty ? 'None yet' : [for (final m in (info['mods'] as List)) if (m is Map) '@${m['username']}'].join(', ')),
              line('In the room', '${s.liveCount}/${info['capacity'] ?? s.room.capacity}'),
              line('Minimum level', (info['minLevel'] ?? 0) == 0 ? 'Anyone can join' : 'Level ${info['minLevel']}'),
              line('Status', info['isLocked'] == true ? '🔒 Locked' : '🔓 Open'),
              if ('${info['announcement'] ?? ''}'.isNotEmpty) line('Announcement', info['announcement']),
            ])
              Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(t, style: TextStyle(color: pal.ink, fontSize: 15))),
          ],
        ),
      ),
    ),
  );
}

// ───────────────────────────── Moderation ─────────────────────────────

Future<void> showModerationSheet(
  BuildContext context,
  AppState app,
  OpenChatSession session, {
  required void Function(String command) send,
}) async {
  Map<String, dynamic> info = {};
  try {
    info = await app.api.get('/rooms/${session.room.id}/info');
  } catch (_) {}
  if (!context.mounted) return;
  final pal = MigPalette.of(context);
  final locked = info['isLocked'] == true;
  final silenced = '${info['silencedUntil'] ?? ''}'.isNotEmpty;
  final minLevel = (info['minLevel'] as num?)?.toInt() ?? 0;
  final banned = [for (final b in (info['banned'] as List? ?? const [])) if (b is Map) '${b['username']}'];
  final mods = [for (final b in (info['mods'] as List? ?? const [])) if (b is Map) '${b['username']}'];
  final isOwner = info['isOwner'] == true;

  Future<String?> ask(String title, {String hint = '', TextInputType? type, String initial = ''}) {
    final c = TextEditingController(text: initial);
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: Text(title, style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
        content: TextField(controller: c, autofocus: true, keyboardType: type, decoration: InputDecoration(hintText: hint)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: const Text('OK')),
        ],
      ),
    );
  }

  Future<String?> pickUser(String title) {
    final people = session.participants.where((p) => p.id != app.me?.id && p.id != session.room.ownerId).toList();
    return showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        backgroundColor: pal.card,
        title: Text(title, style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
        children: [
          if (people.isEmpty) const Padding(padding: EdgeInsets.all(18), child: Text('Nobody else is here.')),
          for (final p in people)
            SimpleDialogOption(onPressed: () => Navigator.pop(ctx, p.username), child: Text('@${p.username}', style: TextStyle(color: pal.ink, fontSize: 16))),
        ],
      ),
    );
  }

  await _sheet<void>(
    context,
    (ctx) => SafeArea(
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 0, 22, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Moderation', style: TextStyle(color: pal.ink, fontSize: 24, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  Text('Each action posts in the room, just like typing its command.', style: TextStyle(color: pal.muted, fontSize: 14)),
                ],
              ),
            ),
            _Card([
              _Row(
                icon: locked ? Icons.lock_open_rounded : Icons.lock_outline_rounded,
                title: locked ? 'Unlock room' : 'Lock room',
                sub: locked ? 'Let new people join again' : "New people can't join while it's locked",
                onTap: () {
                  Navigator.pop(ctx);
                  send(locked ? '/unlock' : '/lock');
                },
              ),
              _Row(
                icon: silenced ? Icons.volume_up_outlined : Icons.volume_off_outlined,
                title: silenced ? 'Unsilence room' : 'Silence room',
                sub: silenced ? 'Everyone can chat again' : 'Nobody can chat for a while',
                onTap: () async {
                  Navigator.pop(ctx);
                  if (silenced) return send('/unsilence');
                  final m = await ask('Silence for how many minutes?', hint: '5', type: TextInputType.number, initial: '5');
                  if (m != null && m.isNotEmpty) send('/silence ${int.tryParse(m) ?? 5}');
                },
              ),
              _Row(
                icon: Icons.campaign_outlined,
                title: 'Set announcement',
                onTap: () async {
                  Navigator.pop(ctx);
                  final t = await ask('Announcement', hint: 'Type "off" to clear', initial: '${info['announcement'] ?? ''}');
                  if (t != null) send('/announcement ${t.isEmpty ? 'off' : t}');
                },
              ),
            ]),
            _Card([
              _Row(
                icon: Icons.person_remove_outlined,
                title: 'Kick someone',
                onTap: () async {
                  Navigator.pop(ctx);
                  final u = await pickUser('Kick who?');
                  if (u != null) send('/kick @$u');
                },
              ),
              _Row(
                icon: Icons.block_rounded,
                title: 'Ban someone',
                color: const Color(0xFFE5484D),
                onTap: () async {
                  Navigator.pop(ctx);
                  final u = await pickUser('Ban who?');
                  if (u != null) send('/ban @$u');
                },
              ),
              if (banned.isNotEmpty)
                _Row(
                  icon: Icons.undo_rounded,
                  title: 'Unban',
                  sub: banned.map((b) => '@$b').join(', '),
                  onTap: () async {
                    Navigator.pop(ctx);
                    final u = await showDialog<String>(
                      context: context,
                      builder: (c2) => SimpleDialog(
                        backgroundColor: pal.card,
                        title: Text('Unban who?', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
                        children: [for (final b in banned) SimpleDialogOption(onPressed: () => Navigator.pop(c2, b), child: Text('@$b'))],
                      ),
                    );
                    if (u != null) send('/unban @$u');
                  },
                ),
            ]),
            if (isOwner)
              _Card([
                _Row(
                  icon: Icons.admin_panel_settings_outlined,
                  title: 'Appoint a moderator',
                  sub: 'Anyone — they do not need to be in the room',
                  onTap: () async {
                    Navigator.pop(ctx);
                    final u = await ask('Username to make moderator', hint: 'e.g. john123');
                    if (u != null && u.isNotEmpty) send('/promote @${u.replaceFirst('@', '')}');
                  },
                ),
                if (mods.isNotEmpty)
                  _Row(
                    icon: Icons.undo_rounded,
                    title: 'Remove a moderator',
                    sub: mods.map((b) => '@$b').join(', '),
                    onTap: () async {
                      Navigator.pop(ctx);
                      final u = await showDialog<String>(
                        context: context,
                        builder: (c2) => SimpleDialog(
                          backgroundColor: pal.card,
                          title: Text('Remove which moderator?', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
                          children: [for (final b in mods) SimpleDialogOption(onPressed: () => Navigator.pop(c2, b), child: Text('@$b'))],
                        ),
                      );
                      if (u != null) send('/demote @$u');
                    },
                  ),
              ]),
            _Card([
              _Row(
                icon: Icons.edit_outlined,
                title: 'Edit description',
                onTap: () async {
                  Navigator.pop(ctx);
                  final t = await ask('Room description', initial: '${info['description'] ?? ''}');
                  if (t != null) send('/topic $t');
                },
              ),
              _Row(
                icon: Icons.workspace_premium_outlined,
                title: 'Minimum level to join',
                sub: minLevel == 0 ? 'Anyone can join' : 'Level $minLevel',
                onTap: () async {
                  Navigator.pop(ctx);
                  final t = await ask('Minimum level (0 = anyone)', type: TextInputType.number, initial: '$minLevel');
                  if (t != null && t.isNotEmpty) send('/minlevel ${int.tryParse(t) ?? 0}');
                },
              ),
            ]),
          ],
        ),
      ),
    ),
  );
}

// ───────────────────────────── Chat appearance ─────────────────────────────

Future<void> showChatAppearance(BuildContext context, AppState app) async {
  await app.loadChatTheme();
  if (!context.mounted) return;
  await _sheet<void>(
    context,
    (ctx) => ListenableBuilder(
      listenable: app,
      builder: (ctx, _) {
        final pal = MigPalette.of(ctx);
        Widget label(String t) => Padding(
              padding: const EdgeInsets.fromLTRB(26, 6, 22, 8),
              child: Text(t, style: TextStyle(color: pal.muted, fontSize: 13, fontWeight: FontWeight.w800, letterSpacing: 1)),
            );
        Widget styleCard(String key, String title, String sub, IconData icon) {
          final on = app.chatStyle == key;
          return Expanded(
            child: GestureDetector(
              onTap: () => app.setChatPref('style', key),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 160),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: on ? MigColors.brand.withValues(alpha: 0.12) : pal.card,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: on ? MigColors.brand : Colors.transparent, width: 2),
                ),
                child: Row(
                  children: [
                    Icon(icon, color: on ? MigColors.brand : pal.muted, size: 24),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(title, style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
                          Text(sub, style: TextStyle(color: pal.muted, fontSize: 12.5)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        }

        Widget seg(String a, String b, String cur, ValueChanged<String> on, {String? ka, String? kb}) {
          Widget pill(String key, String text) {
            final sel = cur == key;
            return Expanded(
              child: GestureDetector(
                onTap: () => on(key),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 160),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  decoration: BoxDecoration(color: sel ? MigColors.brand : Colors.transparent, borderRadius: BorderRadius.circular(999)),
                  alignment: Alignment.center,
                  child: Text(text, style: TextStyle(color: sel ? Colors.white : pal.muted, fontWeight: FontWeight.w800, fontSize: 16)),
                ),
              ),
            );
          }

          return Container(
            margin: const EdgeInsets.fromLTRB(16, 0, 16, 6),
            padding: const EdgeInsets.all(5),
            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999)),
            child: Row(children: [pill(ka ?? a.toLowerCase(), a), pill(kb ?? b.toLowerCase(), b)]),
          );
        }

        return SafeArea(
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(child: Text('Chat Appearance', style: TextStyle(color: pal.ink, fontSize: 20, fontWeight: FontWeight.w800))),
                const SizedBox(height: 16),
                label('CHAT STYLE'),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Row(children: [
                    styleCard('normal', 'Normal', 'Plain inline text', Icons.notes_rounded),
                    const SizedBox(width: 12),
                    styleCard('bubbles', 'Bubbles', 'Messenger-style', Icons.chat_bubble_outline_rounded),
                  ]),
                ),
                const SizedBox(height: 18),
                label('BACKGROUND'),
                Padding(
                  padding: const EdgeInsets.fromLTRB(26, 0, 22, 10),
                  child: Text('The message bar adapts to match your background.', style: TextStyle(color: pal.muted, fontSize: 14)),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  child: Wrap(
                    spacing: 14,
                    runSpacing: 14,
                    children: [
                      for (final e in chatBackgrounds.entries)
                        GestureDetector(
                          onTap: () => app.setChatPref('bg', e.key),
                          child: SizedBox(
                            width: 62,
                            child: Column(
                              children: [
                                AnimatedContainer(
                                  duration: const Duration(milliseconds: 160),
                                  width: 58,
                                  height: 58,
                                  decoration: BoxDecoration(
                                    color: e.value.$2,
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(color: app.chatBg == e.key ? MigColors.brand : pal.border.withValues(alpha: 0.5), width: app.chatBg == e.key ? 2.5 : 1),
                                  ),
                                  child: app.chatBg == e.key ? const Align(alignment: Alignment.topRight, child: Padding(padding: EdgeInsets.all(4), child: Icon(Icons.check_circle, color: MigColors.brand, size: 18))) : null,
                                ),
                                const SizedBox(height: 4),
                                Text(e.value.$1, style: TextStyle(color: app.chatBg == e.key ? MigColors.brand : pal.muted, fontSize: 12, fontWeight: FontWeight.w600)),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                label('ROOM OPTIONS'),
                Padding(
                  padding: const EdgeInsets.fromLTRB(26, 0, 22, 8),
                  child: Text('Game display', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
                ),
                seg('Full panel', 'Text only', app.gameDisplay, (v) => app.setChatPref('game', v), ka: 'full', kb: 'text'),
                Padding(
                  padding: const EdgeInsets.fromLTRB(26, 4, 22, 12),
                  child: Text('Keep the interactive game interface above the message box.', style: TextStyle(color: pal.muted, fontSize: 13.5)),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(26, 0, 22, 12),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Hide game messages', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
                            Text('Game-bot lines leave the chat — the game panel still shows everything. Applies to every game.', style: TextStyle(color: pal.muted, fontSize: 13.5)),
                          ],
                        ),
                      ),
                      _switch(!app.gaChatMsgs, (v) => app.setGaPref('chat', !v)),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(26, 4, 22, 2),
                  child: Text('Game feedback', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w800)),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(26, 0, 22, 8),
                  child: Text('Your-turn ding, card snap, win fanfare and vibration.', style: TextStyle(color: pal.muted, fontSize: 13.5)),
                ),
                Container(
                  margin: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                  padding: const EdgeInsets.all(5),
                  decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(999)),
                  child: Row(children: [
                    for (final (k, t) in const [('sound', 'Sound'), ('vibrate', 'Vibrate'), ('off', 'Off')])
                      Expanded(
                        child: GestureDetector(
                          onTap: () => app.setGameFeedback(k),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 160),
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            decoration: BoxDecoration(color: app.gameFeedback == k ? MigColors.brand : Colors.transparent, borderRadius: BorderRadius.circular(999)),
                            alignment: Alignment.center,
                            child: Text(t, style: TextStyle(color: app.gameFeedback == k ? Colors.white : pal.muted, fontWeight: FontWeight.w800, fontSize: 16)),
                          ),
                        ),
                      ),
                  ]),
                ),
              ],
            ),
          ),
        );
      },
    ),
  );
}


// ───────────────────────────── Direct-message menu ─────────────────────────────

/// The ⋮ menu of a private chat: the person, gifts and credit, appearance, translation, block, close.
Future<void> _showDmMenu(BuildContext context, AppState app, OpenChatSession session, {required VoidCallback onExit, VoidCallback? onGift}) async {
  final room = session.room;
  final peerId = room.peerId;
  final peer = room.name.replaceFirst('@', '');
  var blocked = false;
  try {
    if (peerId != null) {
      final r = await app.api.get('/users/$peerId');
      blocked = r['isBlocked'] == true;
    }
  } catch (_) {}
  if (!context.mounted) return;
  await _sheet<void>(
    context,
    (ctx) => StatefulBuilder(
      builder: (ctx, setS) => ListenableBuilder(
        listenable: app,
        builder: (ctx, _) => SafeArea(
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 4, 20, 10),
                  child: Text('✉️ @$peer', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                ),
                _Card([
                  _Row(
                    icon: Icons.auto_awesome_rounded,
                    title: 'Chat tools',
                    sub: 'Theme, disappearing messages, entry effect',
                    onTap: () {
                      Navigator.pop(ctx);
                      showChatTools(context, app, room.id);
                    },
                  ),
                  _Row(
                    icon: Icons.person_outline_rounded,
                    title: 'View profile',
                    sub: 'Level, badges and details',
                    onTap: () {
                      Navigator.pop(ctx);
                      if (peerId != null) showUserProfileSheet(context, app, peerId);
                    },
                  ),
                  _Row(
                    icon: Icons.card_giftcard_rounded,
                    title: 'Send a gift',
                    sub: 'They also get a credit bonus',
                    onTap: () {
                      Navigator.pop(ctx);
                      onGift?.call();
                    },
                  ),
                  _Row(
                    icon: Icons.payments_outlined,
                    title: 'Send migCredit',
                    onTap: () {
                      Navigator.pop(ctx);
                      Navigator.of(context).push(MaterialPageRoute(builder: (_) => TransferCreditsScreen(app: app, prefillUsername: peer)));
                    },
                  ),
                ]),
                _Card([
                  _Row(
                    icon: Icons.palette_outlined,
                    title: 'Chat appearance',
                    sub: 'Chat style and background',
                    onTap: () {
                      Navigator.pop(ctx);
                      showChatAppearance(context, app);
                    },
                  ),
                  _Row(
                    icon: Icons.translate_rounded,
                    title: 'Auto-translate: ${app.autoTranslate ? 'On' : 'Off'}',
                    sub: 'Messages in other languages show in yours',
                    trailing: _switch(app.autoTranslate, (v) => app.setChatPref('auto', v)),
                    onTap: () => app.setChatPref('auto', !app.autoTranslate),
                  ),
                  _Row(
                    icon: Icons.notes_rounded,
                    title: 'Translate to: ${langName(app)}',
                    onTap: () => _pickLanguage(context, app),
                  ),
                ]),
                _Card([
                  _Row(
                    icon: blocked ? Icons.lock_open_rounded : Icons.block_rounded,
                    title: blocked ? 'Unblock @$peer' : 'Block @$peer',
                    sub: blocked ? 'They can message you again' : "They won't be able to message you",
                    color: blocked ? null : const Color(0xFFE5484D),
                    onTap: () async {
                      if (peerId == null) return;
                      try {
                        if (blocked) {
                          await app.api.delete('/community/blocks/$peerId');
                        } else {
                          await app.api.post('/community/blocks', {'userId': peerId});
                        }
                        blocked = !blocked;
                        app.showToast(blocked ? 'Blocked @$peer' : 'Unblocked @$peer');
                        setS(() {});
                      } catch (e) {
                        app.showToast(e.toString(), isError: true);
                      }
                    },
                  ),
                  _Row(
                    icon: Icons.close_rounded,
                    title: 'Close chat',
                    sub: 'Your messages stay saved',
                    onTap: () {
                      Navigator.pop(ctx);
                      onExit();
                    },
                  ),
                ]),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
