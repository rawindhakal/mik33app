import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'leave_room_dialog.dart';

/// The open chats, one tap away from any panel. Empty when no chat is open.
class ChatStrip extends StatelessWidget {
  final AppState app;
  const ChatStrip({super.key, required this.app});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: app,
      builder: (context, _) {
        final chats = app.openChats.values.toList();
        if (chats.isEmpty) return const SizedBox.shrink();
        final pal = MigPalette.of(context);
        return SizedBox(
          height: 46,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            children: [
              for (final sess in chats)
                Padding(
                  padding: const EdgeInsets.only(right: 5),
                  child: InputChip(
                    backgroundColor: pal.card,
                    side: BorderSide(color: pal.border),
                    shape: const StadiumBorder(),
                    avatar: Text(sess.room.isDm ? '✉️' : sess.room.icon, style: const TextStyle(fontSize: 13)),
                    label: Text(
                      (sess.room.isDm ? '@${sess.room.name.replaceFirst(RegExp(r'^@'), '')}' : sess.room.name) +
                          (sess.unread > 0 ? '  ${sess.unread}' : ''),
                      style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: sess.unread > 0 ? const Color(0xFFEF4444) : pal.ink),
                    ),
                    onPressed: () {
                      final id = sess.room.id;
                      Navigator.of(context).popUntil((r) => r.isFirst);
                      app.switchToChat(id);
                    },
                    onDeleted: () => confirmLeaveRoom(context, app, sess.room.id),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

/// A screen body with the open chats above it, right under the app bar.
Widget withChatStrip(AppState app, Widget body) => Column(children: [ChatStrip(app: app), Expanded(child: body)]);
