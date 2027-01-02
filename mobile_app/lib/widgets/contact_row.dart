import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'mig_widgets.dart';
import 'user_profile_sheet.dart';

/// One member from the phone book: their profile, the name saved in contacts, and Follow.
class ContactRow extends StatelessWidget {
  final AppState app;
  final Map<String, dynamic> user;
  const ContactRow({super.key, required this.app, required this.user});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final relation = (user['relation'] ?? 'none').toString();
    final muted = TextStyle(color: pal.muted, fontSize: 12.5);
    return ListTile(
      onTap: () => showUserProfileSheet(context, app, (user['id'] as num).toInt()),
      leading: MigAvatar(avatar: user['avatar'] is Map ? Map<String, dynamic>.from(user['avatar']) : const {}, name: (user['username'] ?? '?').toString(), size: 42),
      title: Text((user['username'] ?? '').toString(), style: TextStyle(color: MigColors.usernameColor(username: '${user['username']}'), fontWeight: FontWeight.w800)),
      subtitle: Text((user['contactName'] ?? '').toString(), style: muted, maxLines: 1, overflow: TextOverflow.ellipsis),
      trailing: relation == 'friend' || relation == 'following'
          ? Text(relation == 'friend' ? 'Friends' : 'Following', style: muted.copyWith(fontWeight: FontWeight.w800))
          : FilledButton(
              style: FilledButton.styleFrom(backgroundColor: const Color(0xFFFF2E63), foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(horizontal: 14), minimumSize: const Size(0, 34)),
              onPressed: () async {
                try {
                  await app.followContact(user);
                } catch (e) {
                  app.showToast(e.toString(), isError: true);
                }
              },
              child: Text(relation == 'follower' ? 'Follow back' : 'Follow'),
            ),
    );
  }
}
