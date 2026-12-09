import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';

class GamesScreen extends StatelessWidget {
  final AppState app;
  const GamesScreen({super.key, required this.app});

  static const _games = [
    (
      icon: '⚔️',
      name: 'Game Arena',
      cmd: '/royalebattle',
      badge: '24/7 Game Arena Room · 150× Tirel',
      desc: 'Exclusive to the official Game Arena room — once started, rounds run continuously 24/7! Bet Red/Blue or winning hand (Jutt, Color, Run, Double Run, Tirel).',
      accent: Color(0xFFEF4444),
    ),
    (
      icon: '🃏',
      name: 'LowCard',
      cmd: '/lowcard',
      badge: 'Classic Elimination · 20K in Big Game',
      desc: 'Join the pot and draw each round. Ace high, 2 low. Lowest card drops out until one player takes the pot. Runs 24/7 in Big Game with 20,000 min bid!',
      accent: Color(0xFF0EA5E9),
    ),
    (
      icon: '🎲',
      name: 'Dice',
      cmd: '/dice',
      badge: '2d6 Pot Roll',
      desc: 'Join the round, roll two dice, and highest total wins the pot. Ties reroll automatically.',
      accent: Color(0xFFF59E0B),
    ),
    (
      icon: '👑',
      name: 'Teen Patti',
      cmd: '/teenpatti',
      badge: '3-Card Showdown',
      desc: 'View your private 3-card hand right inside the room bar and play with See, Bet, Raise, Show, and Pack buttons.',
      accent: Color(0xFF8B5CF6),
    ),
    (
      icon: '🏏',
      name: 'Cricket',
      cmd: '/cricket',
      badge: '1-Over (6 Balls) Challenge',
      desc: 'Bat 6 balls per player (!bat) for 1-6 runs while dodging OUT wickets! Ties enter a thrilling Super Over.',
      accent: Color(0xFF059669),
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final bal = app.me?.mikCredit ?? 0;
    return Container(
      color: pal.bg,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [MigColors.brand, MigColors.brandDark]),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              children: [
                const Icon(Icons.sports_esports_rounded, color: Colors.white, size: 30),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('mig33 Games', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 17)),
                      Text('Balance: $bal migCredit', style: const TextStyle(color: Colors.white70, fontWeight: FontWeight.w700, fontSize: 12.5)),
                    ],
                  ),
                ),
                MigGlossyButton(
                  label: 'Rooms',
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  onPressed: () => app.selectBottomTab(3),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          ..._games.map((g) => Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              color: g.accent.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            alignment: Alignment.center,
                            child: Text(g.icon, style: const TextStyle(fontSize: 26)),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(g.name, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: pal.ink)),
                                const SizedBox(height: 2),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: pal.raised,
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: pal.border),
                                  ),
                                  child: Text(g.badge, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: pal.ink)),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(g.desc, style: TextStyle(color: pal.muted, fontSize: 13, height: 1.38)),
                      const SizedBox(height: 12),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Flexible(
                            child: Text(
                              g.cmd == '/royalebattle' ? 'Type /royalebattle in Royale Battle room' : 'Type ${g.cmd} in room',
                              style: TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w700, fontSize: 11.5, color: pal.ink),
                            ),
                          ),
                          const SizedBox(width: 8),
                          MigGlossyButton(
                            label: g.cmd == '/royalebattle' ? 'Open Arena' : 'Copy Command',
                            cyan: g.cmd != '/royalebattle',
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            onPressed: () async {
                              if (g.cmd == '/royalebattle') {
                                await app.refreshRooms();
                                final rb = app.rooms.where((r) => r.name.toLowerCase() == 'royale battle').firstOrNull;
                                if (rb != null) {
                                  await app.openRoom(rb);
                                  return;
                                }
                              }
                              Clipboard.setData(ClipboardData(text: g.cmd));
                              app.showToast('Copied ${g.cmd} — type it in a chatroom to start');
                              app.selectBottomTab(3);
                            },
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              )),
        ],
      ),
    );
  }
}
