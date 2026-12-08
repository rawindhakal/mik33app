import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../core/version.dart';
import '../widgets/mig_widgets.dart';

class AuthScreen extends StatefulWidget {
  final AppState app;
  const AuthScreen({super.key, required this.app});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  bool _isLogin = true;
  bool _busy = false;
  bool _obscure = true;
  String _error = '';

  final _loginCtrl = TextEditingController();
  final _userCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();

  @override
  void dispose() {
    _loginCtrl.dispose();
    _userCtrl.dispose();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _error = '';
    });
    try {
      if (_isLogin) {
        if (_loginCtrl.text.trim().isEmpty || _passCtrl.text.isEmpty) {
          throw Exception('Enter your username/email and password');
        }
        await widget.app.login(_loginCtrl.text.trim().toLowerCase(), _passCtrl.text);
      } else {
        final cleanUser = _userCtrl.text.trim().toLowerCase();
        if (!RegExp(r'^[a-z0-9_]{6,20}$').hasMatch(cleanUser)) {
          throw Exception('Username must be lowercase only and at least 6 characters (a–z, 0–9, _)');
        }
        if (!_emailCtrl.text.contains('@')) {
          throw Exception('Enter a valid email address');
        }
        if (_passCtrl.text.length < 6) {
          throw Exception('Password must be at least 6 characters');
        }
        await widget.app.register(cleanUser, _emailCtrl.text.trim().toLowerCase(), _passCtrl.text);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _editServerDialog() {
    final ctrl = TextEditingController(text: widget.app.api.baseUrl);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Server Address'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            labelText: 'Backend URL',
            hintText: 'https://mik33.s3vya.tech',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              await widget.app.api.setBaseUrl(ctrl.text);
              if (ctx.mounted) Navigator.pop(ctx);
              setState(() {});
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [MigColors.skyTop, MigColors.brand, MigColors.brandDark],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(22),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  children: [
                    const MigBotWidget(size: 74),
                    const SizedBox(height: 8),
                    const MigLogoMark(scale: 1.15),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: const Color(0xFFF59E0B)),
                      ),
                      child: Text(
                        '🧪 ${AppVersion.badgeLabel}',
                        style: const TextStyle(
                          color: Color(0xFF92400E),
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.4,
                        ),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Chat, make friends, play games & level up.',
                      style: TextStyle(color: Colors.white.withValues(alpha: 0.92), fontSize: 13.5),
                    ),
                    if (widget.app.sessionNotice != null && widget.app.sessionNotice!.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEF2F2),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: const Color(0xFFFCA5A5)),
                        ),
                        child: Row(
                          children: [
                            const Text('🔒', style: TextStyle(fontSize: 18)),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                widget.app.sessionNotice!,
                                style: const TextStyle(
                                  color: Color(0xFF991B1B),
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 22),
                    Container(
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(18),
                        boxShadow: const [
                          BoxShadow(color: Color(0x3305334C), blurRadius: 20, offset: Offset(0, 8)),
                        ],
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Container(
                            padding: const EdgeInsets.all(4),
                            decoration: BoxDecoration(
                              color: MigColors.iceTop,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: MigColors.iceBorder),
                            ),
                            child: Row(
                              children: [
                                _tabBtn('Log in', _isLogin, () => setState(() { _isLogin = true; _error = ''; })),
                                _tabBtn('Sign up', !_isLogin, () => setState(() { _isLogin = false; _error = ''; })),
                              ],
                            ),
                          ),
                          const SizedBox(height: 16),
                          if (_isLogin) ...[
                            TextField(
                              controller: _loginCtrl,
                              textInputAction: TextInputAction.next,
                              decoration: const InputDecoration(
                                labelText: 'Username or email',
                                prefixIcon: Icon(Icons.person_outline_rounded),
                              ),
                            ),
                          ] else ...[
                            Container(
                              margin: const EdgeInsets.only(bottom: 12),
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(colors: [Color(0x28F59E0B), Color(0x28F45B69)]),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: const Color(0x6BF59E0B)),
                              ),
                              child: const Text(
                                '🎁 Sign up & get 1,000,000 FREE coins + up to 1M daily rewards!',
                                textAlign: TextAlign.center,
                                style: TextStyle(color: Color(0xFFB45309), fontSize: 12, fontWeight: FontWeight.w800),
                              ),
                            ),
                            TextField(
                              controller: _userCtrl,
                              textCapitalization: TextCapitalization.none,
                              autocorrect: false,
                              enableSuggestions: false,
                              textInputAction: TextInputAction.next,
                              onChanged: (v) {
                                final lower = v.toLowerCase();
                                if (v != lower) {
                                  _userCtrl.value = TextEditingValue(
                                    text: lower,
                                    selection: TextSelection.collapsed(offset: lower.length),
                                  );
                                }
                              },
                              decoration: const InputDecoration(
                                labelText: 'Username (lowercase, min 6 chars)',
                                prefixIcon: Icon(Icons.alternate_email_rounded),
                              ),
                            ),
                            const SizedBox(height: 12),
                            TextField(
                              controller: _emailCtrl,
                              keyboardType: TextInputType.emailAddress,
                              textInputAction: TextInputAction.next,
                              decoration: const InputDecoration(
                                labelText: 'Email',
                                prefixIcon: Icon(Icons.mail_outline_rounded),
                              ),
                            ),
                          ],
                          const SizedBox(height: 12),
                          TextField(
                            controller: _passCtrl,
                            obscureText: _obscure,
                            textInputAction: TextInputAction.done,
                            onSubmitted: (_) => _submit(),
                            decoration: InputDecoration(
                              labelText: _isLogin ? 'Password' : 'Password (min 6)',
                              prefixIcon: const Icon(Icons.lock_outline_rounded),
                              suffixIcon: IconButton(
                                icon: Icon(_obscure ? Icons.visibility_off_rounded : Icons.visibility_rounded),
                                onPressed: () => setState(() => _obscure = !_obscure),
                              ),
                            ),
                          ),
                          if (_error.isNotEmpty) ...[
                            const SizedBox(height: 12),
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF2F2),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: const Color(0xFFFECACA)),
                              ),
                              child: Text(
                                _error,
                                style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12.5, fontWeight: FontWeight.w600),
                              ),
                            ),
                          ],
                          const SizedBox(height: 16),
                          MigGlossyButton(
                            label: _isLogin ? 'Log in' : 'Create account',
                            loading: _busy,
                            onPressed: _submit,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    TextButton.icon(
                      onPressed: _editServerDialog,
                      icon: const Icon(Icons.dns_outlined, size: 15, color: Colors.white70),
                      label: Text(
                        widget.app.api.baseUrl.replaceFirst('https://', ''),
                        style: const TextStyle(color: Colors.white70, fontSize: 12),
                      ),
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
          decoration: BoxDecoration(
            color: active ? MigColors.brand : Colors.transparent,
            borderRadius: BorderRadius.circular(8),
          ),
          alignment: Alignment.center,
          child: Text(
            text,
            style: TextStyle(
              color: active ? Colors.white : MigColors.brandDark,
              fontWeight: FontWeight.w800,
              fontSize: 13.5,
            ),
          ),
        ),
      ),
    );
  }
}
