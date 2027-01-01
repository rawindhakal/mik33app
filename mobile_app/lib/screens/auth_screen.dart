import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/api_service.dart';
import '../core/app_state.dart';
import '../core/countries.dart';
import '../core/theme.dart';
import '../core/version.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/safety_sheets.dart';

enum _V { login, reg1, reg2, reg3, forgot1, forgot2, done }

class AuthScreen extends StatefulWidget {
  final AppState app;
  const AuthScreen({super.key, required this.app});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> with TickerProviderStateMixin {
  _V _v = _V.login;
  int _dir = 1;
  bool _busy = false;
  bool _obscure = true;
  bool _remember = true;
  String _error = '';

  // server config
  bool _emailVerification = false;
  bool _requirePhone = true;
  int _minAge = 13;
  int _otpMinutes = 10;

  // sign-up data
  final _loginCtrl = TextEditingController();
  final _userCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _refCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _otpFocus = FocusNode();
  DateTime? _dob;
  MigCountry? _country;
  MigCountry? _dialCountry;
  bool _dialTouched = false;
  String _gender = '';
  String? _detectedHow;
  String _userHint = ''; // '', 'free', 'taken', ...
  bool _userChecking = false;
  Timer? _userDebounce;

  // verify / reset
  String _pendingEmail = '';
  String _resetEmail = '';
  DateTime _resendAt = DateTime.now();
  Timer? _tick;
  int _left = 0;
  Map<String, dynamic>? _doneSession;

  late final AnimationController _shake = AnimationController(vsync: this, duration: const Duration(milliseconds: 420));

  @override
  void initState() {
    super.initState();
    _loadConfig();
    _detect();
  }

  @override
  void dispose() {
    for (final c in [_loginCtrl, _userCtrl, _emailCtrl, _passCtrl, _phoneCtrl, _refCtrl, _otpCtrl]) {
      c.dispose();
    }
    _otpFocus.dispose();
    _shake.dispose();
    _tick?.cancel();
    _userDebounce?.cancel();
    super.dispose();
  }

  Future<void> _loadConfig() async {
    try {
      final c = await widget.app.api.get('/auth/config');
      if (!mounted) return;
      setState(() {
        _emailVerification = c['emailVerification'] == true;
        _requirePhone = c['requirePhone'] != false;
        _minAge = (c['minAge'] as num?)?.toInt() ?? 13;
        _otpMinutes = (c['otpMinutes'] as num?)?.toInt() ?? 10;
      });
    } catch (_) {}
  }

  Future<void> _detect() async {
    String? cc;
    String how = '';
    try {
      final g = await widget.app.api.get('/auth/geo');
      cc = (g['country'] ?? '').toString();
      if (cc.isNotEmpty) how = 'location';
    } catch (_) {}
    if (cc == null || cc.isEmpty) {
      cc = WidgetsBinding.instance.platformDispatcher.locale.countryCode;
      if (cc != null && cc.isNotEmpty) how = 'phone settings';
    }
    final c = migCountryByCode(cc);
    if (c != null && mounted && _country == null) {
      setState(() {
        _country = c;
        _detectedHow = how;
        if (!_dialTouched && c.dial.isNotEmpty) _dialCountry = c;
      });
    }
  }

  // ---- helpers --------------------------------------------------------------
  void _go(_V v, {int dir = 1}) {
    FocusScope.of(context).unfocus();
    _tick?.cancel();
    setState(() {
      _dir = dir;
      _v = v;
      _error = '';
    });
  }

  void _fail(String m) {
    setState(() => _error = m);
    _shake.forward(from: 0);
    HapticFeedback.lightImpact();
  }

  String _msg(Object e) => e is ApiException ? e.message : e.toString().replaceFirst('Exception: ', '');

  void _startResend(int seconds) {
    _resendAt = DateTime.now().add(Duration(seconds: seconds));
    _tick?.cancel();
    void upd() {
      final l = _resendAt.difference(DateTime.now()).inSeconds + 1;
      if (!mounted) return;
      setState(() => _left = l > 0 ? l : 0);
      if (l <= 0) _tick?.cancel();
    }

    upd();
    _tick = Timer.periodic(const Duration(milliseconds: 500), (_) => upd());
  }

  int _strength(String pw) {
    var n = 0;
    if (pw.length >= 8) n++;
    if (pw.length >= 12) n++;
    if (RegExp(r'[A-Z]').hasMatch(pw) && RegExp(r'[a-z]').hasMatch(pw)) n++;
    if (RegExp(r'\d').hasMatch(pw) && RegExp(r'[^A-Za-z0-9]').hasMatch(pw)) n++;
    if (pw.length < 8 || !RegExp(r'[A-Za-z]').hasMatch(pw) || !RegExp(r'\d').hasMatch(pw)) n = math.min(n, 1);
    return n;
  }

  static const _strLabel = ['Too weak', 'Weak', 'Okay', 'Good', 'Strong'];
  static const _strColor = [Color(0xFFEF4444), Color(0xFFF97316), Color(0xFFEAB308), Color(0xFF22C55E), Color(0xFF16A34A)];

  // ---- actions ---------------------------------------------------------------
  Future<void> _login() async {
    if (_loginCtrl.text.trim().isEmpty || _passCtrl.text.isEmpty) return _fail('Enter your username/email and password');
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await widget.app.login(_loginCtrl.text.trim().toLowerCase(), _passCtrl.text, remember: _remember);
    } catch (e) {
      if (mounted) _fail(_msg(e));
      if (mounted && e is ApiException && e.code == 'BANNED') {
        showAppealDialog(context, widget.app, _loginCtrl.text.trim().toLowerCase(), _passCtrl.text);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _next1() {
    final u = _userCtrl.text.trim().toLowerCase();
    final em = _emailCtrl.text.trim().toLowerCase();
    final pw = _passCtrl.text;
    if (!RegExp(r'^[a-z0-9_]{6,20}$').hasMatch(u)) return _fail('Username must be lowercase, 6–20 characters (a–z, 0–9, _)');
    if (_userHint == 'taken' || _userHint == 'reserved' || _userHint == 'invalid') {
      return _fail(_userHint == 'taken' ? 'That username is taken' : 'Choose a different username');
    }
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$').hasMatch(em)) return _fail('Enter a valid email address');
    if (pw.length < 8 || !RegExp(r'[A-Za-z]').hasMatch(pw) || !RegExp(r'\d').hasMatch(pw)) {
      return _fail('Password needs 8+ characters with a letter and a number');
    }
    if (pw.toLowerCase().contains(u)) return _fail('Password must not contain your username');
    _go(_V.reg2);
  }

  Future<void> _submitReg() async {
    final minDob = DateTime(DateTime.now().year - _minAge, DateTime.now().month, DateTime.now().day);
    if (_dob == null) return _fail('Enter your date of birth');
    if (_dob!.isAfter(minDob)) return _fail('You must be at least $_minAge years old to join');
    if (_country == null) return _fail('Please choose your country');
    final phone = _phoneCtrl.text.replaceAll(RegExp(r'\D'), '');
    if (_requirePhone && phone.isEmpty) return _fail('Enter your phone number');
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final d = _dob!;
      final res = await widget.app.register({
        'username': _userCtrl.text.trim().toLowerCase(),
        'email': _emailCtrl.text.trim().toLowerCase(),
        'password': _passCtrl.text,
        'dob': '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}',
        'country': _country!.code,
        'gender': _gender,
        'phoneCode': (_dialCountry ?? _country)!.dial,
        'phone': phone,
        'ref': _refCtrl.text.trim(),
      });
      if (res['verify'] == true) {
        _pendingEmail = (res['email'] ?? _emailCtrl.text).toString();
        _otpCtrl.clear();
        _startResend((res['resendIn'] as num?)?.toInt() ?? 60);
        _go(_V.reg3);
        Future.delayed(const Duration(milliseconds: 350), () => mounted ? _otpFocus.requestFocus() : null);
      } else {
        await _welcome(res);
      }
    } catch (e) {
      if (mounted) _fail(_msg(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    if (_busy || _otpCtrl.text.length != 6) return;
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final res = await widget.app.verifyRegistration(_pendingEmail, _otpCtrl.text);
      await _welcome(res);
    } catch (e) {
      if (mounted) {
        _otpCtrl.clear();
        _fail(_msg(e));
        _otpFocus.requestFocus();
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _welcome(Map<String, dynamic> session) async {
    _doneSession = session;
    _go(_V.done);
    HapticFeedback.mediumImpact();
    await Future.delayed(const Duration(milliseconds: 1900));
    if (mounted && _doneSession != null) await widget.app.finishSession(_doneSession!);
  }

  Future<void> _resend({required bool reset}) async {
    if (_left > 0) return;
    try {
      final r = await widget.app.api.post('/auth/resend', {'email': reset ? _resetEmail : _pendingEmail, 'purpose': reset ? 'reset' : 'register'});
      _startResend((r['resendIn'] as num?)?.toInt() ?? 60);
      widget.app.showToast('A new code is on its way ✉️');
    } catch (e) {
      if (e is ApiException && e.retryAfter > 0) _startResend(e.retryAfter);
      _fail(_msg(e));
    }
  }

  Future<void> _sendForgot() async {
    final em = _emailCtrl.text.trim().toLowerCase();
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$').hasMatch(em)) return _fail('Enter a valid email address');
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      final r = await widget.app.api.post('/auth/forgot', {'email': em});
      _resetEmail = em;
      _otpCtrl.clear();
      _passCtrl.clear();
      _startResend((r['resendIn'] as num?)?.toInt() ?? 60);
      _go(_V.forgot2);
    } catch (e) {
      if (mounted) _fail(_msg(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _doReset() async {
    if (_otpCtrl.text.length != 6) return _fail('Enter the 6-digit code');
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      await widget.app.api.post('/auth/reset', {'email': _resetEmail, 'code': _otpCtrl.text, 'password': _passCtrl.text});
      widget.app.showToast('Password updated — log in with your new password ✅');
      _passCtrl.clear();
      _loginCtrl.text = _resetEmail;
      _go(_V.login, dir: -1);
    } catch (e) {
      if (mounted) _fail(_msg(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _checkUsername(String raw) {
    final lower = raw.toLowerCase().replaceAll(RegExp(r'[^a-z0-9_]'), '');
    if (lower != raw) {
      _userCtrl.value = TextEditingValue(text: lower, selection: TextSelection.collapsed(offset: lower.length));
    }
    _userDebounce?.cancel();
    setState(() => _userHint = '');
    if (lower.length < 6) return;
    setState(() => _userChecking = true);
    _userDebounce = Timer(const Duration(milliseconds: 380), () async {
      try {
        final d = await widget.app.api.get('/auth/check?username=${Uri.encodeQueryComponent(lower)}');
        if (!mounted || _userCtrl.text != lower) return;
        setState(() {
          _userHint = (d['username'] ?? '').toString();
          _userChecking = false;
        });
      } catch (_) {
        if (mounted) setState(() => _userChecking = false);
      }
    });
  }

  // ---- UI pieces --------------------------------------------------------------
  InputDecoration _deco(String label, IconData icon, {Widget? suffix}) => InputDecoration(
        labelText: label,
        prefixIcon: Icon(icon),
        suffixIcon: suffix,
      );

  Widget _pwField(String label, {TextInputAction action = TextInputAction.done, VoidCallback? onSubmit, ValueChanged<String>? onChanged}) {
    return TextField(
      controller: _passCtrl,
      obscureText: _obscure,
      textInputAction: action,
      onSubmitted: (_) => onSubmit?.call(),
      onChanged: onChanged,
      autofillHints: const [AutofillHints.password],
      decoration: _deco(
        label,
        Icons.lock_outline_rounded,
        suffix: IconButton(
          icon: Icon(_obscure ? Icons.visibility_off_rounded : Icons.visibility_rounded),
          onPressed: () => setState(() => _obscure = !_obscure),
        ),
      ),
    );
  }

  Widget _meter() {
    final pw = _passCtrl.text;
    final s = _strength(pw);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: Stack(children: [
            Container(height: 6, color: const Color(0xFFE2EDF4)),
            AnimatedContainer(
              duration: const Duration(milliseconds: 280),
              height: 6,
              width: pw.isEmpty ? 0 : (MediaQuery.of(context).size.width - 90) * (math.max(1, s) / 4),
              color: _strColor[s],
            ),
          ]),
        ),
        if (pw.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              s < 2 ? '${_strLabel[s]} — use 8+ characters with letters and numbers' : _strLabel[s],
              style: TextStyle(fontSize: 12, color: _strColor[s], fontWeight: FontWeight.w600),
            ),
          ),
      ]),
    );
  }

  Widget _stepper() {
    final names = _emailVerification ? ['Account', 'About you', 'Verify'] : ['Account', 'About you'];
    final cur = _v == _V.reg1 ? 1 : _v == _V.reg2 ? 2 : 3;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(
        children: [
          for (var i = 0; i < names.length; i++) ...[
            if (i > 0)
              Expanded(
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 400),
                  height: 3,
                  margin: const EdgeInsets.only(bottom: 18),
                  decoration: BoxDecoration(
                    color: cur > i ? const Color(0xFF22C55E) : const Color(0xFFDBE7EF),
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
              ),
            Column(mainAxisSize: MainAxisSize.min, children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 300),
                width: cur == i + 1 ? 34 : 30,
                height: cur == i + 1 ? 34 : 30,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: cur > i + 1 ? const Color(0xFF22C55E) : cur == i + 1 ? MigColors.brand : const Color(0xFFE2EDF4),
                  boxShadow: cur == i + 1 ? [BoxShadow(color: MigColors.brand.withValues(alpha: 0.35), blurRadius: 0, spreadRadius: 5)] : null,
                ),
                child: cur > i + 1
                    ? const Icon(Icons.check_rounded, color: Colors.white, size: 18)
                    : Text('${i + 1}', style: TextStyle(color: cur == i + 1 ? Colors.white : const Color(0xFF64748B), fontWeight: FontWeight.w800)),
              ),
              const SizedBox(height: 4),
              Text(names[i], style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: cur == i + 1 ? MigColors.brandDark : const Color(0xFF94A3B8))),
            ]),
          ],
        ],
      ),
    );
  }

  Widget _otpBoxes() {
    final code = _otpCtrl.text;
    return GestureDetector(
      onTap: () => _otpFocus.requestFocus(),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              for (var i = 0; i < 6; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  width: 44,
                  height: 54,
                  alignment: Alignment.center,
                  transform: Matrix4.diagonal3Values(i == code.length && _otpFocus.hasFocus ? 1.06 : 1.0, i == code.length && _otpFocus.hasFocus ? 1.06 : 1.0, 1),
                  transformAlignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: i < code.length ? const Color(0xFFF0FDF4) : const Color(0xFFF3F9FC),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: i < code.length ? const Color(0xFF22C55E) : (i == code.length && _otpFocus.hasFocus ? MigColors.brand : const Color(0xFFCFE0EA)),
                      width: 2,
                    ),
                  ),
                  child: Text(i < code.length ? code[i] : '', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: Color(0xFF0C4D66))),
                ),
            ],
          ),
          Positioned.fill(
            child: Opacity(
              opacity: 0.02,
              child: TextField(
                controller: _otpCtrl,
                focusNode: _otpFocus,
                keyboardType: TextInputType.number,
                autofillHints: const [AutofillHints.oneTimeCode],
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                showCursor: false,
                enableInteractiveSelection: false,
                style: const TextStyle(color: Colors.transparent),
                decoration: const InputDecoration(border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, filled: false),
                onChanged: (v) {
                  setState(() {});
                  if (v.length == 6) {
                    if (_v == _V.reg3) _verify();
                  }
                },
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _resendRow({required bool reset}) {
    return Row(mainAxisAlignment: MainAxisAlignment.center, children: [
      TextButton(
        onPressed: _left > 0 ? null : () => _resend(reset: reset),
        child: Text(_left > 0 ? 'Resend in ${_left ~/ 60}:${(_left % 60).toString().padLeft(2, '0')}' : 'Resend code'),
      ),
      const Text('•', style: TextStyle(color: Color(0xFF94A3B8))),
      TextButton(
        onPressed: () => _go(reset ? _V.login : _V.reg1, dir: -1),
        child: Text(reset ? 'Cancel' : 'Change email'),
      ),
    ]);
  }

  Widget _mailBadge(String emoji) => Center(
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: const Duration(milliseconds: 600),
          curve: Curves.elasticOut,
          builder: (_, t, child) => Transform.scale(scale: t, child: child),
          child: Container(
            width: 64,
            height: 64,
            alignment: Alignment.center,
            decoration: const BoxDecoration(shape: BoxShape.circle, gradient: LinearGradient(colors: [Color(0xFFE0F4FD), Color(0xFFC2E8F8)])),
            child: Text(emoji, style: const TextStyle(fontSize: 30)),
          ),
        ),
      );

  Future<void> _pickCountry({required bool dial}) async {
    final list = dial ? migCountries.where((c) => c.dial.isNotEmpty).toList() : migCountries;
    final picked = await showModalBottomSheet<MigCountry>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => _CountrySheet(list: list, dial: dial),
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (dial) {
        _dialCountry = picked;
        _dialTouched = true;
      } else {
        _country = picked;
        _detectedHow = null;
        if (!_dialTouched && picked.dial.isNotEmpty) _dialCountry = picked;
      }
    });
  }

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final last = DateTime(now.year - _minAge, now.month, now.day);
    final d = await showDatePicker(
      context: context,
      initialDate: _dob ?? DateTime(last.year - 5, 1, 1),
      firstDate: DateTime(1900),
      lastDate: last,
      helpText: 'Date of birth',
    );
    if (d != null && mounted) setState(() => _dob = d);
  }

  Widget _pickerTile(IconData icon, String label, String value, VoidCallback onTap, {Widget? trailing}) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: InputDecorator(
        decoration: InputDecoration(labelText: label, prefixIcon: Icon(icon), suffixIcon: trailing ?? const Icon(Icons.keyboard_arrow_down_rounded)),
        child: Text(value.isEmpty ? 'Select' : value, style: TextStyle(fontSize: 15, color: value.isEmpty ? Colors.grey : null)),
      ),
    );
  }

  // ---- views ------------------------------------------------------------------
  Widget _viewLogin() => Column(key: const ValueKey('login'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(
          controller: _loginCtrl,
          textInputAction: TextInputAction.next,
          autocorrect: false,
          autofillHints: const [AutofillHints.username],
          decoration: _deco('Username or email', Icons.person_outline_rounded),
        ),
        const SizedBox(height: 12),
        _pwField('Password', onSubmit: _login),
        const SizedBox(height: 6),
        Row(children: [
          Switch(value: _remember, onChanged: (v) => setState(() => _remember = v), activeThumbColor: Colors.white, activeTrackColor: const Color(0xFF22C55E)),
          const Text('Remember me', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
          const Spacer(),
          TextButton(
            onPressed: () {
              _emailCtrl.text = _loginCtrl.text.contains('@') ? _loginCtrl.text.trim() : _emailCtrl.text;
              _go(_V.forgot1);
            },
            child: const Text('Forgot password?'),
          ),
        ]),
        const SizedBox(height: 8),
        MigGlossyButton(label: 'Log in', loading: _busy, onPressed: _login),
        const SizedBox(height: 8),
        const Text(
          '🔐 Stay signed in on this device for 30 days. Use it only on devices you trust.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 11.5, color: Color(0xFF5A7182)),
        ),
      ]);

  Widget _viewReg1() => Column(key: const ValueKey('r1'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _stepper(),
        Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(
            gradient: const LinearGradient(colors: [Color(0x28F59E0B), Color(0x28FF2E63)]),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: const Color(0x6BF59E0B)),
          ),
          child: const Text('Sign up & get 20,000 FREE coins + daily rewards!',
              textAlign: TextAlign.center, style: TextStyle(color: Color(0xFFB45309), fontSize: 12, fontWeight: FontWeight.w800)),
        ),
        TextField(
          controller: _userCtrl,
          autocorrect: false,
          enableSuggestions: false,
          maxLength: 20,
          textInputAction: TextInputAction.next,
          onChanged: _checkUsername,
          decoration: _deco(
            'Username (lowercase, min 6)',
            Icons.alternate_email_rounded,
            suffix: _userChecking
                ? const Padding(padding: EdgeInsets.all(14), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
                : _userHint.isEmpty
                    ? null
                    : Icon(_userHint == 'free' ? Icons.check_circle_rounded : Icons.cancel_rounded, color: _userHint == 'free' ? const Color(0xFF16A34A) : const Color(0xFFDC2626)),
          ).copyWith(counterText: ''),
        ),
        if (_userHint.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(left: 6, top: 4),
            child: Text(
              {'free': 'Username is available', 'taken': 'That username is taken', 'reserved': 'That username is reserved', 'invalid': 'Use a–z, 0–9 and _ only'}[_userHint] ?? '',
              style: TextStyle(fontSize: 12, color: _userHint == 'free' ? const Color(0xFF16A34A) : const Color(0xFFDC2626)),
            ),
          ),
        const SizedBox(height: 12),
        TextField(
          controller: _emailCtrl,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.email],
          decoration: _deco('Email address', Icons.mail_outline_rounded),
        ),
        const SizedBox(height: 12),
        _pwField('Password (8+ with a number)', onSubmit: _next1, onChanged: (_) => setState(() {})),
        _meter(),
        const SizedBox(height: 16),
        MigGlossyButton(label: 'Continue  →', onPressed: _next1),
      ]);

  Widget _viewReg2() {
    final dialC = _dialCountry ?? _country;
    return Column(key: const ValueKey('r2'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _stepper(),
      _pickerTile(Icons.cake_outlined, 'Date of birth',
          _dob == null ? '' : '${_dob!.day.toString().padLeft(2, '0')}/${_dob!.month.toString().padLeft(2, '0')}/${_dob!.year}', _pickDob,
          trailing: const Icon(Icons.calendar_month_rounded)),
      const SizedBox(height: 12),
      _pickerTile(Icons.public_rounded, 'Country', _country?.label ?? '', () => _pickCountry(dial: false)),
      AnimatedSwitcher(
        duration: const Duration(milliseconds: 300),
        child: Container(
          key: ValueKey('${_country?.code}$_detectedHow'),
          margin: const EdgeInsets.only(top: 8),
          padding: const EdgeInsets.all(9),
          decoration: BoxDecoration(
            color: _detectedHow != null ? const Color(0xFFECFDF5) : const Color(0xFFFFFBEB),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Text(
            _detectedHow != null
                ? '📍 Detected from your $_detectedHow. You can change it now — it is locked once your account is created.'
                : '⚠️ Your country cannot be changed after sign-up.',
            style: TextStyle(fontSize: 11.5, color: _detectedHow != null ? const Color(0xFF047857) : const Color(0xFFB45309)),
          ),
        ),
      ),
      const SizedBox(height: 12),
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => _pickCountry(dial: true),
          child: Container(
            height: 58,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(border: Border.all(color: const Color(0xFFCFE0EA)), borderRadius: BorderRadius.circular(12), color: const Color(0xFFF3F9FC)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Text(dialC == null ? '🌍' : dialC.flag, style: const TextStyle(fontSize: 18)),
              const SizedBox(width: 5),
              Text(dialC == null || dialC.dial.isEmpty ? '+' : '+${dialC.dial}', style: const TextStyle(fontWeight: FontWeight.w700)),
              const Icon(Icons.arrow_drop_down_rounded),
            ]),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: TextField(
            controller: _phoneCtrl,
            keyboardType: TextInputType.phone,
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9 ]')), LengthLimitingTextInputFormatter(16)],
            decoration: _deco(_requirePhone ? 'Phone number' : 'Phone (optional)', Icons.phone_iphone_rounded),
          ),
        ),
      ]),
      const SizedBox(height: 14),
      TextField(
        controller: _refCtrl,
        textCapitalization: TextCapitalization.characters,
        inputFormatters: [LengthLimitingTextInputFormatter(16)],
        decoration: _deco('Invite code (optional) — you both get bonus credits', Icons.handshake_rounded),
      ),
      const SizedBox(height: 14),
      const Text('Gender (optional)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF475569))),
      const SizedBox(height: 6),
      Row(children: [
        for (final g in [['male', '♂ Male'], ['female', '♀ Female'], ['other', '⚧ Other'], ['', 'Skip']])
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 3),
              child: GestureDetector(
                onTap: () => setState(() => _gender = g[0]),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: _gender == g[0] ? MigColors.brand : const Color(0xFFF3F9FC),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: _gender == g[0] ? MigColors.brand : const Color(0xFFCFE0EA), width: 1.5),
                  ),
                  child: Text(g[1], style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: _gender == g[0] ? Colors.white : const Color(0xFF334155))),
                ),
              ),
            ),
          ),
      ]),
      const SizedBox(height: 10),
      const Text('By creating an account you agree to the Terms of Use and Privacy Policy.',
          textAlign: TextAlign.center, style: TextStyle(fontSize: 11.5, color: Color(0xFF5A7182))),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: () => _go(_V.reg1, dir: -1), child: const Text('← Back'))),
        const SizedBox(width: 10),
        Expanded(flex: 2, child: MigGlossyButton(label: _emailVerification ? 'Send code' : 'Create account', loading: _busy, onPressed: _submitReg)),
      ]),
    ]);
  }

  Widget _viewVerify({required bool reset}) => Column(key: ValueKey(reset ? 'f2' : 'r3'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (!reset) _stepper(),
        _mailBadge('✉️'),
        const SizedBox(height: 8),
        Text(reset ? 'Enter the code' : 'Check your email', textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        Text(
          reset ? 'If $_resetEmail has an account, a code is on its way.' : 'We sent a 6-digit code to\n$_pendingEmail',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 13.5, color: Color(0xFF5A7182), height: 1.4),
        ),
        const SizedBox(height: 16),
        _otpBoxes(),
        if (reset) ...[
          const SizedBox(height: 14),
          _pwField('New password (8+ with a number)', onSubmit: _doReset, onChanged: (_) => setState(() {})),
          _meter(),
        ],
        const SizedBox(height: 14),
        MigGlossyButton(label: reset ? 'Reset password' : 'Verify & join', loading: _busy, onPressed: reset ? _doReset : _verify),
        _resendRow(reset: reset),
        if (!reset)
          Text('Code expires in $_otpMinutes minutes. Check your spam folder too.',
              textAlign: TextAlign.center, style: const TextStyle(fontSize: 11.5, color: Color(0xFF5A7182))),
      ]);

  Widget _viewForgot1() => Column(key: const ValueKey('f1'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _mailBadge('🔑'),
        const SizedBox(height: 8),
        const Text('Forgot password?', textAlign: TextAlign.center, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        const Text("Enter your account email and we'll send you a 6-digit reset code.",
            textAlign: TextAlign.center, style: TextStyle(fontSize: 13.5, color: Color(0xFF5A7182), height: 1.4)),
        const SizedBox(height: 14),
        TextField(
          controller: _emailCtrl,
          keyboardType: TextInputType.emailAddress,
          onSubmitted: (_) => _sendForgot(),
          decoration: _deco('Email address', Icons.mail_outline_rounded),
        ),
        const SizedBox(height: 14),
        MigGlossyButton(label: 'Send reset code', loading: _busy, onPressed: _sendForgot),
        TextButton(onPressed: () => _go(_V.login, dir: -1), child: const Text('← Back to log in')),
      ]);

  Widget _viewDone() => Column(key: const ValueKey('done'), children: [
        const SizedBox(height: 14),
        TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: const Duration(milliseconds: 900),
          curve: Curves.elasticOut,
          builder: (_, t, child) => Transform.scale(scale: t.clamp(0.0, 1.2), child: child),
          child: Container(
            width: 92,
            height: 92,
            decoration: const BoxDecoration(shape: BoxShape.circle, color: Color(0xFFDCFCE7)),
            child: const Icon(Icons.check_rounded, size: 58, color: Color(0xFF16A34A)),
          ),
        ),
        const SizedBox(height: 14),
        const Text('Welcome to mig33!', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w900)),
        const SizedBox(height: 6),
        const Text('Your account is ready. 🎁 20,000 free coins added.', textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF5A7182))),
        const SizedBox(height: 14),
      ]);

  Widget _body() {
    switch (_v) {
      case _V.login:
        return _viewLogin();
      case _V.reg1:
        return _viewReg1();
      case _V.reg2:
        return _viewReg2();
      case _V.reg3:
        return _viewVerify(reset: false);
      case _V.forgot1:
        return _viewForgot1();
      case _V.forgot2:
        return _viewVerify(reset: true);
      case _V.done:
        return _viewDone();
    }
  }

  void _editServerDialog() {
    final ctrl = TextEditingController(text: widget.app.api.baseUrl);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Server Address'),
        content: TextField(controller: ctrl, decoration: const InputDecoration(labelText: 'Backend URL', hintText: 'https://mig33app.com')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              await widget.app.api.setBaseUrl(ctrl.text);
              if (ctx.mounted) Navigator.pop(ctx);
              setState(() {});
              _loadConfig();
              _detect();
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  /// Light / Night / Auto — chosen before signing in and remembered on this phone.
  Widget _themePicker() {
    final cur = widget.app.themeMode;
    Widget chip(String label, String icon, ThemeMode m) {
      final on = cur == m;
      return GestureDetector(
        onTap: () => widget.app.setThemeMode(m),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
          decoration: BoxDecoration(color: on ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(999)),
          child: Text('$icon $label', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: on ? MigColors.brandDark : Colors.white)),
        ),
      );
    }
    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(999)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        chip('Light', '☀️', ThemeMode.light),
        chip('Night', '🌙', ThemeMode.dark),
        chip('Auto', '🔄', ThemeMode.system),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final showTabs = _v == _V.login || _v == _V.reg1 || _v == _V.reg2;
    final isLogin = _v == _V.login;
    return Scaffold(
      resizeToAvoidBottomInset: true,
      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: Theme.of(context).brightness == Brightness.dark ? const [Color(0xFF09090F), Color(0xFF12131E)] : const [MigColors.skyTop, MigColors.skyBottom]),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(22),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  children: [
                    Align(alignment: Alignment.centerRight, child: _themePicker()),
                    const SizedBox(height: 4),
                    const MigBotWidget(size: 74),
                    const SizedBox(height: 8),
                    const MigLogoMark(scale: 1.15),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(999), border: Border.all(color: const Color(0xFFF59E0B))),
                      child: Text('🧪 ${AppVersion.badgeLabel}', style: const TextStyle(color: Color(0xFF92400E), fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 0.4)),
                    ),
                    const SizedBox(height: 6),
                    Text('Chat, make friends, play games & level up.', style: TextStyle(color: Colors.white.withValues(alpha: 0.92), fontSize: 13.5)),
                    if (widget.app.sessionNotice != null && widget.app.sessionNotice!.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                        decoration: BoxDecoration(color: const Color(0xFFFEF2F2), borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFFCA5A5))),
                        child: Row(children: [
                          const Text('🔒', style: TextStyle(fontSize: 18)),
                          const SizedBox(width: 10),
                          Expanded(child: Text(widget.app.sessionNotice!, style: const TextStyle(color: Color(0xFF991B1B), fontSize: 12.5, fontWeight: FontWeight.w800))),
                        ]),
                      ),
                    ],
                    const SizedBox(height: 22),
                    AnimatedBuilder(
                      animation: _shake,
                      builder: (_, child) => Transform.translate(offset: Offset(math.sin(_shake.value * math.pi * 6) * 8 * (1 - _shake.value), 0), child: child),
                      child: TweenAnimationBuilder<double>(
                        tween: Tween(begin: 0, end: 1),
                        duration: const Duration(milliseconds: 500),
                        curve: Curves.easeOutBack,
                        builder: (_, t, child) => Opacity(opacity: t.clamp(0.0, 1.0), child: Transform.translate(offset: Offset(0, (1 - t) * 24), child: child)),
                        child: Theme(data: buildMigLightTheme(), child: Material(type: MaterialType.transparency, textStyle: const TextStyle(fontFamily: 'PlusJakartaSans', color: MigColors.ink), child: Container(
                          padding: const EdgeInsets.all(20),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(18),
                            boxShadow: const [BoxShadow(color: Color(0x3305334C), blurRadius: 20, offset: Offset(0, 8))],
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (showTabs) ...[
                                Container(
                                  padding: const EdgeInsets.all(4),
                                  decoration: BoxDecoration(color: MigColors.iceTop, borderRadius: BorderRadius.circular(10), border: Border.all(color: MigColors.iceBorder)),
                                  child: Row(children: [
                                    _tabBtn('Log in', isLogin, () => _go(_V.login, dir: -1)),
                                    _tabBtn('Sign up', !isLogin, () => _go(_V.reg1)),
                                  ]),
                                ),
                                const SizedBox(height: 16),
                              ],
                              AnimatedSize(
                                duration: const Duration(milliseconds: 260),
                                curve: Curves.easeOut,
                                alignment: Alignment.topCenter,
                                child: AnimatedSwitcher(
                                  duration: const Duration(milliseconds: 300),
                                  transitionBuilder: (child, anim) => FadeTransition(
                                    opacity: anim,
                                    child: SlideTransition(position: Tween(begin: Offset(0.12 * _dir, 0), end: Offset.zero).animate(anim), child: child),
                                  ),
                                  layoutBuilder: (cur, prev) => Stack(alignment: Alignment.topCenter, children: [...prev, ?cur]),
                                  child: _body(),
                                ),
                              ),
                              AnimatedSwitcher(
                                duration: const Duration(milliseconds: 200),
                                child: _error.isEmpty
                                    ? const SizedBox(key: ValueKey('noerr'))
                                    : Container(
                                        key: ValueKey(_error),
                                        margin: const EdgeInsets.only(top: 12),
                                        padding: const EdgeInsets.all(10),
                                        decoration: BoxDecoration(color: const Color(0xFFFEF2F2), borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFFECACA))),
                                        child: Text(_error, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12.5, fontWeight: FontWeight.w600)),
                                      ),
                              ),
                            ],
                          ),
                        )),
                      )),
                    ),
                    const SizedBox(height: 14),
                    TextButton.icon(
                      onPressed: _editServerDialog,
                      icon: const Icon(Icons.dns_outlined, size: 15, color: Colors.white70),
                      label: Text(widget.app.api.baseUrl.replaceFirst('https://', ''), style: const TextStyle(color: Colors.white70, fontSize: 12)),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _tabBtn(String text, bool active, VoidCallback onTap) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(color: active ? MigColors.brand : Colors.transparent, borderRadius: BorderRadius.circular(8)),
          alignment: Alignment.center,
          child: Text(text, style: TextStyle(color: active ? Colors.white : MigColors.brandDark, fontWeight: FontWeight.w800, fontSize: 13.5)),
        ),
      ),
    );
  }
}

class _CountrySheet extends StatefulWidget {
  final List<MigCountry> list;
  final bool dial;
  const _CountrySheet({required this.list, required this.dial});

  @override
  State<_CountrySheet> createState() => _CountrySheetState();
}

class _CountrySheetState extends State<_CountrySheet> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final q = _q.toLowerCase();
    final items = widget.list.where((c) => c.name.toLowerCase().contains(q) || c.dial.contains(q.replaceAll('+', ''))).toList();
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.75,
        child: Column(children: [
          const SizedBox(height: 10),
          Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.black12, borderRadius: BorderRadius.circular(4))),
          Padding(
            padding: const EdgeInsets.all(14),
            child: TextField(
              autofocus: false,
              onChanged: (v) => setState(() => _q = v),
              decoration: InputDecoration(prefixIcon: const Icon(Icons.search_rounded), hintText: widget.dial ? 'Search country or code' : 'Search country'),
            ),
          ),
          Expanded(
            child: ListView.builder(
              itemCount: items.length,
              itemBuilder: (_, i) {
                final c = items[i];
                return ListTile(
                  leading: Text(c.flag, style: const TextStyle(fontSize: 24)),
                  title: Text(c.name),
                  trailing: c.dial.isEmpty ? null : Text('+${c.dial}', style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFF64748B))),
                  onTap: () => Navigator.pop(context, c),
                );
              },
            ),
          ),
        ]),
      ),
    );
  }
}
