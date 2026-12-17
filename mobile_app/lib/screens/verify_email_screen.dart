import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/api_service.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';

/// Shown to accounts that have not confirmed their email yet (compulsory verification).
class VerifyEmailScreen extends StatefulWidget {
  final AppState app;
  const VerifyEmailScreen({super.key, required this.app});
  @override
  State<VerifyEmailScreen> createState() => _VerifyEmailScreenState();
}

class _VerifyEmailScreenState extends State<VerifyEmailScreen> {
  final _codeCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _focus = FocusNode();
  late String _email = widget.app.me?.email ?? '';
  int _step = 0; // 0 intro, 1 code, 2 change email
  bool _busy = false;
  String _err = '';
  int _left = 0;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _codeCtrl.dispose();
    _emailCtrl.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _startTimer(int secs) {
    _timer?.cancel();
    _left = secs;
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return t.cancel();
      setState(() => _left = _left > 0 ? _left - 1 : 0);
      if (_left == 0) t.cancel();
    });
  }

  Future<void> _send(String addr) async {
    setState(() {
      _busy = true;
      _err = '';
    });
    try {
      final r = await widget.app.api.post('/auth/email/send', {'email': addr});
      _email = (r['email'] ?? addr).toString();
      _codeCtrl.clear();
      _startTimer((r['resendIn'] as num?)?.toInt() ?? 60);
      if (!mounted) return;
      setState(() {
        _step = 1;
        _busy = false;
      });
      Future.delayed(const Duration(milliseconds: 300), () => mounted ? _focus.requestFocus() : null);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _err = e.message;
        });
      }
    }
  }

  Future<void> _confirm() async {
    if (_codeCtrl.text.length != 6 || _busy) return;
    setState(() {
      _busy = true;
      _err = '';
    });
    try {
      await widget.app.api.post('/auth/email/confirm', {'email': _email, 'code': _codeCtrl.text});
      await widget.app.emailVerified(_email);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _err = e.message;
          _codeCtrl.clear();
        });
      }
    }
  }

  Widget _boxes() {
    final code = _codeCtrl.text;
    return GestureDetector(
      onTap: () => _focus.requestFocus(),
      child: Stack(alignment: Alignment.center, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          for (var i = 0; i < 6; i++)
            AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              width: 44,
              height: 54,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: i < code.length ? const Color(0xFFF0FDF4) : const Color(0xFFF3F9FC),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: i < code.length ? const Color(0xFF22C55E) : (i == code.length && _focus.hasFocus ? MigColors.brand : const Color(0xFFCFE0EA)),
                  width: 2,
                ),
              ),
              child: Text(i < code.length ? code[i] : '', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: Color(0xFF0C4D66))),
            ),
        ]),
        Positioned.fill(
          child: Opacity(
            opacity: 0.02,
            child: TextField(
              controller: _codeCtrl,
              focusNode: _focus,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
              showCursor: false,
              enableInteractiveSelection: false,
              style: const TextStyle(color: Colors.transparent),
              decoration: const InputDecoration(border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, filled: false),
              onChanged: (v) {
                setState(() {});
                if (v.length == 6) _confirm();
              },
            ),
          ),
        ),
      ]),
    );
  }

  List<Widget> _body() {
    const sub = TextStyle(fontSize: 14, color: Color(0xFF5A7182), height: 1.45);
    const title = TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: Color(0xFF0A5E9A));
    final err = SizedBox(
      height: 26,
      child: Center(child: Text(_err, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFFDC2626), fontSize: 13))),
    );
    if (_step == 2) {
      return [
        const Text('Which email should we use?', textAlign: TextAlign.center, style: title),
        const SizedBox(height: 14),
        TextField(
          controller: _emailCtrl,
          keyboardType: TextInputType.emailAddress,
          decoration: const InputDecoration(prefixIcon: Icon(Icons.mail_outline_rounded), hintText: 'you@example.com'),
        ),
        err,
        MigGlossyButton(label: 'Send code', loading: _busy, onPressed: () => _send(_emailCtrl.text.trim().toLowerCase())),
        TextButton(onPressed: () => setState(() => _step = 0), child: const Text('Back')),
      ];
    }
    if (_step == 1) {
      return [
        const Text('Enter the code', textAlign: TextAlign.center, style: title),
        const SizedBox(height: 6),
        Text('We sent a 6-digit code to\n$_email', textAlign: TextAlign.center, style: sub),
        const SizedBox(height: 18),
        _boxes(),
        err,
        MigGlossyButton(label: 'Verify', loading: _busy, onPressed: _confirm),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          TextButton(onPressed: _left > 0 || _busy ? null : () => _send(_email), child: Text(_left > 0 ? 'Resend in ${_left}s' : 'Resend code')),
          TextButton(
            onPressed: () => setState(() {
              _emailCtrl.text = _email;
              _err = '';
              _step = 2;
            }),
            child: const Text('Change email'),
          ),
        ]),
        const Text('Check your spam folder too.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: Color(0xFF8A9BB0))),
      ];
    }
    return [
      const Text('Verify your email', textAlign: TextAlign.center, style: title),
      const SizedBox(height: 8),
      const Text("To keep your account safe, please confirm your email. We'll send a 6-digit code to:", textAlign: TextAlign.center, style: sub),
      const SizedBox(height: 12),
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        decoration: BoxDecoration(color: const Color(0xFFF0F8FF), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFB9DCF7), width: 1.5)),
        child: Text('✉️  $_email', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
      ),
      err,
      MigGlossyButton(label: 'Send code', loading: _busy, onPressed: () => _send(_email)),
      TextButton(
        onPressed: () => setState(() {
          _emailCtrl.text = _email;
          _err = '';
          _step = 2;
        }),
        child: const Text('Use a different email'),
      ),
      TextButton(
        onPressed: () => widget.app.logout(),
        child: const Text('Log out', style: TextStyle(color: Color(0xFF94A3B8))),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF09B4F3), Color(0xFF0A86D6), Color(0xFF3A6FE0)])),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(18),
              child: Container(
                constraints: const BoxConstraints(maxWidth: 400),
                padding: const EdgeInsets.fromLTRB(22, 24, 22, 14),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), boxShadow: const [BoxShadow(color: Color(0x59042A5A), blurRadius: 40, offset: Offset(0, 16))]),
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Center(child: Image.asset('assets/images/mig33_logo.png', width: 110, errorBuilder: (_, _, _) => const SizedBox(height: 40))),
                  const SizedBox(height: 10),
                  ..._body(),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
