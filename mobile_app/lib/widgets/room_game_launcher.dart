import 'package:flutter/material.dart';

import '../core/theme.dart';

/// Which game an idle room is for ("LowCard", "Cricket", "Teen Patti"), or null.
/// Game Arena, Baccarat, Big Game and ordinary rooms have no bid-and-start launcher.
({String name, String icon, int min, List<int> bids})? roomLauncherKind(String slug, String name) {
  final hay = '$slug $name'.toLowerCase();
  const std = [200, 500, 1000, 5000, 10000];
  if (RegExp(r'big-game|big game').hasMatch(hay)) return (name: 'Big Game', icon: '🃏', min: 20000, bids: const [20000, 50000, 100000, 500000, 1000000]);
  if (hay.contains('lowcard')) return (name: 'LowCard', icon: '🃏', min: 200, bids: std);
  if (hay.contains('cricket')) return (name: 'Cricket', icon: '🏏', min: 200, bids: std);
  if (RegExp(r'teenpatti|teen-patti|teen patti').hasMatch(hay)) return (name: 'Teen Patti', icon: '👑', min: 200, bids: std);
  return null;
}

/// Bid chips and a Start button shown in a game room while no game is running.
/// Everyone else joins the game that opens with that bid.
class RoomGameLauncher extends StatefulWidget {
  final String gameName;
  final String icon;
  final void Function(String command) onCommand;
  final Gradient accent;
  final int minBid;
  final List<int> bids;
  final VoidCallback onHowTo;
  const RoomGameLauncher({super.key, required this.gameName, required this.icon, required this.onCommand, required this.accent, required this.minBid, required this.bids, required this.onHowTo});

  @override
  State<RoomGameLauncher> createState() => _RoomGameLauncherState();
}

class _RoomGameLauncherState extends State<RoomGameLauncher> {
  late int _bid = widget.minBid;
  final _custom = TextEditingController();

  @override
  void dispose() {
    _custom.dispose();
    super.dispose();
  }

  String _label(int v) => v >= 1000000 ? '${v ~/ 1000000}M' : v >= 1000 ? '${v ~/ 1000}k' : '$v';

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Text('${widget.icon} ${widget.gameName}', style: TextStyle(color: pal.ink, fontSize: 16, fontWeight: FontWeight.w900)),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(color: const Color(0xFFFEE2E2), borderRadius: BorderRadius.circular(999)),
                child: const Text('Ready', style: TextStyle(color: Color(0xFFDC2626), fontSize: 11, fontWeight: FontWeight.w800)),
              ),
              const Spacer(),
              TextButton.icon(onPressed: widget.onHowTo, icon: const Icon(Icons.help_outline_rounded, size: 18), label: const Text('How to play')),
            ],
          ),
          const SizedBox(height: 10),
          Center(child: Text('Choose a bid — everyone joins with the same bid', style: TextStyle(color: pal.muted, fontSize: 12.5, fontWeight: FontWeight.w700))),
          const SizedBox(height: 10),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final v in widget.bids)
                GestureDetector(
                  onTap: () => setState(() { _bid = v; _custom.clear(); }),
                  child: Container(
                    width: 60,
                    height: 38,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      gradient: v == _bid ? widget.accent : null,
                      color: v == _bid ? null : pal.raised,
                      borderRadius: BorderRadius.circular(19),
                      border: v == _bid ? null : Border.all(color: pal.border),
                    ),
                    child: Text(_label(v), style: TextStyle(color: v == _bid ? Colors.white : pal.ink, fontWeight: FontWeight.w900, fontSize: 14)),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          // A bid of your own: typing it picks it, tapping a chip clears it.
          TextField(
            controller: _custom,
            keyboardType: TextInputType.number,
            textAlign: TextAlign.center,
            style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800),
            decoration: InputDecoration(
              hintText: 'Custom bid (min ${widget.minBid})',
              isDense: true,
              filled: true,
              fillColor: pal.raised,
              contentPadding: const EdgeInsets.symmetric(vertical: 12),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: pal.border)),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: pal.border)),
            ),
            onChanged: (t) {
              final v = int.tryParse(t.trim()) ?? 0;
              if (v >= widget.minBid) setState(() => _bid = v);
            },
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: () => widget.onCommand('!start $_bid'),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFFF45B69),
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(48),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
            ),
            child: Text('Start ${widget.gameName} · bid $_bid', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          ),
        ],
      ),
    );
  }
}
