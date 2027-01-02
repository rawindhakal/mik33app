import '../widgets/leave_room_dialog.dart';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/user_profile_sheet.dart';

/// 4th Primary Pill Tab — Chats: Active Open Chatrooms, Open Direct Chats & Quick Message Friends.
class ChatsScreen extends StatefulWidget {
  final AppState app;
  const ChatsScreen({super.key, required this.app});

  @override
  State<ChatsScreen> createState() => _ChatsScreenState();
}

class _ChatsScreenState extends State<ChatsScreen> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final term = _query.trim().toLowerCase();

    final openList = widget.app.openChats.values
        .where((s) => term.isEmpty || s.room.name.toLowerCase().contains(term))
        .toList();
    int recent(OpenChatSession a, OpenChatSession b) => b.lastActivity.compareTo(a.lastActivity);
    final openRooms = openList.where((s) => !s.room.isDm).toList()..sort(recent);
    final openDms = openList.where((s) => s.room.isDm).toList()..sort(recent);
    // Friends you chatted with most recently come first.
    final lastDm = <int, DateTime>{
      for (final s in widget.app.openChats.values)
        if (s.room.isDm && s.room.peerId != null) s.room.peerId!: s.lastActivity,
    };
    final friends = widget.app.friends
        .where((f) => term.isEmpty || f.username.toLowerCase().contains(term))
        .toList()
      ..sort((a, b) => (lastDm[b.id] ?? DateTime.fromMillisecondsSinceEpoch(0)).compareTo(lastDm[a.id] ?? DateTime.fromMillisecondsSinceEpoch(0)));

    final favRooms = widget.app.rooms
        .where((r) => widget.app.favRoomIds.contains(r.id) && !r.isDm && (term.isEmpty || r.name.toLowerCase().contains(term)))
        .toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 6, 14, 30),
      children: [
        // Search pill
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: BoxDecoration(
            color: pal.card,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: pal.border),
          ),
          child: TextField(
            onChanged: (v) => setState(() => _query = v),
            style: TextStyle(color: pal.ink, fontSize: 14),
            decoration: InputDecoration(
              icon: Icon(Icons.search_rounded, color: pal.muted, size: 20),
              hintText: 'Search open rooms and direct chats…',
              hintStyle: TextStyle(color: pal.muted, fontSize: 14),
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              filled: false,
            ),
          ),
        ),
        const SizedBox(height: 14),

        if (favRooms.isNotEmpty) ...[
          Text('★ Favourite Rooms ${favRooms.length}', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
          const SizedBox(height: 8),
          Container(
            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: pal.border)),
            child: Column(
              children: [
                for (int i = 0; i < favRooms.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: pal.border),
                  ListTile(
                    onTap: () => widget.app.openRoom(favRooms[i]),
                    leading: Container(
                      width: 44,
                      height: 44,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(14)),
                      child: Text(favRooms[i].icon.isEmpty ? '💬' : favRooms[i].icon, style: const TextStyle(fontSize: 22)),
                    ),
                    title: Text(favRooms[i].name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                    subtitle: Text(widget.app.openChats.containsKey(favRooms[i].id) ? '● Open — tap to jump in' : 'Tap to join', style: TextStyle(color: pal.muted, fontSize: 12.5)),
                    trailing: const Icon(Icons.star_rounded, color: Color(0xFFF59E0B)),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 14),
        ],

        // Active Chatrooms
        Row(
          children: [
            Expanded(
              child: Text('Active Chatrooms ${openRooms.length}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
            ),
            GestureDetector(
              onTap: () => widget.app.selectBottomTab(2),
              child: Text('Browse rooms ›', style: TextStyle(color: acc.primary, fontWeight: FontWeight.w800, fontSize: 13)),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Container(
          decoration: BoxDecoration(
            color: pal.card,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: pal.border),
          ),
          child: openRooms.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(22),
                  child: Center(
                    child: Text(
                      'No open chatrooms yet — join any room from Chatrooms!\nTip: Open 2+ rooms and swipe left/right to switch.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: pal.muted, fontSize: 13, height: 1.45),
                    ),
                  ),
                )
              : Column(
                  children: [
                    for (int i = 0; i < openRooms.length; i++) ...[
                      if (i > 0) Divider(height: 1, color: pal.border),
                      ListTile(
                        onTap: () => widget.app.switchToChat(openRooms[i].room.id),
                        leading: Container(
                          width: 44,
                          height: 44,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: acc.soft,
                            borderRadius: BorderRadius.circular(13),
                          ),
                          child: Text(openRooms[i].room.icon, style: const TextStyle(fontSize: 22)),
                        ),
                        title: Row(
                          children: [
                            Expanded(
                              child: Text(
                                openRooms[i].room.name,
                                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: pal.ink),
                              ),
                            ),
                            if (openRooms[i].unread > 0)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(color: const Color(0xFFEF4444), borderRadius: BorderRadius.circular(999)),
                                child: Text('${openRooms[i].unread}', style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w900)),
                              )
                            else
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(color: const Color(0x2222C55E), borderRadius: BorderRadius.circular(999)),
                                child: const Text('● Open', style: TextStyle(color: Color(0xFF15803D), fontSize: 10.5, fontWeight: FontWeight.w800)),
                              ),
                          ],
                        ),
                        subtitle: Text(
                          '${openRooms[i].liveCount} online · Swipe ⇄ when inside',
                          style: TextStyle(fontSize: 12, color: pal.muted),
                        ),
                        trailing: TextButton(
                          onPressed: () => confirmLeaveRoom(context, widget.app, openRooms[i].room.id),
                          style: TextButton.styleFrom(
                            backgroundColor: pal.raised,
                            foregroundColor: pal.ink,
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            minimumSize: Size.zero,
                          ),
                          child: const Text('Leave', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                        ),
                      ),
                    ],
                  ],
                ),
        ),

        if (openDms.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text('Open Direct Chats (${openDms.length})', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: pal.ink)),
          const SizedBox(height: 8),
          Container(
            decoration: BoxDecoration(
              color: pal.card,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: pal.border),
            ),
            child: Column(
              children: [
                for (int i = 0; i < openDms.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: pal.border),
                  ListTile(
                    onTap: () => widget.app.switchToChat(openDms[i].room.id),
                    leading: CircleAvatar(
                      backgroundColor: acc.soft,
                      child: const Text('✉️', style: TextStyle(fontSize: 18)),
                    ),
                    title: Text('@${openDms[i].room.name.replaceFirst(RegExp(r'^@'), '')}', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink)),
                    subtitle: Text('Direct message', style: TextStyle(fontSize: 12, color: pal.muted)),
                    trailing: IconButton(
                      icon: Icon(Icons.close_rounded, color: pal.muted, size: 18),
                      onPressed: () => confirmLeaveRoom(context, widget.app, openDms[i].room.id),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],

        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(
              child: Text('Quick Message Friends', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: pal.ink)),
            ),
            GestureDetector(
              onTap: () => widget.app.selectBottomTab(1),
              child: Text('All friends ›', style: TextStyle(color: acc.primary, fontWeight: FontWeight.w800, fontSize: 13)),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Container(
          decoration: BoxDecoration(
            color: pal.card,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: pal.border),
          ),
          child: friends.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(22),
                  child: Center(child: Text('Follow people — when they follow you back, you can message them here.', style: TextStyle(color: pal.muted))),
                )
              : Column(
                  children: [
                    for (int i = 0; i < friends.take(15).length; i++) ...[
                      if (i > 0) Divider(height: 1, color: pal.border),
                      ListTile(
                        onTap: () => widget.app.openDmWith(friends[i].id),
                        leading: GestureDetector(
                          onTap: () => showUserProfileSheet(context, widget.app, friends[i].id),
                          child: MigAvatar(
                            avatar: friends[i].avatar,
                            name: friends[i].username,
                            size: 42,
                            activeFrame: friends[i].activeFrame,
                            presenceStatus: friends[i].status,
                            isOnline: friends[i].online,
                          ),
                        ),
                        title: Text(
                          friends[i].username,
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 14.5,
                            color: MigColors.usernameColor(userId: friends[i].id, role: friends[i].role),
                          ),
                        ),
                        subtitle: Text(
                          friends[i].statusMessage.isNotEmpty ? friends[i].statusMessage : 'Tap to message',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12.5, color: pal.muted),
                        ),
                        trailing: Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(color: acc.soft, shape: BoxShape.circle),
                          child: Icon(Icons.chat_bubble_outline_rounded, size: 17, color: acc.dark),
                        ),
                      ),
                    ],
                  ],
                ),
        ),
      ],
    );
  }
}
