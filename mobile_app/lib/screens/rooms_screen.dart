import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';

class RoomsScreen extends StatefulWidget {
  final AppState app;
  const RoomsScreen({super.key, required this.app});

  @override
  State<RoomsScreen> createState() => _RoomsScreenState();
}

class _RoomsScreenState extends State<RoomsScreen> {
  String _search = '';
  String _cat = 'all';

  static const _cats = ['all', 'general', 'games', 'regional', 'music'];

  void _showCreateRoomDialog() {
    if (!(widget.app.me?.canCreateRoom ?? false)) {
      widget.app.showToast('Reach Level 3 to create a chatroom', isError: true);
      return;
    }
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    String category = 'general';
    bool isPrivate = false;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: const Text('Create Chatroom'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Room name'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  decoration: const InputDecoration(labelText: 'Description'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: category,
                  decoration: const InputDecoration(labelText: 'Category'),
                  items: const [
                    DropdownMenuItem(value: 'general', child: Text('General')),
                    DropdownMenuItem(value: 'games', child: Text('Games')),
                    DropdownMenuItem(value: 'regional', child: Text('Regional')),
                    DropdownMenuItem(value: 'music', child: Text('Music')),
                  ],
                  onChanged: (v) => setS(() => category = v ?? 'general'),
                ),
                if (widget.app.me?.canCreatePrivateRoom ?? false)
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Private invite-only'),
                    value: isPrivate,
                    onChanged: (v) => setS(() => isPrivate = v),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                final name = nameCtrl.text.trim();
                if (name.length < 2) return;
                try {
                  final res = await widget.app.api.post('/rooms', {
                    'name': name,
                    'description': descCtrl.text.trim(),
                    'category': category,
                    'isPrivate': isPrivate,
                  });
                  await widget.app.refreshRooms();
                  if (ctx.mounted) Navigator.pop(ctx);
                  if (res['room'] is Map) {
                    final created = widget.app.rooms.where((r) => r.id == res['room']['id']).firstOrNull;
                    if (created != null) widget.app.openRoom(created);
                  }
                } catch (e) {
                  widget.app.showToast(e.toString(), isError: true);
                }
              },
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final q = _search.trim().toLowerCase();
    final list = widget.app.rooms.where((r) {
      if (r.isDm) return false;
      if (_cat != 'all' && r.category != _cat) return false;
      if (q.isNotEmpty && !r.name.toLowerCase().contains(q) && !r.description.toLowerCase().contains(q)) {
        return false;
      }
      return true;
    }).toList();

    return Container(
      color: pal.bg,
      child: Column(
        children: [
          Container(
            color: pal.card,
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        onChanged: (v) => setState(() => _search = v),
                        decoration: const InputDecoration(
                          hintText: 'Search chatrooms...',
                          isDense: true,
                          prefixIcon: Icon(Icons.search_rounded, size: 20),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    MigGlossyButton(
                      label: 'New',
                      icon: Icons.add_rounded,
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      onPressed: _showCreateRoomDialog,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: _cats.map((c) {
                      final active = _cat == c;
                      return Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ChoiceChip(
                          selected: active,
                          showCheckmark: false,
                          visualDensity: VisualDensity.compact,
                          selectedColor: MigColors.brand,
                          backgroundColor: pal.raised,
                          label: Text(
                            c[0].toUpperCase() + c.substring(1),
                            style: TextStyle(
                              color: active ? Colors.white : pal.ink,
                              fontWeight: FontWeight.w700,
                              fontSize: 12,
                            ),
                          ),
                          onSelected: (_) => setState(() => _cat = c),
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: pal.border),
          Expanded(
            child: RefreshIndicator(
              onRefresh: widget.app.refreshRooms,
              child: ListView.separated(
                itemCount: list.length,
                separatorBuilder: (_, _) => Divider(height: 1, color: pal.border),
                itemBuilder: (_, i) {
                  final r = list[i];
                  final joined = widget.app.openChats.containsKey(r.id);
                  return Material(
                    color: pal.card,
                    child: ListTile(
                      leading: Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(
                          color: pal.raised,
                          borderRadius: BorderRadius.circular(11),
                          border: Border.all(color: pal.border),
                        ),
                        alignment: Alignment.center,
                        child: Text(r.icon, style: const TextStyle(fontSize: 22)),
                      ),
                      title: Row(
                        children: [
                          Expanded(
                            child: Text(
                              r.name,
                              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: pal.ink),
                            ),
                          ),
                          if (r.isLocked) Icon(Icons.lock_rounded, size: 15, color: pal.muted),
                        ],
                      ),
                      subtitle: Text(
                        r.description.isNotEmpty ? r.description : 'Public chatroom',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 12, color: pal.muted),
                      ),
                      trailing: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                        decoration: BoxDecoration(
                          color: joined ? MigColors.online : pal.raised,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: joined ? MigColors.online : pal.border),
                        ),
                        child: Text(
                          joined ? 'Open' : '${r.live}/${r.capacity}',
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 12,
                            color: joined ? Colors.white : pal.ink,
                          ),
                        ),
                      ),
                      onTap: () => widget.app.openRoom(r),
                    ),
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}
