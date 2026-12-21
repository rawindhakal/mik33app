import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';

class OnboardingScreen extends StatefulWidget {
  final VoidCallback onComplete;
  const OnboardingScreen({super.key, required this.onComplete});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _controller = PageController();
  int _page = 0;

  // Each slide stars our own level mascots (egg -> hatchling -> crowned legend) instead of icons.
  static const _slides = [
    (
      title: 'Welcome to mig33',
      subtitle: 'Your little buddy hatches today. Chat, play and grow together — fast, light and made for real-time hangouts.',
      badge: 'MEET YOUR BUDDY',
      mascots: ['m0', 'm1', 'm2'], // the egg wobbles, cracks, then hatches
      chips: ['💬', '🎁', '⭐', '🎮'],
      accent: MigColors.orange,
    ),
    (
      title: 'Live Chatrooms & Friends',
      subtitle: 'Jump into bustling rooms, keep several chats open at once, send private DMs, gifts and classic emoticons.',
      badge: 'MULTI-TAB CHAT',
      mascots: ['m3'],
      chips: ['💬', '😎', '🎁', '💌'],
      accent: Color(0xFF0EA5E9),
    ),
    (
      title: 'Play Games With Everyone',
      subtitle: 'Royale Battle, LowCard, Dice, Teen Patti, Cricket and more — right inside the room, with live pots and one-tap bids.',
      badge: 'ROOM GAMES',
      mascots: ['m4'],
      chips: ['🎲', '🃏', '🏏', '🏆'],
      accent: Color(0xFFEF4444),
    ),
    (
      title: 'Level Up Your Buddy',
      subtitle: 'Show up every day, finish missions and your buddy evolves — wings, a crown, even a legend form at the very top.',
      badge: 'LEVELS · FRAMES · REWARDS',
      mascots: ['m5', 'm7', 'm9', 'm11'], // a growing family
      chips: ['⭐', '👑', '🔥', '💎'],
      accent: Color(0xFFF59E0B),
    ),
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isLast = _page == _slides.length - 1;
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
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const MigLogoMark(scale: 0.9),
                    TextButton(
                      onPressed: widget.onComplete,
                      child: const Text(
                        'Skip',
                        style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: PageView.builder(
                  controller: _controller,
                  itemCount: _slides.length,
                  onPageChanged: (i) => setState(() => _page = i),
                  itemBuilder: (_, i) {
                    final s = _slides[i];
                    return Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 28),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          _MascotHero(mascots: s.mascots, chips: s.chips, accent: s.accent, active: i == _page),
                          const SizedBox(height: 28),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              s.badge,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 0.8,
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          Text(
                            s.title,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 26,
                              fontWeight: FontWeight.w900,
                              letterSpacing: -0.4,
                            ),
                          ),
                          const SizedBox(height: 12),
                          Text(
                            s.subtitle,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.92),
                              fontSize: 15,
                              height: 1.45,
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 8, 24, 26),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: List.generate(_slides.length, (i) {
                        final active = i == _page;
                        return AnimatedContainer(
                          duration: const Duration(milliseconds: 220),
                          margin: const EdgeInsets.symmetric(horizontal: 4),
                          width: active ? 26 : 8,
                          height: 8,
                          decoration: BoxDecoration(
                            color: active ? MigColors.orangeTop : Colors.white.withValues(alpha: 0.45),
                            borderRadius: BorderRadius.circular(6),
                          ),
                        );
                      }),
                    ),
                    const SizedBox(height: 22),
                    SizedBox(
                      width: double.infinity,
                      child: MigGlossyButton(
                        label: isLast ? 'Get Started' : 'Next',
                        icon: isLast ? Icons.rocket_launch_rounded : Icons.arrow_forward_rounded,
                        onPressed: () {
                          if (isLast) {
                            widget.onComplete();
                          } else {
                            _controller.nextPage(
                              duration: const Duration(milliseconds: 280),
                              curve: Curves.easeOutCubic,
                            );
                          }
                        },
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}


/// Floating mascot stage: our own creatures bob gently, the first slide's egg hatches, and little
/// chips orbit around them. Everything stops animating when reduced motion is on.
class _MascotHero extends StatefulWidget {
  final List<String> mascots;
  final List<String> chips;
  final Color accent;
  final bool active;
  const _MascotHero({required this.mascots, required this.chips, required this.accent, required this.active});

  @override
  State<_MascotHero> createState() => _MascotHeroState();
}

class _MascotHeroState extends State<_MascotHero> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(seconds: 6))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Widget _mascot(String name, double size) => Image.asset('assets/levels/$name.png', width: size, height: size, filterQuality: FilterQuality.high);

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.of(context).disableAnimations;
    return SizedBox(
      width: 280,
      height: 240,
      child: AnimatedBuilder(
        animation: _c,
        builder: (_, _) {
          final t = still ? 0.0 : _c.value;
          final bob = still ? 0.0 : math.sin(t * 2 * math.pi) * 9;
          final kids = <Widget>[
            // soft glow behind the buddy
            Container(
              width: 210,
              height: 210,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(colors: [Colors.white.withValues(alpha: 0.38), widget.accent.withValues(alpha: 0.0)]),
              ),
            ),
          ];
          final n = widget.mascots.length;
          if (n == 1) {
            kids.add(Transform.translate(offset: Offset(0, bob), child: _mascot(widget.mascots[0], 170)));
          } else if (widget.mascots.first == 'm0') {
            // egg -> cracked -> hatched, looping: 0-40% egg wobbling, 40-70% cracked, 70-100% hatched
            final stage = t < 0.4 ? 0 : (t < 0.7 ? 1 : 2);
            final wobble = stage < 2 && !still ? math.sin(t * 2 * math.pi * 6) * 0.07 : 0.0;
            kids.add(Transform.translate(
              offset: Offset(0, stage == 2 ? bob : 0),
              child: Transform.rotate(angle: wobble, child: _mascot(widget.mascots[stage], 170)),
            ));
          } else {
            // a growing family: small to large, overlapping and centred, each with its own bob phase
            final sizes = [for (var k = 0; k < n; k++) 62.0 + k * 16];
            const overlap = 22.0;
            final total = sizes.reduce((a, b) => a + b) - overlap * (n - 1);
            var x = 140 - total / 2;
            for (var k = 0; k < n; k++) {
              final phase = math.sin((t + k / n) * 2 * math.pi) * 7;
              kids.add(Positioned(left: x, bottom: 40 + phase, child: _mascot(widget.mascots[k], sizes[k])));
              x += sizes[k] - overlap;
            }
          }
          // orbiting chips
          for (var k = 0; k < widget.chips.length; k++) {
            final ang = (t + k / widget.chips.length) * 2 * math.pi;
            final r = 112.0;
            kids.add(Positioned(
              left: 140 + math.cos(ang) * r - 18,
              top: 120 + math.sin(ang) * 82 - 18,
              child: Opacity(
                opacity: 0.95,
                child: Container(
                  width: 36,
                  height: 36,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    boxShadow: [BoxShadow(color: widget.accent.withValues(alpha: 0.35), blurRadius: 10, offset: const Offset(0, 3))],
                  ),
                  child: Text(widget.chips[k], style: const TextStyle(fontSize: 18)),
                ),
              ),
            ));
          }
          return Stack(alignment: Alignment.center, clipBehavior: Clip.none, children: kids);
        },
      ),
    );
  }
}
