import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import 'contact_row.dart';

/// "Find from contacts": who in the phone book is on mig33, and whether others may find you.
Future<void> showFindContactsSheet(BuildContext context, AppState app) => showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: MigPalette.of(context).card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => _FindContacts(app: app),
    );

class _FindContacts extends StatefulWidget {
  final AppState app;
  const _FindContacts({required this.app});

  @override
  State<_FindContacts> createState() => _FindContactsState();
}

class _FindContactsState extends State<_FindContacts> {
  final _phone = TextEditingController();
  Map<String, dynamic> _me = {};
  bool _busy = false;
  String _problem = '';

  @override
  void initState() {
    super.initState();
    _loadMe();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _loadMe() async {
    try {
      final res = await widget.app.api.get('/friends/phone');
      if (mounted) setState(() => _me = Map<String, dynamic>.from(res));
    } catch (_) {}
  }

  Future<void> _addPhone() async {
    try {
      final res = await widget.app.api.post('/friends/phone', {'phone': _phone.text});
      if (mounted) setState(() => _me = Map<String, dynamic>.from(res));
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _setFindable(bool on) async {
    setState(() => _me['findable'] = on);
    try {
      await widget.app.api.patch('/community/settings', {'privacy': {'find_by_phone': on}});
    } catch (e) {
      if (mounted) setState(() => _me['findable'] = !on);
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _load({bool ask = false}) async {
    setState(() => _busy = true);
    await widget.app.loadContactMatches(ask: ask, force: true);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = ask && !widget.app.contactsAllowed ? 'Contacts permission is off. Allow it in your phone’s Settings › Apps › mig33.' : '';
    });
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final acc = MigAccent.of(widget.app.accentKey);
    final phone = (_me['phone'] ?? '').toString();
    final muted = TextStyle(color: pal.muted, fontSize: 12.5);
    final box = BoxDecoration(color: pal.surfaceSoft, borderRadius: BorderRadius.circular(16));

    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * .8),
        child: ListView(shrinkWrap: true, children: [
          Text('Find from contacts', style: TextStyle(color: pal.ink, fontSize: 18, fontWeight: FontWeight.w900)),
          const SizedBox(height: 12),
          if (_me.isNotEmpty && phone.isNotEmpty)
            Container(
              decoration: box,
              child: SwitchListTile(
                value: _me['findable'] == true,
                onChanged: _setFindable,
                activeTrackColor: acc.primary,
                title: Text('Let people find me', style: TextStyle(color: pal.ink, fontSize: 14, fontWeight: FontWeight.w800)),
                subtitle: Text('Those who have $phone in their contacts see my profile', style: muted),
              ),
            )
          else if (_me.isNotEmpty)
            Container(
              decoration: box,
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Want friends to find you?', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                Text('Add your number with the country code. You can then choose to be shown.', style: muted),
                Row(children: [
                  Expanded(child: TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(hintText: '+977 98XXXXXXXX'))),
                  TextButton(onPressed: _addPhone, child: const Text('Add')),
                ]),
              ]),
            ),
          const SizedBox(height: 10),
          if (!widget.app.contactsAllowed) ...[
            // Said before Android asks for the permission.
            Text('mig33 reads the phone numbers in your contacts and compares them with members who allow it. Your contacts are not saved.', style: muted),
            const SizedBox(height: 10),
            FilledButton.icon(
              onPressed: _busy ? null : () => _load(ask: true),
              style: FilledButton.styleFrom(backgroundColor: acc.primary, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 13)),
              icon: const Icon(Icons.contacts_rounded, size: 18),
              label: const Text('Allow contacts', style: TextStyle(fontWeight: FontWeight.w800)),
            ),
          ] else if (_busy)
            const Padding(padding: EdgeInsets.all(18), child: Center(child: CircularProgressIndicator()))
          else if (widget.app.contactMatches.isEmpty)
            Padding(padding: const EdgeInsets.only(top: 6), child: Text('None of your contacts is on mig33 yet, or they have not allowed being found.', style: muted)),
          if (_problem.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_problem, style: muted)),
          for (final u in widget.app.contactMatches) ContactRow(app: widget.app, user: u),
        ]),
      ),
    );
  }
}
