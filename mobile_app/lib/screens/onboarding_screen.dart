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

  static const _slides = [
    (
      title: 'Welcome to mig33',
      subtitle: 'The classic mobile social messenger is back — fast, lightweight, and built for real-time hangouts.',
      badge: 'CLASSIC REBORN',
      icon: Icons.chat_bubble_rounded,
      accent: MigColors.orange,
    ),
    (
      title: 'Live Chatrooms & Friends',
      subtitle: 'Jump into bustling rooms, open multiple chat tabs at once, send private DMs, virtual gifts, and classic emoticons.',
      badge: 'MULTI-TAB CHAT',
      icon: Icons.groups_rounded,
      accent: Color(0xFF0EA5E9),
    ),
    (
      title: '4 Live In-Room Games',
      subtitle: 'Play Royale Battle, LowCard, Dice, and Teen Patti right inside chatrooms with one-tap controls and live pots.',
      badge: 'ROYALE BATTLE · LOWCARD · DICE',
      icon: Icons.casino_rounded,
      accent: Color(0xFFEF4444),
    ),
    (
      title: 'Avatars, Frames & Levels',
      subtitle: 'Design your custom chibi avatar, collect permanent frames, climb mig33 levels, and earn daily migCredit rewards.',
      badge: 'AVATAR MAKER & STORE',
      icon: Icons.auto_awesome_rounded,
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
                          Container(
                            width: 150,
                            height: 150,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: Colors.white.withValues(alpha: 0.16),
                              border: Border.all(color: Colors.white.withValues(alpha: 0.4), width: 3),
                            ),
                            alignment: Alignment.center,
                            child: i == 0
                                ? Container(
                                    width: 118,
                                    height: 118,
                                    padding: const EdgeInsets.all(14),
                                    decoration: const BoxDecoration(
                                      color: Colors.white,
                                      shape: BoxShape.circle,
                                      boxShadow: [
                                        BoxShadow(
                                          color: Color(0x33084E73),
                                          blurRadius: 18,
                                          offset: Offset(0, 6),
                                        ),
                                      ],
                                    ),
                                    child: Image.asset(
                                      'assets/images/mig33_logo.png',
                                      fit: BoxFit.contain,
                                      filterQuality: FilterQuality.high,
                                    ),
                                  )
                                : Container(
                                    width: 102,
                                    height: 102,
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      shape: BoxShape.circle,
                                      boxShadow: [
                                        BoxShadow(
                                          color: s.accent.withValues(alpha: 0.4),
                                          blurRadius: 18,
                                          offset: const Offset(0, 6),
                                        ),
                                      ],
                                    ),
                                    child: Icon(s.icon, size: 52, color: s.accent),
                                  ),
                          ),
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
