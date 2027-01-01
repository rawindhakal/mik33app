// Reporting, ban appeals, contacting support, and the maintenance / forced update screen.
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/app_state.dart';
import '../core/theme.dart';

const reportReasons = [
  ('spam', 'Spam or fake'),
  ('abuse', 'Harassment or hate'),
  ('adult', 'Adult or explicit content'),
  ('scam', 'Scam or fraud'),
  ('minor_safety', 'A child is at risk'),
  ('other', 'Something else'),
];

/// Report a story, private chat, event or profile.
Future<void> reportThing(BuildContext context, AppState app, String kind, int id, String title) async {
  final pal = MigPalette.of(context);
  final reason = await showModalBottomSheet<String>(
    context: context,
    backgroundColor: pal.card,
    isScrollControlled: true,
    builder: (ctx) => SafeArea(
      child: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const SizedBox(height: 14),
          Text(title, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 17)),
          if (kind == 'dm')
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
              child: Text('Their last few messages to you are sent with the report.', textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 12.5)),
            ),
          for (final r in reportReasons)
            ListTile(title: Text(r.$2, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)), onTap: () => Navigator.pop(ctx, r.$1)),
        ]),
      ),
    ),
  );
  if (reason == null) return;
  try {
    await app.api.post('/report', {'kind': kind, 'targetId': id, 'reason': reason});
    app.showToast('Reported. Our team will check it.');
  } catch (e) {
    app.showToast(e.toString(), isError: true);
  }
}

/// A banned person explains why the ban was a mistake.
Future<void> showAppealDialog(BuildContext context, AppState app, String login, String password) async {
  final text = TextEditingController();
  var error = '';
  await showDialog<void>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) => AlertDialog(
        title: const Text('Appeal this ban'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: text, minLines: 4, maxLines: 6, maxLength: 800, decoration: const InputDecoration(hintText: 'Why do you think it was a mistake?')),
            if (error.isNotEmpty) Text(error, style: const TextStyle(color: Color(0xFFEF4444))),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              try {
                await app.api.post('/appeal', {'login': login, 'password': password, 'text': text.text});
                if (ctx.mounted) Navigator.pop(ctx);
                app.showToast('Your appeal was sent.');
              } catch (e) {
                if (ctx.mounted) setS(() => error = e.toString());
              }
            },
            child: const Text('Send appeal'),
          ),
        ],
      ),
    ),
  );
}

class SupportScreen extends StatefulWidget {
  final AppState app;
  const SupportScreen({super.key, required this.app});

  @override
  State<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends State<SupportScreen> {
  final _subject = TextEditingController();
  final _body = TextEditingController();
  List<dynamic> _tickets = [];
  bool _loading = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _subject.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await widget.app.api.get('/support');
      _tickets = (r['tickets'] as List?) ?? [];
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<bool> _send(String path, Map<String, dynamic> body) async {
    if (_busy) return false;
    setState(() => _busy = true);
    var ok = false;
    try {
      await widget.app.api.post(path, body);
      ok = true;
      await _load();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = false);
    return ok;
  }

  Future<void> _reply(int id) async {
    final c = TextEditingController();
    final text = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reply'),
        content: TextField(controller: c, autofocus: true, minLines: 2, maxLines: 5, maxLength: 1500),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text), child: const Text('Send')),
        ],
      ),
    );
    if (text != null && text.trim().isNotEmpty) await _send('/support/$id', {'body': text});
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Scaffold(
      backgroundColor: pal.bg,
      appBar: AppBar(title: const Text('Contact support')),
      body: ListView(padding: const EdgeInsets.all(14), children: [
        TextField(controller: _subject, maxLength: 100, decoration: const InputDecoration(labelText: 'Subject')),
        TextField(controller: _body, minLines: 3, maxLines: 6, maxLength: 1500, decoration: const InputDecoration(labelText: 'What happened?')),
        FilledButton(
          onPressed: _busy
              ? null
              : () async {
                  if (await _send('/support', {'subject': _subject.text, 'body': _body.text})) {
                    _subject.clear();
                    _body.clear();
                    widget.app.showToast('Sent to the team.');
                  }
                },
          child: const Text('Send'),
        ),
        const SizedBox(height: 18),
        if (_loading) const Center(child: CircularProgressIndicator()),
        for (final t in _tickets)
          Card(
            color: pal.card,
            child: ExpansionTile(
              title: Text('${t['subject']}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
              subtitle: Text('${t['status']}', style: TextStyle(color: pal.muted)),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
              expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final m in (t['messages'] as List? ?? []))
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(m['staff'] == true || m['staff'] == 1 ? 'mig33 team' : 'You', style: TextStyle(color: pal.muted, fontSize: 11.5)),
                      Text('${m['body']}', style: TextStyle(color: pal.ink)),
                    ]),
                  ),
                if (t['status'] == 'open') TextButton(onPressed: () => _reply((t['id'] as num).toInt()), child: const Text('Reply')),
              ],
            ),
          ),
      ]),
    );
  }
}

/// Shown instead of the app during maintenance, or when this build is too old to keep using.
class AppBlockedScreen extends StatelessWidget {
  final AppState app;
  const AppBlockedScreen({super.key, required this.app});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final update = app.mustUpdate;
    return Scaffold(
      backgroundColor: pal.bg,
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(update ? Icons.system_update_rounded : Icons.build_circle_outlined, size: 64, color: pal.muted),
            const SizedBox(height: 16),
            Text(update ? 'Update needed' : 'Back soon', style: TextStyle(color: pal.ink, fontSize: 23, fontWeight: FontWeight.w900)),
            const SizedBox(height: 8),
            Text(
              update ? 'This version of mig33 is too old. Install the new one to continue.' : app.maintenanceMessage ?? '',
              textAlign: TextAlign.center,
              style: TextStyle(color: pal.muted, height: 1.4),
            ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: update
                  ? () => launchUrl(Uri.parse('${app.api.baseUrl}/api/releases/download/latest'), mode: LaunchMode.externalApplication)
                  : app.checkAppStatus,
              child: Text(update ? 'Update now' : 'Try again'),
            ),
          ]),
        ),
      ),
    );
  }
}
