import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../core/app_state.dart';
import '../core/contacts.dart';
import '../core/theme.dart';

enum _Ask { none, location, contacts, analytics }

class _Slide {
  final Color color;
  final String title, text, yes, no;
  final _Ask ask;
  final List<(String, String)> points;
  const _Slide(this.color, this.title, this.text, {this.ask = _Ask.none, this.yes = 'Continue', this.no = '', this.points = const []});
}

const _slides = [
  _Slide(Color(0xFF7C3AED), 'Meet your mig33 buddy', 'It hatches today and grows with you every time you chat, post and play.'),
  _Slide(Color(0xFFE11D48), 'Share your moments', 'Post photos and thoughts, check in at places, double tap to like and follow back your people.'),
  _Slide(Color(0xFF0284C7), 'Chat, play, level up', 'Live rooms, private messages, gifts and games. Stay as long as you like.'),
  _Slide(Color(0xFF0F766E), 'Turn on location', 'See people and places around you.', ask: _Ask.location, yes: 'Allow location', no: 'Not now', points: [
    ('🧭', 'BuzzBeam and Nearby find people around you'),
    ('🏪', 'Check in at real shops and places'),
    ('🔒', 'Your exact spot is never shown to others'),
  ]),
  _Slide(Color(0xFF4338CA), 'Find your friends', 'See the people you already know, without searching.', ask: _Ask.contacts, yes: 'Allow contacts', no: 'Not now', points: [
    ('📇', 'Members from your phone book show up in Friends'),
    ('🔒', 'Numbers are compared, your contacts are never saved'),
    ('👀', 'You are shown to others only if you turn that on'),
  ]),
  _Slide(Color(0xFFB45309), 'Help us improve mig33?', 'Share a little about how the app runs for you. It is your choice.', ask: _Ask.analytics, yes: 'Allow analytics', no: 'No thanks', points: [
    ('📱', 'Screen size, language, time zone and approximate city'),
    ('🚫', 'Never your messages, contacts or passwords'),
    ('🛡️', 'Sign-in security records are kept either way'),
  ]),
];

/// First-launch welcome: three looks at the app, then the location, contacts and analytics choices.
class OnboardingScreen extends StatefulWidget {
  final AppState app;
  const OnboardingScreen({super.key, required this.app});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> with SingleTickerProviderStateMixin {
  final PageController _pages = PageController();
  late final AnimationController _loop = AnimationController(vsync: this, duration: const Duration(milliseconds: 4500));
  int _at = 0;
  bool _busy = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    MediaQuery.disableAnimationsOf(context) ? _loop.stop() : _loop.repeat();
  }

  @override
  void dispose() {
    _loop.dispose();
    _pages.dispose();
    super.dispose();
  }

  void _go(int i) {
    if (i >= _slides.length) {
      widget.app.completeOnboarding();
      return;
    }
    _pages.animateToPage(i, duration: const Duration(milliseconds: 320), curve: Curves.easeOutCubic);
  }

  Future<void> _answer(bool yes) async {
    if (_busy) return;
    final slide = _slides[_at];
    setState(() => _busy = true);
    if (slide.ask == _Ask.location && yes) {
      try {
        if (await Geolocator.checkPermission() == LocationPermission.denied) await Geolocator.requestPermission();
      } catch (_) {
        // No location service on this device: carry on, the app asks again where it needs it.
      }
    }
    if (slide.ask == _Ask.contacts && yes) await PhoneBook.ask();
    if (slide.ask == _Ask.analytics) await widget.app.setAnalytics(yes);
    if (!mounted) return;
    setState(() => _busy = false);
    _go(_at + 1);
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final pal = MigPalette.of(context);
    final s = _slides[_at];
    final base = dark ? const Color(0xFF0B1020) : Colors.white;
    return Scaffold(
      body: AnimatedContainer(
        duration: const Duration(milliseconds: 320),
        decoration: BoxDecoration(
          gradient: LinearGradient(begin: Alignment.topCenter, end: const Alignment(0, 0.4), colors: [Color.alphaBlend(s.color.withValues(alpha: dark ? 0.4 : 0.22), base), base]),
        ),
        child: SafeArea(
          child: Column(children: [
            SizedBox(
              height: 48,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 22),
                child: Row(children: [
                  for (var i = 0; i < _slides.length; i++)
                    Expanded(
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 250),
                        height: 5,
                        margin: const EdgeInsets.only(right: 6),
                        decoration: BoxDecoration(color: i <= _at ? s.color : pal.ink.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(9)),
                      ),
                    ),
                  // Skipping the tour still lands on the two choices.
                  if (s.ask == _Ask.none)
                    TextButton(onPressed: () => _go(_slides.indexWhere((x) => x.ask != _Ask.none)), child: Text('Skip', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800))),
                ]),
              ),
            ),
            Expanded(
              child: PageView.builder(
                controller: _pages,
                // The choices are answered with their buttons, not swiped past.
                physics: s.ask == _Ask.none ? null : const NeverScrollableScrollPhysics(),
                itemCount: _slides.length,
                onPageChanged: (i) => setState(() => _at = i),
                itemBuilder: (_, i) => _page(i, pal),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 8, 22, 12),
              child: Column(children: [
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: s.color, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 16), shape: const StadiumBorder(), elevation: 6, shadowColor: s.color),
                    onPressed: _busy ? null : () => _answer(true),
                    child: Text(s.yes, style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w900)),
                  ),
                ),
                SizedBox(
                  height: 48,
                  child: s.no.isEmpty ? null : TextButton(onPressed: _busy ? null : () => _answer(false), child: Text(s.no, style: TextStyle(color: pal.muted, fontSize: 14.5, fontWeight: FontWeight.w800))),
                ),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _page(int i, MigPalette pal) {
    final s = _slides[i];
    return LayoutBuilder(
      builder: (_, box) => SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 22),
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: box.maxHeight),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            ExcludeSemantics(
              child: SizedBox(
                height: math.min(300, box.maxHeight * (s.points.isEmpty ? 0.62 : 0.42)),
                child: FittedBox(child: SizedBox(width: 320, height: 300, child: AnimatedBuilder(animation: _loop, builder: (_, _) => _art(i, s.color, pal)))),
              ),
            ),
            const SizedBox(height: 14),
            Text(s.title, textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontSize: 28, height: 1.15, fontWeight: FontWeight.w900, letterSpacing: -0.5)),
            const SizedBox(height: 10),
            Text(s.text, textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 15.5, height: 1.45)),
            if (s.points.isNotEmpty) const SizedBox(height: 16),
            for (final (icon, text) in s.points)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(16), boxShadow: const [BoxShadow(color: Color(0x14111827), blurRadius: 16, offset: Offset(0, 4))]),
                child: Row(children: [
                  Text(icon, style: const TextStyle(fontSize: 20)),
                  const SizedBox(width: 12),
                  Expanded(child: Text(text, style: TextStyle(color: pal.ink, fontSize: 13.5, fontWeight: FontWeight.w600))),
                ]),
              ),
          ]),
        ),
      ),
    );
  }

  Widget _art(int i, Color color, MigPalette pal) {
    final t = _loop.value;
    double bob(double phase) => math.sin((t + phase) * 2 * math.pi) * 6;
    Widget mascot(String name, double size) => Image.asset('assets/levels/$name.png', width: size, height: size);
    Widget round(double size, Widget child) => Container(
          width: size,
          height: size,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: [BoxShadow(color: color.withValues(alpha: 0.25), blurRadius: 24, offset: const Offset(0, 10))]),
          child: child,
        );
    Widget emoji(String e, double size) => Text(e, style: TextStyle(fontSize: size));
    Widget card(String text, Color bg, Color fg, String likes, double angle) => Transform.rotate(
          angle: angle,
          child: Container(
            width: 148,
            height: 196,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20), boxShadow: const [BoxShadow(color: Color(0x24111827), blurRadius: 30, offset: Offset(0, 14))]),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text, style: TextStyle(color: fg, fontSize: 17, fontWeight: FontWeight.w900)),
              const SizedBox(height: 12),
              Text('❤️ $likes', style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w800)),
            ]),
          ),
        );
    Widget bubble(String text, {bool mine = false}) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: BoxDecoration(color: mine ? color : Colors.white, borderRadius: BorderRadius.circular(20), boxShadow: const [BoxShadow(color: Color(0x1F111827), blurRadius: 24, offset: Offset(0, 10))]),
          child: Text(text, style: TextStyle(color: mine ? Colors.white : const Color(0xFF111827), fontSize: 14, fontWeight: FontWeight.w700)),
        );

    switch (i) {
      case 0: // the egg cracks and hatches
        final stage = t < 0.34 ? 0 : (t < 0.67 ? 1 : 2);
        final wobble = stage < 2 ? math.sin(t * 2 * math.pi * 9) * 0.06 : 0.0;
        return Stack(alignment: Alignment.center, children: [
          round(210, Transform.rotate(angle: wobble, child: mascot('m$stage', 165))),
          Positioned(left: 8, top: 52 + bob(0), child: round(50, emoji('💬', 24))),
          Positioned(right: 14, top: 30 + bob(0.25), child: round(50, emoji('🎁', 24))),
          Positioned(left: 24, bottom: 34 + bob(0.5), child: round(50, emoji('⭐', 24))),
          Positioned(right: 6, bottom: 56 + bob(0.75), child: round(50, emoji('🎮', 24))),
        ]);
      case 1:
        return Stack(children: [
          Positioned(left: 6, top: 14 + bob(0), child: card('Momo in Birtamode 🥟', const Color(0xFFEDE9FE), const Color(0xFF312E81), '128', -0.07)),
          Positioned(right: 6, top: 50 + bob(0.5), child: card('Pokhara trip ⛰️', const Color(0xFFE0F2FE), const Color(0xFF0C4A6E), '86', 0.05)),
          Positioned(
            left: 30,
            bottom: 14,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 11),
              decoration: BoxDecoration(color: const Color(0xFFFF2E63), borderRadius: BorderRadius.circular(99)),
              child: const Text('＋ Follow back', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900)),
            ),
          ),
          Positioned(right: 44, bottom: 10, child: Transform.scale(scale: 1 + math.max(0, math.sin(t * 2 * math.pi * 3)) * 0.22, child: emoji('❤️', 48))),
        ]);
      case 2:
        return Stack(children: [
          Positioned(left: 0, top: 18 + bob(0), child: bubble('Lobby 🏠 · anyone for LowCard?')),
          Positioned(right: 0, top: 82 + bob(0.33), child: bubble('Me! Deal me in 🃏', mine: true)),
          Positioned(left: 26, top: 146 + bob(0.66), child: bubble('🎁 sent a Big Hug')),
          Positioned(left: 56, bottom: 4, child: mascot('m3', 66)),
          Positioned(left: 114, bottom: 4, child: mascot('m7', 82)),
          Positioned(left: 186, bottom: 4, child: mascot('m11', 100)),
        ]);
      case 3: // a radar pinging around a pin
        return Stack(alignment: Alignment.center, children: [
          for (var k = 0; k < 3; k++)
            Builder(builder: (_) {
              final p = (t * 1.5 + k / 3) % 1;
              return Container(width: 90 + p * 200, height: 90 + p * 200, decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: color.withValues(alpha: (1 - p) * 0.7), width: 2)));
            }),
          round(100, emoji('📍', 46)),
        ]);
      case 4: // friends around a phone book
        return Stack(alignment: Alignment.center, children: [
          round(130, emoji('📇', 60)),
          Positioned(left: 26, top: 34 + bob(0), child: round(64, mascot('m3', 46))),
          Positioned(right: 26, top: 52 + bob(0.33), child: round(64, mascot('m7', 46))),
          Positioned(left: 56, bottom: 26 + bob(0.66), child: round(64, mascot('m11', 46))),
          Positioned(right: 52, bottom: 40 + bob(0.5), child: emoji('👋', 40)),
        ]);
      default:
        return Stack(alignment: Alignment.center, children: [
          Positioned(
            bottom: 24,
            child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              for (final (k, h) in const [(0, 70.0), (1, 122.0), (2, 100.0), (3, 180.0)])
                Container(width: 38, height: h + bob(k / 4), margin: const EdgeInsets.symmetric(horizontal: 7), decoration: BoxDecoration(color: color.withValues(alpha: 0.35 + k * 0.2), borderRadius: BorderRadius.circular(12))),
            ]),
          ),
          Positioned(left: 54, top: 36, child: round(76, emoji('📈', 34))),
        ]);
    }
  }
}
