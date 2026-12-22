import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/app_state.dart';

/// "Verify with WhatsApp" on Edit profile. Stays empty until the server has the gateway set up.
class WhatsappVerify extends StatefulWidget {
  final AppState app;
  const WhatsappVerify({super.key, required this.app});

  @override
  State<WhatsappVerify> createState() => _WhatsappVerifyState();
}

class _WhatsappVerifyState extends State<WhatsappVerify> {
  final _phone = TextEditingController();
  Map<String, dynamic>? _status;
  Timer? _timer;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final s = await widget.app.api.get('/whatsapp/status');
      if (!mounted) return;
      if (s['verified'] == true && _timer != null) {
        _timer!.cancel();
        _timer = null;
        widget.app.showToast('Phone verified');
      }
      setState(() => _status = s);
    } catch (_) {}
  }

  Future<void> _start() async {
    setState(() => _busy = true);
    try {
      final r = await widget.app.api.post('/whatsapp/start', {'phone': _phone.text.trim()});
      if (!await launchUrl(Uri.parse(r['link'] as String), mode: LaunchMode.externalApplication)) {
        widget.app.showToast('Could not open WhatsApp', isError: true);
      }
      _timer?.cancel();
      _timer = Timer.periodic(const Duration(seconds: 3), (t) {
        if (t.tick > 200) t.cancel(); // the code expires after 10 minutes
        _load();
      });
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final s = _status;
    if (s == null || s['enabled'] != true) return const SizedBox.shrink();
    if (s['verified'] == true) {
      return const Padding(padding: EdgeInsets.only(bottom: 12), child: Text('✅ Phone verified'));
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if ((s['phone'] as String? ?? '').isEmpty)
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Phone number', hintText: '+97798XXXXXXXX'),
            ),
          OutlinedButton(onPressed: _busy ? null : _start, child: const Text('Verify with WhatsApp')),
        ],
      ),
    );
  }
}
