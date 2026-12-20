import '../widgets/chat_strip.dart';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../core/app_state.dart';
import '../core/theme.dart';

/// Game Lounge: Crash, Mines, Duels, Wordle, Trivia, Season Pass, Lucky Draw, Clans and more.
/// It is the same Lounge as the web app, shown full screen (no web header or tab bar) and signed in
/// with this app's own session.
class LoungeScreen extends StatefulWidget {
  final AppState app;
  const LoungeScreen({super.key, required this.app});

  @override
  State<LoungeScreen> createState() => _LoungeScreenState();
}

class _LoungeScreenState extends State<LoungeScreen> {
  late final WebViewController _web;
  bool _seeded = false;
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    final api = widget.app.api;
    final base = api.baseUrl;
    final token = api.token ?? '';
    _web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF0A0F19))
      ..addJavaScriptChannel('Embed', onMessageReceived: (m) {
        // pop() (not maybePop) so the back-button guard below does not swallow it.
        if (m.message == 'close' && mounted) Navigator.of(context).pop();
      })
      ..setNavigationDelegate(NavigationDelegate(
        onPageFinished: (_) async {
          if (!_seeded) {
            // First load only plants the session, then the page boots signed in.
            _seeded = true;
            await _web.runJavaScript("sessionStorage.setItem('mig33_token', ${jsonEncode(token)}); location.replace('/?embed=lounge');");
          } else if (mounted) {
            setState(() => _ready = true);
          }
        },
      ))
      ..loadRequest(Uri.parse('$base/?embed=lounge'));
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        // Back steps out of a game first and closes the Lounge from its home page.
        await _web.runJavaScript("(document.querySelector('.lg-duel [data-x]')||document.querySelector('.lg-page [data-back]'))?.click()");
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF0A0F19),
        body: SafeArea(
          child: withChatStrip(widget.app, Stack(children: [
            WebViewWidget(controller: _web),
            if (!_ready) Container(color: pal.bg, child: const Center(child: CircularProgressIndicator())),
          ])),
        ),
      ),
    );
  }
}
