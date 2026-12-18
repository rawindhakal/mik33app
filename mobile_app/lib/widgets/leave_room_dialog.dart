import 'package:flutter/material.dart';

import '../core/app_state.dart';
import '../core/theme.dart';

/// The "Leave this room?" confirmation used everywhere a chatroom is left or closed.
/// Returns true after the room was closed.
Future<bool> confirmLeaveRoom(BuildContext context, AppState app, int roomId) async {
  final sess = app.openChats[roomId];
  final isDm = sess?.room.isDm ?? false;
  final name = sess?.room.name ?? 'this room';
  final pal = MigPalette.of(context);
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => Dialog(
      backgroundColor: pal.card,
      insetPadding: const EdgeInsets.symmetric(horizontal: 28),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(22, 26, 22, 18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 62,
              height: 62,
              decoration: BoxDecoration(color: const Color(0x1FEF4444), borderRadius: BorderRadius.circular(20)),
              child: const Icon(Icons.logout_rounded, color: Color(0xFFDC2626), size: 32),
            ),
            const SizedBox(height: 18),
            Text(isDm ? 'Close chat with $name?' : 'Leave $name?', textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontSize: 21, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            Text(
              isDm ? 'The chat tab will close. Your messages are kept, and you can open it again from Chats.' : 'You will leave the room. You can join it again from Chatrooms.',
              textAlign: TextAlign.center,
              style: TextStyle(color: pal.muted, fontSize: 16, height: 1.4),
            ),
            const SizedBox(height: 22),
            Row(
              children: [
                Expanded(
                  child: TextButton(
                    onPressed: () => Navigator.pop(ctx, false),
                    style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 16), foregroundColor: pal.ink),
                    child: const Text('Cancel', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: FilledButton(
                    onPressed: () => Navigator.pop(ctx, true),
                    style: FilledButton.styleFrom(backgroundColor: const Color(0xFFDC2626), foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 16), shape: const StadiumBorder()),
                    child: Text(isDm ? 'Close' : 'Leave', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
  if (ok == true) {
    app.closeRoom(roomId);
    return true;
  }
  return false;
}
