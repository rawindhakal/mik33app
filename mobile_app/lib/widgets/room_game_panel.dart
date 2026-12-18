import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/fx.dart';
import '../core/theme.dart';
import 'baccarat_panel.dart';
import 'flappy_game.dart';
import 'mig_widgets.dart';

/// Exact MigX palette constants measured from migxapp.com (adaptive via MigPalette)
class _Mx {
  static const coral = Color(0xFFF45B69);
  static const red = Color(0xFFDC2626);
  static const redLight = Color(0xFFF87171);
  static const blue = Color(0xFF2563EB);
  static const blueLight = Color(0xFF60A5FA);
  static const amber = Color(0xFFFCD34D);
  static const feltTop = Color(0xFF1C4C36);
  static const feltBot = Color(0xFF113122);
  static const feltBorder = Color(0xFF2B6047);
  static const rail = Color(0xFF3C2615);
}

/// Exact MigX `.gk-card` widget:
/// - Face-up white card (40x56 LowCard, 22x30.8 Teen Patti / Royale reveal)
/// - Face-down purple card back (#6d28d9 -> #4338ca with white M emblem)
class PlayingCardWidget extends StatelessWidget {
  final String? rank;
  final String? suit;
  final bool isRed;
  final bool faceDown;
  final bool lowest;
  final bool emptySlot;
  final String slotLabel;
  final double width;
  final double height;

  const PlayingCardWidget({
    super.key,
    this.rank,
    this.suit,
    this.isRed = false,
    this.faceDown = false,
    this.lowest = false,
    this.emptySlot = false,
    this.slotLabel = '✓',
    this.width = 40,
    this.height = 56,
  });

  static ({String rank, String suit, bool isRed})? parseCardString(String? raw) {
    if (raw == null || raw.isEmpty) return null;
    final m = RegExp(r'^(10|[2-9JQKA])([♠♥♦♣])$').firstMatch(raw.trim());
    if (m == null) return null;
    final s = m.group(2)!;
    return (rank: m.group(1)!, suit: s, isRed: s == '♥' || s == '♦');
  }

  @override
  Widget build(BuildContext context) {
    final radius = (width * 0.085).clamp(1.6, 4.0);
    if (emptySlot) {
      return Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(radius),
          border: Border.all(color: Colors.white.withValues(alpha: 0.25)),
        ),
        alignment: Alignment.center,
        child: Text(slotLabel, style: TextStyle(fontSize: width * 0.4, color: Colors.white70)),
      );
    }

    if (faceDown || rank == null || suit == null) {
      return Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF6D28D9), Color(0xFF4338CA)],
          ),
          borderRadius: BorderRadius.circular(radius),
          border: Border.all(color: Colors.white.withValues(alpha: 0.30), width: 0.8),
          boxShadow: const [BoxShadow(color: Color(0x44000000), blurRadius: 3, offset: Offset(0, 1))],
        ),
        padding: EdgeInsets.all((width * 0.09).clamp(1.5, 3.0)),
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular((radius - 0.6).clamp(1.0, 3.0)),
            border: Border.all(color: Colors.white.withValues(alpha: 0.34), width: 0.6),
          ),
          alignment: Alignment.center,
          child: Container(
            width: width * 0.42,
            height: width * 0.42,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 0.9),
            ),
            alignment: Alignment.center,
            child: Text(
              'M',
              style: TextStyle(
                color: Colors.white,
                fontSize: (width * 0.23).clamp(5.0, 10.5),
                fontWeight: FontWeight.w900,
                height: 1.0,
              ),
            ),
          ),
        ),
      );
    }

    // A real card face (public-domain deck, see assets/cards/LICENSE.txt).
    const suitFile = {'♠': 'S', '♥': 'H', '♦': 'D', '♣': 'C'};
    return Container(
      width: width,
      height: height,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(radius),
        boxShadow: [BoxShadow(color: lowest ? const Color(0x99EF4444) : const Color(0x44000000), blurRadius: lowest ? 8 : 4, offset: const Offset(0, 2))],
      ),
      foregroundDecoration: lowest ? BoxDecoration(borderRadius: BorderRadius.circular(radius), border: Border.all(color: const Color(0xFFEF4444), width: 2)) : null,
      child: Image.asset('assets/cards/$rank${suitFile[suit] ?? 'S'}.png', fit: BoxFit.fill, filterQuality: FilterQuality.medium),
    );
  }
}

/// Smooth 3D slow card-reveal widget: flips from purple M back -> 4-color white face.
class FlipPlayingCard extends StatefulWidget {
  final String rank;
  final String suit;
  final bool isRed;
  final bool lowest;
  final double width;
  final double height;
  final Duration delay;
  final Duration duration;
  final bool initialRevealed;

  const FlipPlayingCard({
    super.key,
    required this.rank,
    required this.suit,
    this.isRed = false,
    this.lowest = false,
    this.width = 22,
    this.height = 31,
    this.delay = Duration.zero,
    this.duration = const Duration(milliseconds: 950),
    this.initialRevealed = false,
  });

  @override
  State<FlipPlayingCard> createState() => _FlipPlayingCardState();
}

class _FlipPlayingCardState extends State<FlipPlayingCard> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  late final Animation<double> _anim;
  Timer? _delayTimer;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: widget.duration);
    _anim = CurvedAnimation(parent: _ctrl, curve: Curves.easeInOutCubic);
    if (widget.initialRevealed) {
      _ctrl.value = 1.0;
    } else if (widget.delay <= Duration.zero) {
      _turnOver();
    } else {
      _delayTimer = Timer(widget.delay, () {
        if (mounted) _turnOver();
      });
    }
  }

  void _turnOver() {
    Fx.play('card');
    _ctrl.forward();
  }

  @override
  void didUpdateWidget(covariant FlipPlayingCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialRevealed && _ctrl.value < 1.0 && !_ctrl.isAnimating) {
      _delayTimer?.cancel();
      _ctrl.value = 1.0;
    }
  }

  @override
  void dispose() {
    _delayTimer?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _anim,
      builder: (_, _) {
        final t = _anim.value;
        final angle = t * math.pi;
        final isFront = angle >= math.pi / 2;
        final displayAngle = isFront ? angle - math.pi : angle;
        final lift = -6.0 * math.sin(angle);
        final scale = 1.0 + 0.14 * math.sin(angle);
        final glow = math.sin(angle);

        final matrix = Matrix4.identity()
          ..setEntry(3, 2, 0.003)
          ..rotateY(displayAngle);

        final card = isFront
            ? PlayingCardWidget(
                rank: widget.rank,
                suit: widget.suit,
                isRed: widget.isRed,
                lowest: widget.lowest,
                width: widget.width,
                height: widget.height,
              )
            : PlayingCardWidget(
                faceDown: true,
                width: widget.width,
                height: widget.height,
              );

        return Transform.translate(
          offset: Offset(0, lift),
          child: Transform.scale(
            scale: scale,
            child: DecoratedBox(
              decoration: glow > 0.05
                  ? BoxDecoration(
                      borderRadius: BorderRadius.circular(4),
                      boxShadow: [
                        BoxShadow(
                          color: Color.fromRGBO(250, 204, 21, 0.55 * glow),
                          blurRadius: 10 * glow,
                          spreadRadius: 1 * glow,
                        ),
                      ],
                    )
                  : const BoxDecoration(),
              child: Transform(
                alignment: Alignment.center,
                transform: matrix,
                child: card,
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Exact MigX 3-card purple fan (20x28px per card, -9deg / 0deg y-2 / +9deg)
class _MigXCardFan extends StatelessWidget {
  final double cardW;
  final double cardH;
  const _MigXCardFan({this.cardW = 20, this.cardH = 28});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: cardW * 2.2,
      height: cardH + 4,
      child: Stack(
        alignment: Alignment.bottomCenter,
        children: [
          Transform.translate(
            offset: Offset(-cardW * 0.52, 0),
            child: Transform.rotate(
              angle: -9 * math.pi / 180,
              child: PlayingCardWidget(faceDown: true, width: cardW, height: cardH),
            ),
          ),
          Transform.translate(
            offset: const Offset(0, -2),
            child: PlayingCardWidget(faceDown: true, width: cardW, height: cardH),
          ),
          Transform.translate(
            offset: Offset(cardW * 0.52, 0),
            child: Transform.rotate(
              angle: 9 * math.pi / 180,
              child: PlayingCardWidget(faceDown: true, width: cardW, height: cardH),
            ),
          ),
        ],
      ),
    );
  }
}

/// Exact MigX 28x28px circular countdown timer ring
class _CountdownRing extends StatelessWidget {
  final int secs;
  final int total;
  const _CountdownRing({required this.secs, this.total = 30});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final pct = (secs / (total == 0 ? 1 : total)).clamp(0.0, 1.0);
    final urgent = secs > 0 && secs <= 5;
    return SizedBox(
      width: 28,
      height: 28,
      child: Stack(
        alignment: Alignment.center,
        children: [
          CircularProgressIndicator(
            value: secs > 0 ? pct : 0,
            strokeWidth: 2.6,
            backgroundColor: pal.border,
            valueColor: AlwaysStoppedAnimation(urgent ? const Color(0xFFEF4444) : _Mx.coral),
          ),
          Text(
            secs > 0 ? '$secs' : '•',
            style: TextStyle(color: pal.ink, fontSize: 11, fontWeight: FontWeight.w900),
          ),
        ],
      ),
    );
  }
}

/// Exact MigX-cloned Non-Scrollable Responsive Game Panel for Royale Battle,
/// LowCard (emerald felt + 40x56 cards), Teen Patti (oval felt + 22x30.8 cards), and Dice.
class RoomGamePanel extends StatefulWidget {
  final AppState? app;
  final Map<String, dynamic> game;
  final Map<String, dynamic>? teenPattiHand;
  final int? selfUserId;
  final bool collapsed;
  final VoidCallback? onToggleCollapse;

  /// Off in official rooms for anyone who is not staff.
  final bool canStop;
  final void Function(String command) onCommand;

  const RoomGamePanel({
    super.key,
    this.app,
    required this.game,
    this.teenPattiHand,
    this.selfUserId,
    this.collapsed = false,
    this.onToggleCollapse,
    required this.onCommand,
    this.canStop = true,
  });

  @override
  State<RoomGamePanel> createState() => _RoomGamePanelState();
}

class _RoomGamePanelState extends State<RoomGamePanel> {
  static const _rbRedSchedule = [
    (delay: 200, dur: 950),
    (delay: 1350, dur: 950),
    (delay: 2600, dur: 1100),
  ];
  static const _rbBlueSchedule = [
    (delay: 700, dur: 950),
    (delay: 1850, dur: 950),
    (delay: 3150, dur: 1100),
  ];
  static const _rbTotalFlipMs = 4250;

  // Kept outside the State: the panel is unmounted while the keyboard is open (e.g. when typing a
  // custom bet), which used to throw the chosen chip and option away.
  static int _rbChip = 500;
  bool _rbLive = false; // inline Live score open
  static String? _rbSelected;
  bool get _isCustomChip => !_chips.any((c) => c.$1 == _rbChip);
  String? _lastTapOpt;
  DateTime _lastTapAt = DateTime.fromMillisecondsSinceEpoch(0);
  Timer? _ticker;
  int _localEndsAt = 0;
  int _totalSecs = 30;
  String _phaseKey = '';
  int _lastReceivedAt = 0;

  // Slow card reveal animation state
  String? _revealKey;
  int _revealStartedAt = 0;
  bool _revealDone = false;
  Timer? _revealDoneTimer;
  final Set<String> _lcInitialCards = {};
  bool _tpWasSeen = false;

  static const _chips = [
    (500, '500'),
    (1000, '1k'),
    (2000, '2k'),
    (5000, '5k'),
    (10000, '10k'),
    (20000, '20k'),
  ];

  static const _optLabels = {
    'red': ('RED', '1.8×'),
    'blue': ('BLUE', '1.8×'),
    'jutt': ('JUTT', '2.5×'),
    'color': ('COLOR', '10×'),
    'run': ('RUN', '15×'),
    'doublerun': ('DOUBLE RUN', '100×'),
    'tirel': ('TIREL', '150×'),
  };

  void _syncClock(Map<String, dynamic> g) {
    final type = (g['type'] ?? '').toString();
    final state = (g['state'] ?? '').toString();
    final round = g['round'] ?? 0;
    final nextPhaseKey = '$type:$round:$state';
    final phaseChanged = nextPhaseKey != _phaseKey;
    final receivedAt = (g['_receivedAt'] is num) ? (g['_receivedAt'] as num).toInt() : 0;

    if (g['phaseDurationMs'] is num && (g['phaseDurationMs'] as num) > 0) {
      _totalSecs = ((g['phaseDurationMs'] as num).toInt() / 1000).round().clamp(1, 3600);
    } else if (type == 'royalebattle') {
      _totalSecs = state == 'reveal'
          ? (((g['revealDurationMs'] is num ? (g['revealDurationMs'] as num).toInt() : 9000) / 1000).round().clamp(1, 60))
          : 30;
    } else if (phaseChanged && g['remainingMs'] is num) {
      _totalSecs = ((g['remainingMs'] as num).toInt() / 1000).ceil().clamp(5, 3600);
    }

    // Never reset _localEndsAt on parent ChatScreen rebuilds (chat messages / typing) when game payload didn't change!
    if (!phaseChanged && receivedAt > 0 && receivedAt == _lastReceivedAt && _localEndsAt > 0) {
      return;
    }

    final rem = g['remainingMs'];
    final baseNow = receivedAt > 0 ? receivedAt : DateTime.now().millisecondsSinceEpoch;
    if (rem is num) {
      final targetEndsAt = baseNow + rem.toInt().clamp(0, 3600000);
      if (phaseChanged || _localEndsAt <= 0 || (targetEndsAt - _localEndsAt).abs() > 750) {
        _localEndsAt = targetEndsAt;
      }
    } else if (g['endsAt'] is num) {
      if (phaseChanged || _localEndsAt <= 0) {
        _localEndsAt = (g['endsAt'] as num).toInt();
      }
    } else if (phaseChanged) {
      _localEndsAt = 0;
    }

    _phaseKey = nextPhaseKey;
    if (receivedAt > 0) _lastReceivedAt = receivedAt;
  }

  void _syncReveal(Map<String, dynamic> g, {bool isInit = false}) {
    final type = (g['type'] ?? '').toString();
    if (type == 'lowcard' && isInit) {
      final players = (g['players'] as List?)?.whereType<Map>() ?? const [];
      for (final p in players) {
        final cObj = p['cardObj'] is Map ? Map<String, dynamic>.from(p['cardObj'] as Map) : null;
        final parsed = cObj == null ? PlayingCardWidget.parseCardString(p['card']?.toString()) : null;
        final rank = cObj != null ? cObj['rank']?.toString() : parsed?.rank;
        final suit = cObj != null ? cObj['suit']?.toString() : parsed?.suit;
        if (rank != null && suit != null) {
          _lcInitialCards.add('${g['round'] ?? 0}:${p['id']}:$rank$suit');
        }
      }
    }
    if (type == 'royalebattle' && g['state'] == 'reveal' && g['reveal'] is Map) {
      final rev = Map<String, dynamic>.from(g['reveal'] as Map);
      final redCards = (rev['redCards'] as List?)?.whereType<Map>().toList() ?? const [];
      final rKey = '${g['round'] ?? 0}:${rev['winSide']}:${redCards.map((c) => '${c['rank']}${c['suit']}').join()}';
      if (_revealKey != rKey) {
        _revealKey = rKey;
        _revealDoneTimer?.cancel();
        final fullDur = (g['revealDurationMs'] is num) ? (g['revealDurationMs'] as num).toInt() : 9000;
        final rem = (g['remainingMs'] is num) ? (g['remainingMs'] as num).toInt() : fullDur;
        final elapsed = (fullDur - rem).clamp(0, fullDur);
        _revealStartedAt = DateTime.now().millisecondsSinceEpoch - elapsed;
        final leftForFlip = _rbTotalFlipMs - elapsed;
        if (leftForFlip <= 100) {
          _revealDone = true;
        } else {
          _revealDone = false;
          _revealDoneTimer = Timer(Duration(milliseconds: leftForFlip), () {
            if (mounted) setState(() => _revealDone = true);
          });
        }
      }
    } else if (type == 'royalebattle') {
      _revealKey = null;
      _revealDone = false;
      _revealDoneTimer?.cancel();
    }
  }

  @override
  void initState() {
    super.initState();
    _syncClock(widget.game);
    _syncReveal(widget.game, isInit: true);
    _tpWasSeen = widget.teenPattiHand?['seen'] == true;
    _ticker = Timer.periodic(const Duration(milliseconds: 250), (_) {
      if (mounted && _localEndsAt > 0) setState(() {});
    });
  }

  @override
  void didUpdateWidget(covariant RoomGamePanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncClock(widget.game);
    if (oldWidget.game['type'] != widget.game['type']) {
      _rbSelected = null;
      _lcInitialCards.clear();
      _tpWasSeen = widget.teenPattiHand?['seen'] == true;
    }
    if (widget.game['type'] == 'royalebattle' && widget.game['state'] == 'reveal') {
      _rbSelected = null;
    }
    if (widget.teenPattiHand?['seen'] != true) {
      _tpWasSeen = false;
    }
    _syncReveal(widget.game);
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _revealDoneTimer?.cancel();
    super.dispose();
  }

  String _fmtK(num n) {
    if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1).replaceAll('.0', '')}m';
    if (n >= 1000) return '${(n / 1000).toStringAsFixed(1).replaceAll('.0', '')}k';
    return n.toInt().toString();
  }

  int _secsLeft() {
    if (_localEndsAt <= 0) return 0;
    final diff = ((_localEndsAt - DateTime.now().millisecondsSinceEpoch) / 1000).ceil();
    return diff > 0 ? diff : 0;
  }

  @override
  Widget build(BuildContext context) {
    final type = (widget.game['type'] ?? '').toString();
    final secs = _secsLeft();
    final size = MediaQuery.of(context).size;
    final compact = size.height < 740;
    final wideCats = size.width >= 440;

    if (widget.collapsed) return const SizedBox.shrink();

    if (type == 'royalebattle') return _buildRoyale(secs, compact, wideCats);
    if (type == 'lowcard') return _buildLowcard(secs, compact);
    if (type == 'dice') return _buildDice(secs, compact);
    if (type == 'teenpatti') return _buildTeenPatti(secs, compact);
    if (type == 'cricket') return _buildCricket(secs, compact);
    if (type == 'flappyrun') return _buildFlappy(secs, compact);
    if (type == 'baccarat') return BaccaratPanel(app: widget.app, game: widget.game, onCollapse: widget.onToggleCollapse);
    return const SizedBox.shrink();
  }

  Widget _gameHeader({
    required MigPalette pal,
    required int secs,
    required int totalSecs,
    required String title,
    required String pill,
    required String meta,
    bool pillGold = false,
    bool showStop = true,
    bool showCollapse = true,
    bool menuActive = false,
    VoidCallback? onMenuTap,
  }) {
    return Container(
      height: 32,
      padding: const EdgeInsets.only(left: 5, right: 4),
      decoration: BoxDecoration(
        color: pal.capsule,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: pal.border),
      ),
      child: Row(
        children: [
          _CountdownRing(secs: secs, total: totalSecs),
          const SizedBox(width: 6),
          Text(title, style: TextStyle(color: pal.ink, fontSize: 11, fontWeight: FontWeight.w800)),
          const SizedBox(width: 5),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
            decoration: BoxDecoration(
              color: pillGold ? const Color(0x33FBBF24) : const Color(0x2EF45B69),
              borderRadius: BorderRadius.circular(999),
            ),
            child: Text(
              pill,
              style: TextStyle(
                color: pillGold ? (pal.isDark ? _Mx.amber : const Color(0xFFB45309)) : (pal.isDark ? _Mx.redLight : const Color(0xFFDC2626)),
                fontSize: 8.5,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
          if (meta.isNotEmpty) ...[
            const SizedBox(width: 5),
            Expanded(
              child: Text(
                meta,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: pal.muted, fontSize: 9, fontWeight: FontWeight.w600),
              ),
            ),
          ] else
            const Spacer(),
          if (onMenuTap != null) ...[
            _circleIc(Icons.more_horiz_rounded, pal, onMenuTap, active: menuActive),
            const SizedBox(width: 3),
          ],
          if (showCollapse) _circleIc(Icons.keyboard_arrow_down_rounded, pal, widget.onToggleCollapse),
          if (showStop && widget.canStop) ...[
            const SizedBox(width: 3),
            _circleIc(Icons.close_rounded, pal, () => widget.onCommand('!stop')),
          ],
        ],
      ),
    );
  }

  Widget _circleIc(IconData icon, MigPalette pal, VoidCallback? onTap, {bool active = false}) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        width: 28,
        height: 28,
        decoration: BoxDecoration(color: active ? const Color(0xFF2563EB) : pal.raised, shape: BoxShape.circle),
        child: Icon(icon, size: 16, color: active ? Colors.white : pal.muted),
      ),
    );
  }

  // --- 1. EXACT MIGX ROYALE BATTLE GUI (Adaptive Light / Night) -------------
  Widget _buildRoyale(int secs, bool compact, bool wideCats) {
    final pal = MigPalette.of(context);
    final g = widget.game;
    final isBetting = g['state'] == 'betting';
    final rev = g['reveal'] is Map ? Map<String, dynamic>.from(g['reveal'] as Map) : null;
    final tallies = g['tallies'] is Map ? Map<String, dynamic>.from(g['tallies'] as Map) : const <String, dynamic>{};
    final histRaw = (g['history'] as List?)?.whereType<Map>().toList() ?? [];
    final hist = histRaw.reversed.take(18).toList();
    final sides = g['sides'] is Map ? Map<String, dynamic>.from(g['sides'] as Map) : const <String, dynamic>{};
    final cats = g['categories'] is Map ? Map<String, dynamic>.from(g['categories'] as Map) : const <String, dynamic>{};
    final redSide = sides['red'] is Map ? Map<String, dynamic>.from(sides['red'] as Map) : const <String, dynamic>{};
    final blueSide = sides['blue'] is Map ? Map<String, dynamic>.from(sides['blue'] as Map) : const <String, dynamic>{};
    final pool = (g['pool'] is num) ? (g['pool'] as num).toInt() : 0;
    final selInfo = _rbSelected != null ? _optLabels[_rbSelected] : null;
    final revealComplete = rev != null && _revealDone;
    final noWinners = revealComplete && (rev['noWinners'] == true || ((rev['winners'] as List?)?.isEmpty ?? true));

    // While the cards are being shown, the whole game area becomes the card stage.
    if (rev != null && !isBetting) {
      _rbLive = false;
      return _buildRoyaleReveal(pal, g, rev, secs, pool, revealComplete, noWinners);
    }

    return Container(
      color: pal.bg,
      padding: const EdgeInsets.fromLTRB(8, 4, 8, 4),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _gameHeader(
            pal: pal,
            secs: secs,
            totalSecs: _totalSecs,
            title: 'Game Arena',
            pill: isBetting
                ? 'Bets open'
                : revealComplete
                    ? (noWinners ? 'No one wins' : '${(rev['winSide'] ?? '').toString().toUpperCase()} wins')
                    : 'Revealing…',
            pillGold: revealComplete,
            meta: pool > 0 ? 'pool ${_fmtK(pool)}' : '',
            showStop: false,
            menuActive: _rbLive,
            onMenuTap: () => _showGameArenaMenu(pal, g),
          ),
          const SizedBox(height: 4),
          if (_rbLive) ..._liveScoreBlock(pal, g, pool) else ...[

          // Compact Last rounds bead road
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
            decoration: BoxDecoration(
              color: pal.card,
              borderRadius: BorderRadius.circular(9),
              border: Border.all(color: pal.isDark ? const Color(0x2E8B5CF6) : pal.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text('Last rounds', style: TextStyle(color: pal.ink, fontSize: 8.5, fontWeight: FontWeight.w700)),
                    const Spacer(),
                    Text('Red ${tallies['red'] ?? 0}', style: TextStyle(color: pal.isDark ? _Mx.redLight : _Mx.red, fontSize: 8.5, fontWeight: FontWeight.w800)),
                    Text(' · ', style: TextStyle(color: pal.muted, fontSize: 8.5)),
                    Text('Blue ${tallies['blue'] ?? 0}', style: TextStyle(color: pal.isDark ? _Mx.blueLight : _Mx.blue, fontSize: 8.5, fontWeight: FontWeight.w800)),
                    if ((tallies['streakCount'] is num) && (tallies['streakCount'] as num) > 1)
                      Text(
                        ' · ${tallies['streakSide'] == 'red' ? 'Red' : 'Blue'} ×${tallies['streakCount']}',
                        style: TextStyle(color: pal.isDark ? _Mx.amber : const Color(0xFFB45309), fontSize: 8.5, fontWeight: FontWeight.w800),
                      ),
                  ],
                ),
                const SizedBox(height: 3),
                if (hist.isEmpty)
                  Text('No rounds finished yet', style: TextStyle(color: pal.muted, fontSize: 8.5))
                else
                  Row(
                    children: List.generate(hist.length, (i) {
                      final h = hist[i];
                      final isRed = h['side'] == 'red';
                      final isLatest = i == 0;
                      return Container(
                        width: 12,
                        height: 12,
                        margin: const EdgeInsets.only(right: 3),
                        decoration: BoxDecoration(
                          color: isRed ? _Mx.red : _Mx.blue,
                          shape: BoxShape.circle,
                          border: isLatest ? Border.all(color: const Color(0xCCFACC15), width: 1.5) : null,
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          (h['handCode'] ?? '').toString(),
                          style: const TextStyle(color: Colors.white, fontSize: 6.5, fontWeight: FontWeight.w900),
                        ),
                      );
                    }),
                  ),
              ],
            ),
          ),

          const SizedBox(height: 4),

          // Red 1.8x vs Blue 1.8x Side Cards
          Row(
            children: [
              Expanded(child: _rbSideCard(pal, 'red', 'Red', pal.isDark ? _Mx.redLight : _Mx.red, pal.isDark ? const Color(0x1FEF4444) : const Color(0xFFFEF2F2), pal.isDark ? const Color(0x61EF4444) : const Color(0xFFFCA5A5), redSide, rev, isBetting, compact)),
              const SizedBox(width: 6),
              Expanded(child: _rbSideCard(pal, 'blue', 'Blue', pal.isDark ? _Mx.blueLight : _Mx.blue, pal.isDark ? const Color(0x1F3B82F6) : const Color(0xFFEFF6FF), pal.isDark ? const Color(0x613B82F6) : const Color(0xFF93C5FD), blueSide, rev, isBetting, compact)),
            ],
          ),

          const SizedBox(height: 4),

          // Single crisp 5-column Hand Category Row (fits <= 48% height on ALL screens!)
          Row(
            children: [
              Expanded(child: _rbCatTile(pal, 'jutt', 'Jutt', '2.5×', 'pair', cats, rev, isBetting)),
              const SizedBox(width: 3),
              Expanded(child: _rbCatTile(pal, 'color', 'Color', '10×', 'flush', cats, rev, isBetting)),
              const SizedBox(width: 3),
              Expanded(child: _rbCatTile(pal, 'run', 'Run', '15×', 'seq.', cats, rev, isBetting)),
              const SizedBox(width: 3),
              Expanded(child: _rbCatTile(pal, 'doublerun', '2×Run', '100×', 'pure', cats, rev, isBetting)),
              const SizedBox(width: 3),
              Expanded(child: _rbCatTile(pal, 'tirel', 'Tirel', '150×', 'trio', cats, rev, isBetting)),
            ],
          ),

          const SizedBox(height: 4),

          // Live Overlapped Bidding Strip
          _buildLiveBetsStrip(pal, g),

          const SizedBox(height: 4),

          // Compact 8-column Chip Bar
          Row(
            children: [
              ..._chips.map((ch) => Expanded(child: _chipPill(ch.$1, ch.$2))),
              Expanded(
                child: GestureDetector(
                  onTap: _promptCustomChip,
                  child: Container(
                    height: 21,
                    margin: const EdgeInsets.symmetric(horizontal: 1),
                    decoration: BoxDecoration(
                      color: _isCustomChip ? _Mx.coral : pal.raised,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    alignment: Alignment.center,
                    child: Text(_isCustomChip ? _fmtK(_rbChip) : 'Custom', style: TextStyle(color: _isCustomChip ? Colors.white : pal.ink, fontSize: 8.5, fontWeight: FontWeight.w700)),
                  ),
                ),
              ),
            ],
          ),

          const SizedBox(height: 4),

          // Compact 30px rounded-full Bet CTA
          SizedBox(
            height: 30,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: (selInfo != null && isBetting) ? _Mx.coral : pal.raised,
                foregroundColor: (selInfo != null && isBetting) ? Colors.white : pal.muted,
                disabledBackgroundColor: pal.raised,
                disabledForegroundColor: pal.muted,
                elevation: 0,
                padding: const EdgeInsets.symmetric(horizontal: 10),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
              ),
              onPressed: (selInfo != null && isBetting) ? () => widget.onCommand('!bet $_rbSelected $_rbChip') : null,
              child: Text(
                selInfo != null && isBetting
                    ? 'Bet $_rbChip on ${selInfo.$1} (${selInfo.$2})'
                    : isBetting
                        ? 'Tap an option, then bet'
                        : revealComplete
                            ? (noWinners ? 'No one wins' : '🏆 ${(rev['winSide'] ?? '').toString().toUpperCase()} won (${rev['winHandName'] ?? ''})')
                            : 'Revealing cards…',
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 10.5),
              ),
            ),
          ),
          ],
        ],
      ),
    );
  }

  /// Inline "Live score": who has bet what this round (opens from the ⋯ menu, closes with Close).
  List<Widget> _liveScoreBlock(MigPalette pal, Map<String, dynamic> g, int pool) {
    final list = ((g['bettorsSummary']) as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? const [];
    final nBets = (g['betCount'] is num) ? (g['betCount'] as num).toInt() : list.fold<int>(0, (a, x) => a + ((x['nBets'] is num) ? (x['nBets'] as num).toInt() : 1));
    String n(num v) => v.toInt().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',');
    return [
      Row(
        children: [
          Icon(Icons.leaderboard_outlined, size: 18, color: pal.ink),
          const SizedBox(width: 6),
          Text('Live score', style: TextStyle(color: pal.ink, fontSize: 16, fontWeight: FontWeight.w900)),
          const Spacer(),
          OutlinedButton.icon(
            onPressed: () => setState(() => _rbLive = false),
            icon: const Icon(Icons.close_rounded, size: 15),
            label: const Text('Close', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
            style: OutlinedButton.styleFrom(
              visualDensity: VisualDensity.compact,
              foregroundColor: pal.ink,
              side: BorderSide(color: pal.border),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
            ),
          ),
        ],
      ),
      const SizedBox(height: 6),
      Center(
        child: Text('Pool ${n(pool)} · ${list.length} bettor${list.length == 1 ? '' : 's'} · $nBets bet${nBets == 1 ? '' : 's'}',
            style: TextStyle(color: pal.muted, fontSize: 12, fontWeight: FontWeight.w600)),
      ),
      const SizedBox(height: 6),
      ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Container(
          color: pal.card,
          constraints: const BoxConstraints(maxHeight: 250),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                color: pal.isDark ? const Color(0x332563EB) : const Color(0xFFE3ECFB),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                child: Row(
                  children: [
                    Text('Bettor', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 13)),
                    const Spacer(),
                    Text('Stake', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 13)),
                  ],
                ),
              ),
              if (list.isEmpty)
                Padding(padding: const EdgeInsets.all(16), child: Text('No bets placed yet this round.', style: TextStyle(color: pal.muted, fontSize: 12.5)))
              else
                Flexible(
                  child: ListView.separated(
                    shrinkWrap: true,
                    padding: EdgeInsets.zero,
                    itemCount: list.length,
                    separatorBuilder: (_, _) => Divider(height: 1, color: pal.border),
                    itemBuilder: (_, i) {
                      final x = list[i];
                      final nm = (x['name'] ?? '').toString();
                      final av = x['avatar'] is Map ? Map<String, dynamic>.from(x['avatar'] as Map) : <String, dynamic>{};
                      final sides = (x['sides'] ?? x['parts'] ?? '').toString();
                      return Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                        child: Row(
                          children: [
                            MigAvatar(avatar: av, name: nm, size: 26),
                            const SizedBox(width: 8),
                            Expanded(
                              child: RichText(
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                text: TextSpan(
                                  style: TextStyle(color: pal.ink, fontSize: 13.5),
                                  children: [
                                    TextSpan(text: nm, style: const TextStyle(fontWeight: FontWeight.w800)),
                                    if (sides.isNotEmpty) TextSpan(text: '  on $sides', style: TextStyle(color: pal.muted, fontSize: 12.5, fontWeight: FontWeight.w600)),
                                  ],
                                ),
                              ),
                            ),
                            Text(n((x['total'] is num) ? x['total'] as num : 0), style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 13.5)),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 6),
      Center(child: Text('Bets 100–20k · double-tap a tile to bet in one go', style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w600))),
    ];
  }

  /// Full-space reveal: Red and Blue hands stacked, each with three big flipping cards.
  Widget _buildRoyaleReveal(MigPalette pal, Map<String, dynamic> g, Map<String, dynamic> rev, int secs, int pool, bool revealComplete, bool noWinners) {
    final size = MediaQuery.sizeOf(context);
    final stageH = size.height * 0.43;
    // header ~46, result bar ~46, paddings/labels ~ 2 * 54
    final perRow = (stageH - 46 - 46 - 24) / 2 - 54;
    final byHeight = perRow / 1.43;
    final byWidth = (size.width - 78) / 3;
    final cardW = (byHeight < byWidth ? byHeight : byWidth).clamp(28.0, 150.0);
    final cardH = cardW * 1.43;
    return Container(
      color: pal.bg,
      height: stageH,
      padding: const EdgeInsets.fromLTRB(8, 4, 8, 6),
      child: Column(
        children: [
          _gameHeader(
            pal: pal,
            secs: secs,
            totalSecs: _totalSecs,
            title: 'Game Arena',
            pill: revealComplete ? (noWinners ? 'No one wins' : '${(rev['winSide'] ?? '').toString().toUpperCase()} wins') : 'Revealing…',
            pillGold: revealComplete,
            meta: pool > 0 ? 'pool ${_fmtK(pool)}' : '',
            showStop: false,
            onMenuTap: () => _showGameArenaMenu(pal, g),
          ),
          const SizedBox(height: 6),
          Expanded(child: _rbBigSide('red', 'Red', pal.isDark ? _Mx.redLight : _Mx.red, pal.isDark ? const Color(0x1FEF4444) : const Color(0xFFFEF2F2), pal.isDark ? const Color(0x61EF4444) : const Color(0xFFFCA5A5), rev, revealComplete, cardW, cardH)),
          const SizedBox(height: 6),
          Expanded(child: _rbBigSide('blue', 'Blue', pal.isDark ? _Mx.blueLight : _Mx.blue, pal.isDark ? const Color(0x1F3B82F6) : const Color(0xFFEFF6FF), pal.isDark ? const Color(0x613B82F6) : const Color(0xFF93C5FD), rev, revealComplete, cardW, cardH)),
          const SizedBox(height: 6),
          Container(
            height: 40,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: revealComplete && !noWinners ? _Mx.amber.withValues(alpha: 0.18) : pal.raised,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Text(
              revealComplete
                  ? (noWinners ? 'No one wins' : '🏆 ${(rev['winSide'] ?? '').toString().toUpperCase()} won (${rev['winHandName'] ?? ''})')
                  : 'Revealing cards…',
              style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 14),
            ),
          ),
        ],
      ),
    );
  }

  Widget _rbBigSide(String key, String title, Color accent, Color bg, Color border, Map<String, dynamic> rev, bool revealComplete, double cardW, double cardH) {
    final winner = revealComplete && rev['winSide'] == key;
    final cardsKey = key == 'red' ? 'redCards' : 'blueCards';
    final handKey = key == 'red' ? 'redHand' : 'blueHand';
    final cards = (rev[cardsKey] as List?)?.whereType<Map>().toList() ?? [];
    final schedule = key == 'red' ? _rbRedSchedule : _rbBlueSchedule;
    final elapsed = (DateTime.now().millisecondsSinceEpoch - _revealStartedAt).clamp(0, 60000);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: winner ? _Mx.amber : border, width: winner ? 2.4 : 1.2),
        boxShadow: winner ? [BoxShadow(color: _Mx.amber.withValues(alpha: 0.45), blurRadius: 16)] : null,
      ),
      child: FittedBox(
       fit: BoxFit.scaleDown,
       child: Column(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(title, style: TextStyle(color: accent, fontWeight: FontWeight.w900, fontSize: 16)),
              const SizedBox(width: 8),
              Text(revealComplete ? (rev[handKey] ?? '').toString() : '…', style: TextStyle(color: _Mx.amber, fontWeight: FontWeight.w900, fontSize: 14)),
              if (winner) const Text('  🏆', style: TextStyle(fontSize: 16)),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: List.generate(cards.length, (idx) {
              final c = cards[idx];
              final sched = idx < schedule.length ? schedule[idx] : (delay: idx * 700, dur: 950);
              final already = revealComplete || elapsed >= sched.delay + sched.dur;
              final waitMs = (sched.delay - elapsed).clamp(0, 10000);
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                child: FlipPlayingCard(
                  key: ValueKey('rb_${_revealKey}_${key}_$idx'),
                  rank: (c['rank'] ?? '').toString(),
                  suit: (c['suit'] ?? '').toString(),
                  isRed: c['isRed'] == true,
                  width: cardW,
                  height: cardH,
                  delay: Duration(milliseconds: waitMs),
                  duration: Duration(milliseconds: sched.dur),
                  initialRevealed: already,
                ),
              );
            }),
          ),
        ],
      )),
    );
  }

  Widget _buildLiveBetsStrip(MigPalette pal, Map<String, dynamic> g) {
    final list = (g['bettorsSummary'] as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? const [];
    return Container(
      height: 22,
      padding: const EdgeInsets.symmetric(horizontal: 6),
      decoration: BoxDecoration(
        color: pal.isDark ? const Color(0x1A94A3B8) : pal.card,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: pal.border),
      ),
      child: list.isEmpty
          ? Align(
              alignment: Alignment.centerLeft,
              child: Text(
                'Live bids: No bets placed yet',
                style: TextStyle(color: pal.muted, fontSize: 8.5, fontWeight: FontWeight.w600),
              ),
            )
          : ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: list.length + 1,
              separatorBuilder: (_, _) => const SizedBox(width: 4),
              itemBuilder: (_, idx) {
                if (idx == 0) {
                  return Center(
                    child: Text(
                      'Bids (${list.length}):',
                      style: TextStyle(color: pal.muted, fontSize: 8.5, fontWeight: FontWeight.w800),
                    ),
                  );
                }
                final b = list[idx - 1];
                final isMine = widget.selfUserId != null && b['userId'] == widget.selfUserId;
                return Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                    decoration: BoxDecoration(
                      color: isMine
                          ? (pal.isDark ? const Color(0x2EF45B69) : const Color(0xFFFFF1F2))
                          : (pal.isDark ? const Color(0x2438BDF8) : const Color(0xFFEFF6FF)),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: isMine
                            ? (pal.isDark ? const Color(0x8CF45B69) : const Color(0xFFFDA4AF))
                            : (pal.isDark ? const Color(0x4738BDF8) : const Color(0xFFBFDBFE)),
                      ),
                    ),
                    child: RichText(
                      text: TextSpan(
                        style: TextStyle(
                          fontSize: 8.5,
                          fontWeight: FontWeight.w700,
                          color: isMine
                              ? (pal.isDark ? const Color(0xFFFECDD3) : const Color(0xFF9F1239))
                              : (pal.isDark ? const Color(0xFFE2E8F0) : const Color(0xFF1E3A8A)),
                        ),
                        children: [
                          TextSpan(
                            text: '${(b['name'] ?? '').toString().toLowerCase()} ',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              color: isMine
                                  ? (pal.isDark ? _Mx.coral : const Color(0xFFE11D48))
                                  : (pal.isDark ? const Color(0xFF38BDF8) : const Color(0xFF1D4ED8)),
                            ),
                          ),
                          TextSpan(text: (b['parts'] ?? '').toString()),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
    );
  }

  Widget _chipPill(int val, String label) {
    final active = _rbChip == val;
    return GestureDetector(
      onTap: () => setState(() => _rbChip = val),
      child: Container(
        height: 21,
        margin: const EdgeInsets.symmetric(horizontal: 1),
        decoration: BoxDecoration(
          color: active ? _Mx.coral : const Color(0x1FF45B69),
          borderRadius: BorderRadius.circular(999),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: TextStyle(
            color: active ? Colors.white : _Mx.coral,
            fontSize: 8.5,
            fontWeight: FontWeight.w800,
          ),
        ),
      ),
    );
  }

  void _onTapOption(String opt, bool isBetting) {
    if (!isBetting) return;
    final now = DateTime.now();
    if (_lastTapOpt == opt && now.difference(_lastTapAt).inMilliseconds < 420) {
      _lastTapOpt = null;
      widget.onCommand('!bet $opt $_rbChip');
      return;
    }
    _lastTapOpt = opt;
    _lastTapAt = now;
    setState(() => _rbSelected = opt);
  }

  Widget _rbSideCard(
    MigPalette pal,
    String key,
    String title,
    Color textAccent,
    Color bg,
    Color borderCol,
    Map<String, dynamic> sideData,
    Map<String, dynamic>? rev,
    bool isBetting,
    bool compact,
  ) {
    final selected = _rbSelected == key;
    final revealComplete = rev != null && _revealDone;
    final winner = revealComplete && rev['winSide'] == key;
    final count = (sideData['count'] is num) ? (sideData['count'] as num).toInt() : 0;
    final total = (sideData['total'] is num) ? (sideData['total'] as num).toInt() : 0;
    final cardsKey = key == 'red' ? 'redCards' : 'blueCards';
    final handKey = key == 'red' ? 'redHand' : 'blueHand';
    final cards = (rev?[cardsKey] as List?)?.whereType<Map>().toList() ?? [];
    final schedule = key == 'red' ? _rbRedSchedule : _rbBlueSchedule;
    final elapsed = rev != null ? (DateTime.now().millisecondsSinceEpoch - _revealStartedAt).clamp(0, 60000) : 0;

    return GestureDetector(
      onTap: () => _onTapOption(key, isBetting),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 140),
        padding: const EdgeInsets.fromLTRB(6, 4, 6, 4),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: winner ? _Mx.amber : (selected ? textAccent : borderCol),
            width: (selected || winner) ? 1.8 : 1.0,
          ),
        ),
        child: Column(
          children: [
            if (cards.isNotEmpty)
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(cards.length, (idx) {
                  final c = cards[idx];
                  final sched = idx < schedule.length ? schedule[idx] : (delay: idx * 700, dur: 950);
                  final already = revealComplete || elapsed >= sched.delay + sched.dur;
                  final waitMs = (sched.delay - elapsed).clamp(0, 10000);
                  return Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 2),
                    child: FlipPlayingCard(
                      key: ValueKey('rb_${_revealKey}_${key}_$idx'),
                      rank: (c['rank'] ?? '').toString(),
                      suit: (c['suit'] ?? '').toString(),
                      isRed: c['isRed'] == true,
                      width: 34,
                      height: 49,
                      delay: Duration(milliseconds: waitMs),
                      duration: Duration(milliseconds: sched.dur),
                      initialRevealed: already,
                    ),
                  );
                }),
              )
            else
              const _MigXCardFan(cardW: 16, cardH: 22),
            const SizedBox(height: 2),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(title, style: TextStyle(color: textAccent, fontWeight: FontWeight.w800, fontSize: 12)),
                const SizedBox(width: 4),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 0.5),
                  decoration: BoxDecoration(color: textAccent.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(999)),
                  child: Text('1.8×', style: TextStyle(color: textAccent, fontSize: 8.5, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            const SizedBox(height: 1),
            Text(
              rev != null
                  ? (revealComplete ? (rev[handKey] ?? '').toString() : 'Revealing…')
                  : count > 0
                      ? '${_fmtK(total)} in · $count bettor${count == 1 ? '' : 's'}'
                      : 'No bets yet',
              style: TextStyle(color: count > 0 ? textAccent : pal.muted, fontSize: 8.5, fontWeight: FontWeight.w600),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }

  Widget _rbCatTile(
    MigPalette pal,
    String key,
    String title,
    String mult,
    String sub,
    Map<String, dynamic> cats,
    Map<String, dynamic>? rev,
    bool isBetting,
  ) {
    final selected = _rbSelected == key;
    final winner = rev != null && _revealDone && rev['winHandKey'] == key;
    final c = cats[key] is Map ? Map<String, dynamic>.from(cats[key] as Map) : const <String, dynamic>{};
    final total = (c['total'] is num) ? (c['total'] as num).toInt() : 0;

    return GestureDetector(
      onTap: () => _onTapOption(key, isBetting),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
        decoration: BoxDecoration(
          color: selected ? (pal.isDark ? const Color(0xFF2C3144) : const Color(0xFFFFFBEB)) : (pal.isDark ? pal.raised : pal.card),
          borderRadius: BorderRadius.circular(9),
          border: Border.all(
            color: winner ? _Mx.amber : (selected ? const Color(0xFFF59E0B) : pal.border),
            width: (selected || winner) ? 1.5 : 1.0,
          ),
        ),
        child: Column(
          children: [
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 9)),
            const SizedBox(height: 1),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 0.5),
              decoration: BoxDecoration(color: const Color(0x2EFBBF24), borderRadius: BorderRadius.circular(999)),
              child: Text(mult, style: TextStyle(color: pal.isDark ? _Mx.amber : const Color(0xFFB45309), fontWeight: FontWeight.w800, fontSize: 8)),
            ),
            const SizedBox(height: 1),
            Text(
              total > 0 ? '$sub · ${_fmtK(total)}' : sub,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: pal.muted, fontSize: 7.5),
            ),
          ],
        ),
      ),
    );
  }

  void _promptCustomChip() {
    final ctrl = TextEditingController(text: '$_rbChip');
    ctrl.selection = TextSelection(baseOffset: 0, extentOffset: ctrl.text.length);
    String? error;
    int? parse(String input) {
      final raw = input.trim().toLowerCase().replaceAll(',', '').replaceAll(' ', '');
      final m = RegExp(r'^(\d+(?:\.\d+)?)([km])?$').firstMatch(raw);
      if (m == null) return null;
      final numVal = double.tryParse(m.group(1) ?? '') ?? 0;
      final suffix = m.group(2);
      final mult = suffix == 'm' ? 1000000 : suffix == 'k' ? 1000 : 1;
      return (numVal * mult).floor();
    }
    showDialog<void>(
      context: context,
      useRootNavigator: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          void submit() {
            final v = parse(ctrl.text);
            if (v == null || v < 500 || v > 500000) {
              setLocal(() => error = 'Enter 500 – 500,000 (e.g. 750, 50k, 500k)');
              return;
            }
            Navigator.of(ctx).pop();
            _rbChip = v; // static: survives the panel being unmounted while the keyboard is open
            if (mounted) setState(() {});
          }

          return AlertDialog(
            title: const Text('Custom Bet (500 – 500,000)'),
            content: TextField(
              controller: ctrl,
              autofocus: true,
              keyboardType: TextInputType.visiblePassword,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => submit(),
              decoration: InputDecoration(hintText: 'e.g. 750, 50k, 500k', errorText: error),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
              ElevatedButton(onPressed: submit, child: const Text('Set')),
            ],
          );
        },
      ),
    );
  }

  // --- 2. EXACT MIGX LOWCARD GREEN FELT TABLE (40x56px cards) ---------------
  Widget _buildLowcard(int secs, bool compact) {
    final pal = MigPalette.of(context);
    final g = widget.game;
    final state = (g['state'] ?? '').toString();
    final pot = (g['pot'] is num) ? (g['pot'] as num).toInt() : 0;
    final bet = (g['bet'] is num) ? (g['bet'] as num).toInt() : 10;
    final players = (g['players'] as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? [];
    final alive = players.where((p) => p['alive'] != false).length;

    // Only seated players get a button: Join while joining, Draw until they have drawn.
    final me = players.where((p) => p['id'] == widget.selfUserId).firstOrNull;
    final canJoin = state == 'joining' && me == null;
    final canDraw = state == 'drawing' && me != null && me['alive'] != false && me['drawn'] != true;
    final watchText = state == 'joining'
        ? 'Joined ✓ — waiting for players…'
        : me != null && me['drawn'] == true
            ? 'Already drawn ✓ — waiting for others'
            : "You're watching this game";

    return Container(
      color: pal.bg,
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _gameHeader(
            pal: pal,
            secs: secs,
            totalSecs: 20,
            title: 'Lowcard',
            pill: g['round'] != null && g['round'] != 0 ? 'Round ${g['round']}' : 'Joining',
            meta: '$alive left',
          ),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              gradient: const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [_Mx.feltTop, _Mx.feltBot]),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: _Mx.feltBorder, width: 1.4),
            ),
            child: Column(
              children: [
                Row(
                  children: [
                    _feltPill(g['round'] != null && g['round'] != 0 ? 'Round ${g['round']}' : 'Open'),
                    const Spacer(),
                    _feltPill('👥 $alive left'),
                    const SizedBox(width: 5),
                    _feltPill('Entry $bet · Pot 🪙 $pot'),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  alignment: WrapAlignment.center,
                  children: players.map((p) {
                    final isAlive = p['alive'] != false;
                    final cObj = p['cardObj'] is Map ? Map<String, dynamic>.from(p['cardObj'] as Map) : null;
                    final parsed = cObj == null ? PlayingCardWidget.parseCardString(p['card']?.toString()) : null;
                    final rank = cObj != null ? cObj['rank']?.toString() : parsed?.rank;
                    final suit = cObj != null ? cObj['suit']?.toString() : parsed?.suit;
                    final isRed = cObj != null ? cObj['isRed'] == true : (parsed?.isRed ?? false);
                    final isLowest = cObj?['isLowest'] == true;
                    final showBack = state == 'drawing' && isAlive && rank == null;
                    final uname = (p['name'] ?? '').toString();

                    return Opacity(
                      opacity: isAlive ? 1.0 : 0.45,
                      child: Container(
                        width: 96,
                        padding: const EdgeInsets.fromLTRB(6, 8, 6, 6),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.07),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
                        ),
                        child: Column(
                          children: [
                            if (rank != null && suit != null)
                              FlipPlayingCard(
                                key: ValueKey('lc_${g['round'] ?? 0}_${p['id']}_$rank$suit'),
                                rank: rank,
                                suit: suit,
                                isRed: isRed,
                                lowest: isLowest,
                                width: 48,
                                height: 70,
                                delay: const Duration(milliseconds: 60),
                                duration: const Duration(milliseconds: 850),
                                initialRevealed: _lcInitialCards.contains('${g['round'] ?? 0}:${p['id']}:$rank$suit'),
                              )
                            else if (showBack)
                              const PlayingCardWidget(faceDown: true, width: 48, height: 70)
                            else
                              PlayingCardWidget(emptySlot: true, slotLabel: isAlive ? '✓' : '💀', width: 48, height: 70),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Container(
                                  width: 18,
                                  height: 18,
                                  decoration: const BoxDecoration(color: Color(0xFF2B8A8E), shape: BoxShape.circle),
                                  alignment: Alignment.center,
                                  child: Text(uname.isNotEmpty ? uname[0].toUpperCase() : '?', style: const TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w900)),
                                ),
                                const SizedBox(width: 4),
                                Flexible(
                                  child: Text(uname, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 8),
                _feltPill('Lowest card is out'),
              ],
            ),
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: 36,
            child: canJoin || canDraw
                ? ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _Mx.coral,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                    ),
                    onPressed: () => widget.onCommand(canJoin ? '!j' : '!d'),
                    child: Text(canJoin ? 'Join LowCard ($bet)' : 'Draw Card', style: const TextStyle(fontWeight: FontWeight.w800)),
                  )
                : Center(child: Text(watchText, style: TextStyle(color: pal.muted, fontWeight: FontWeight.w700, fontSize: 12.5))),
          ),
        ],
      ),
    );
  }

  // --- 3. MIGX EMERALD DICE TABLE -------------------------------------------
  Widget _buildDice(int secs, bool compact) {
    final pal = MigPalette.of(context);
    final g = widget.game;
    final pot = (g['pot'] is num) ? (g['pot'] as num).toInt() : 0;
    final bet = (g['bet'] is num) ? (g['bet'] as num).toInt() : 10;
    final joined = (g['players'] as List?)?.whereType<Map>().any((p) => p['id'] == widget.selfUserId) ?? false;

    return Container(
      color: pal.bg,
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _gameHeader(pal: pal, secs: secs, totalSecs: 25, title: 'Dice', pill: 'Entry $bet', meta: 'pot ${_fmtK(pot)}'),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [_Mx.feltTop, _Mx.feltBot]),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: _Mx.feltBorder, width: 1.4),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _feltPill('🎲 2d6 Roll-Off'),
                _feltPill('Pot 🪙 $pot'),
              ],
            ),
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: 36,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: _Mx.coral,
                foregroundColor: Colors.white,
                disabledBackgroundColor: const Color(0xFF475569),
                disabledForegroundColor: Colors.white70,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
              ),
              onPressed: joined ? null : () => widget.onCommand('!dj'),
              child: Text(joined ? 'Already joined ✓' : 'Join & Roll ($bet)', style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          ),
        ],
      ),
    );
  }

  // --- 4. EXACT MIGX TEEN PATTI OVAL FELT TABLE (22x30.8px cards) -----------
  Widget _buildTeenPatti(int secs, bool compact) {
    final pal = MigPalette.of(context);
    final g = widget.game;
    final state = (g['state'] ?? '').toString();
    final pot = (g['pot'] is num) ? (g['pot'] as num).toInt() : 0;
    final stake = g['stake'] ?? g['currentStake'] ?? 10;
    final boot = g['boot'] ?? stake;
    final handCards = (widget.teenPattiHand?['cards'] as List?) ?? [];
    final seen = widget.teenPattiHand?['seen'] == true;

    return Container(
      color: pal.bg,
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _gameHeader(pal: pal, secs: secs, totalSecs: 25, title: 'Teen Patti', pill: 'Boot $boot', meta: 'pot ${_fmtK(pot)}'),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 14),
            decoration: BoxDecoration(
              gradient: const RadialGradient(colors: [Color(0xFF1F573D), Color(0xFF103223)], radius: 0.9),
              borderRadius: BorderRadius.circular(56),
              border: Border.all(color: _Mx.rail, width: 4),
            ),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.42),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: const Color(0x73FACC15)),
                      ),
                      child: Text('Pot $pot', style: const TextStyle(color: Color(0xFFFEF08A), fontWeight: FontWeight.w900, fontSize: 12)),
                    ),
                    const SizedBox(width: 8),
                    Text('Stake $stake', style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w700)),
                  ],
                ),
                const SizedBox(height: 10),
                if (handCards.isNotEmpty)
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(handCards.length, (idx) {
                      final c = handCards[idx];
                      if (!seen) {
                        return const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 2),
                          child: PlayingCardWidget(faceDown: true, width: 34, height: 49),
                        );
                      }
                      final rank = c is Map ? c['rank']?.toString() : PlayingCardWidget.parseCardString(c.toString())?.rank;
                      final suit = c is Map ? c['suit']?.toString() : PlayingCardWidget.parseCardString(c.toString())?.suit;
                      final isRed = c is Map ? c['isRed'] == true : (PlayingCardWidget.parseCardString(c.toString())?.isRed ?? false);
                      if (rank == null || suit == null) {
                        return const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 2),
                          child: PlayingCardWidget(faceDown: true, width: 34, height: 49),
                        );
                      }
                      return Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 2),
                        child: FlipPlayingCard(
                          key: ValueKey('tp_${idx}_$rank$suit'),
                          rank: rank,
                          suit: suit,
                          isRed: isRed,
                          width: 34,
                          height: 49,
                          delay: Duration(milliseconds: idx * 320),
                          duration: const Duration(milliseconds: 900),
                          initialRevealed: _tpWasSeen,
                        ),
                      );
                    }),
                  )
                else
                  const _MigXCardFan(cardW: 22, cardH: 30.8),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            alignment: WrapAlignment.center,
            children: state == 'joining'
                ? [
                    ((g['players'] as List?)?.whereType<Map>().any((p) => p['id'] == widget.selfUserId) ?? false)
                        ? _tpPillBtn('Already joined ✓', _Mx.coral, null)
                        : _tpPillBtn('Join ($boot)', _Mx.coral, () => widget.onCommand('!j'))
                  ]
                : [
                    _tpPillBtn('See', const Color(0xFF0EA5E9), () => widget.onCommand('!see')),
                    _tpPillBtn('Bet', _Mx.coral, () => widget.onCommand('!bet')),
                    _tpPillBtn('Raise', const Color(0xFFF59E0B), () => widget.onCommand('!raise')),
                    _tpPillBtn('Show', const Color(0xFF22C55E), () => widget.onCommand('!show')),
                    _tpPillBtn('Pack', const Color(0xFF334155), () => widget.onCommand('!pack')),
                  ],
          ),
        ],
      ),
    );
  }

  void _showGameArenaMenu(MigPalette pal, Map<String, dynamic> g) {
    final app = widget.app;
    showModalBottomSheet(
      context: context,
      backgroundColor: pal.card,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          final openOthers = (app?.openChats.values ?? []).where((s) => s.room.id != app?.activeChatRoomId).toList();
          final soundsOn = app?.gaSounds ?? true;
          final chatOn = app?.gaChatMsgs ?? true;

          return SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('YOUR ROOMS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: pal.muted, letterSpacing: 0.6)),
                  const SizedBox(height: 4),
                  if (openOthers.isEmpty)
                    Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text('No other open rooms', style: TextStyle(color: pal.muted, fontSize: 13)))
                  else
                    for (final s in openOthers.take(4))
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        leading: const Text('🎮', style: TextStyle(fontSize: 18)),
                        title: Text(s.room.name, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                        onTap: () {
                          Navigator.pop(ctx);
                          app?.switchToChat(s.room.id);
                        },
                      ),
                  const Divider(),
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.table_chart_outlined),
                    title: Text('Live score', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                    onTap: () {
                      Navigator.pop(ctx);
                      setState(() => _rbLive = true);
                    },
                  ),
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.monetization_on_outlined),
                    title: Text("Everyone's bets", style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                    onTap: () {
                      Navigator.pop(ctx);
                      _showEveryoneBetsDialog(pal, g);
                    },
                  ),
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.menu_book_outlined),
                    title: Text('Quick rules', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                    onTap: () {
                      Navigator.pop(ctx);
                      showDialog(
                        context: context,
                        builder: (dCtx) => AlertDialog(
                          title: const Text('Quick Rules — Game Arena'),
                          content: const Text(
                            '• Each round deals 3 cards to Red and 3 to Blue.\n'
                            '• Bet Red or Blue (1.8×) or predict the winning hand category (2.5× to 150×).\n'
                            '• Category bets pay ONLY when the winning side holds that hand.\n'
                            '• If nobody wins their bet, result shows "No one wins".',
                          ),
                          actions: [TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Got it'))],
                        ),
                      );
                    },
                  ),
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.help_outline_rounded),
                    title: Text('How to play — full guide', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                    onTap: () {
                      Navigator.pop(ctx);
                      showDialog(
                        context: context,
                        builder: (dCtx) => AlertDialog(
                          title: const Text('How to Play — Full Guide'),
                          content: const Text(
                            'Minimum bet: 500 coins.\n\n'
                            '1. Side Bets: Pick Red or Blue (1.8× payout).\n\n'
                            '2. Hand Multipliers (Highest → Lowest):\n'
                            '• Tirel (Trio): 150×\n'
                            '• Double Run (Pure Sequence): 100×\n'
                            '• Run (Sequence): 15×\n'
                            '• Color (Flush): 10×\n'
                            '• Jutt (Pair): 2.5×',
                          ),
                          actions: [TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Close'))],
                        ),
                      );
                    },
                  ),
                  const Divider(),
                  SwitchListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text('Game sounds', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                    value: soundsOn,
                    onChanged: (v) async {
                      await app?.setGaPref('sounds', v);
                      setS(() {});
                    },
                  ),
                  SwitchListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text('Game messages in chat', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                    value: chatOn,
                    onChanged: (v) async {
                      await app?.setGaPref('chat', v);
                      setS(() {});
                    },
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _showEveryoneBetsDialog(MigPalette pal, Map<String, dynamic> g) {
    final list = ((g['allBettors'] ?? g['bettorsSummary']) as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? const [];
    showDialog(
      context: context,
      builder: (dCtx) => AlertDialog(
        title: const Text("Everyone's Bets"),
        content: SizedBox(
          width: 300,
          child: list.isEmpty
              ? const Text('No bets placed yet this round.')
              : ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 320),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: list.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (_, i) {
                      final x = list[i];
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text((x['name'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                                  if ((x['parts'] ?? '').toString().isNotEmpty)
                                    Text((x['parts'] ?? '').toString(), style: TextStyle(fontSize: 12, color: pal.muted)),
                                ],
                              ),
                            ),
                            Text('${x['total'] ?? 0}', style: const TextStyle(fontWeight: FontWeight.w900)),
                          ],
                        ),
                      );
                    },
                  ),
                ),
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Close'))],
      ),
    );
  }

  // --- 5. CRICKET OVER CHALLENGE GUI ---------------------------------------
  Widget _buildCricket(int secs, bool compact) {
    final pal = MigPalette.of(context);
    final g = widget.game;
    final state = (g['state'] ?? 'joining').toString();
    final players = (g['players'] as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? const [];
    final bet = (g['bet'] is num) ? (g['bet'] as num).toInt() : 0;
    final pot = (g['pot'] is num) ? (g['pot'] as num).toInt() : 0;
    final maxBalls = (g['maxBalls'] is num) ? (g['maxBalls'] as num).toInt() : 6;
    final me = players.where((p) => p['id'] == widget.selfUserId).firstOrNull;
    final canJoin = state == 'joining' && me == null;
    final batting = state == 'batting';
    final canBat = batting && me != null && me['out'] != true && me['batted'] != true;

    return Container(
      color: pal.bg,
      padding: const EdgeInsets.fromLTRB(8, 6, 8, 6),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _gameHeader(
            pal: pal,
            secs: secs,
            totalSecs: _totalSecs,
            title: 'Cricket',
            pill: g['isSuperOver'] == true ? 'Super Over' : (state == 'joining' ? 'Bet $bet' : 'Ball ${g['ball'] ?? 0}/$maxBalls'),
            meta: '${players.length} players · pot ${_fmtK(pot)}',
          ),
          const SizedBox(height: 6),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [_Mx.feltTop, _Mx.feltBot]),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: _Mx.feltBorder),
            ),
            child: Column(
              children: [
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  alignment: WrapAlignment.center,
                  children: players.map((p) {
                    final isTurn = batting && p['out'] != true && p['batted'] != true;
                    final isOut = p['out'] == true;
                    return Container(
                      width: 136,
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                      decoration: BoxDecoration(
                        color: isTurn ? const Color(0x30FACC15) : Colors.white.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: isTurn ? const Color(0xFFFDE047) : Colors.white24),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text((p['name'] ?? '').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 11.5)),
                              ),
                              if (isOut)
                                const Text('OUT', style: TextStyle(color: Color(0xFFFCA5A5), fontSize: 9.5, fontWeight: FontWeight.w900))
                              else if (isTurn)
                                const Text('🏏', style: TextStyle(fontSize: 11)),
                            ],
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '${p['runs'] ?? 0} runs · ${p['balls'] ?? 0}/$maxBalls balls${(p['lastShot'] ?? '') == '' ? '' : '\n${p['lastShot']}'}',
                            style: const TextStyle(color: Colors.white70, fontSize: 10.5, fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                    );
                  }).toList(),
                ),
                if ((g['lastOutcome'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text((g['lastOutcome'] ?? '').toString(), style: const TextStyle(color: Color(0xFFFEF08A), fontSize: 11, fontWeight: FontWeight.w800), textAlign: TextAlign.center),
                ],
              ],
            ),
          ),
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (canJoin)
                _tpPillBtn('Join Cricket ($bet)', _Mx.coral, () => widget.onCommand('!j'))
              else if (canBat)
                _tpPillBtn('🏏 Swing Bat', _Mx.coral, () => widget.onCommand('!bat'))
              else
                Text(
                  state == 'joining'
                      ? 'Joined — waiting for toss…'
                      : (me?['out'] == true ? 'You are out' : (me?['batted'] == true ? 'Shot played — next ball soon' : 'Match in progress')),
                  style: TextStyle(color: pal.muted, fontSize: 11.5, fontWeight: FontWeight.w700),
                ),
            ],
          ),
        ],
      ),
    );
  }


  // --- 6. FLAPPY RUN: pick a bet, then everyone flies the same course ---------
  Widget _flBoard(MigPalette pal, List<Map<String, dynamic>> players, {int maxRows = 8}) {
    final top = players.fold<int>(1, (m, p) => math.max(m, (p['score'] is num) ? (p['score'] as num).toInt() : 0));
    final rows = players.take(maxRows).toList();
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (int i = 0; i < rows.length; i++)
          Builder(builder: (_) {
            final p = rows[i];
            final sc = (p['score'] is num) ? (p['score'] as num).toInt() : 0;
            final mine = p['id'] == widget.selfUserId;
            final dead = p['dead'] == true;
            return Opacity(
              opacity: dead ? 0.62 : 1,
              child: Container(
                margin: const EdgeInsets.only(top: 3),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: mine ? const Color(0x33F45B69) : const Color(0x1F94A3B8),
                  borderRadius: BorderRadius.circular(10),
                  border: mine ? Border.all(color: const Color(0x8CF45B69)) : null,
                ),
                child: Row(
                  children: [
                    SizedBox(width: 18, child: Text('${i + 1}', style: TextStyle(color: pal.muted, fontSize: 11, fontWeight: FontWeight.w900))),
                    SizedBox(
                      width: 86,
                      child: Text('${p['name'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontSize: 11.5, fontWeight: FontWeight.w700)),
                    ),
                    Expanded(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(99),
                        child: LinearProgressIndicator(
                          value: math.max(0.04, sc / top).toDouble(),
                          minHeight: 7,
                          backgroundColor: const Color(0x4094A3B8),
                          valueColor: const AlwaysStoppedAnimation(Color(0xFF22C55E)),
                        ),
                      ),
                    ),
                    SizedBox(
                      width: 52,
                      child: Text('$sc${dead ? ' 💥' : ''}', textAlign: TextAlign.right, style: TextStyle(color: pal.ink, fontSize: 12, fontWeight: FontWeight.w900)),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _buildFlappy(int secs, bool compact) {
    final pal = MigPalette.of(context);
    final g = widget.game;
    final state = (g['state'] ?? '').toString();
    final players = (g['players'] as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? <Map<String, dynamic>>[];
    final me = players.where((p) => p['id'] == widget.selfUserId).firstOrNull;
    final pot = (g['pot'] is num) ? (g['pot'] as num).toInt() : 0;
    final roomId = (g['roomId'] is num) ? (g['roomId'] as num).toInt() : 0;
    final flying = state == 'playing' && me != null && me['dead'] != true;
    final pill = state == 'betting' ? 'Bets open' : state == 'playing' ? (flying ? 'You are flying' : 'Race live') : 'Finished';

    Widget body;
    if (state == 'betting') {
      final bet = (g['bet'] is num) ? (g['bet'] as num).toInt() : 500;
      body = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF0EA5E9), Color(0xFF22C55E)]),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                const Text('🐤', style: TextStyle(fontSize: 32)),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Everyone plays for ${_fmtK(bet)}', style: const TextStyle(color: Colors.white, fontSize: 13.5, fontWeight: FontWeight.w900)),
                      const Text('Highest score takes the pot. Tap to flap.', style: TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w600)),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: 38,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: _Mx.coral,
                foregroundColor: Colors.white,
                disabledBackgroundColor: const Color(0xFF475569),
                disabledForegroundColor: Colors.white70,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
              ),
              onPressed: me != null ? null : () => widget.onCommand('!fjoin'),
              child: Text(me != null ? 'Joined ✓ — ${_fmtK((me['bet'] as num?) ?? 0)} in' : '🐤 Join for ${_fmtK(bet)}', style: const TextStyle(fontWeight: FontWeight.w900)),
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 5,
            runSpacing: 4,
            children: [
              for (final p in players)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: p['id'] == widget.selfUserId ? const Color(0x33F45B69) : const Color(0x2294A3B8),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text('${p['name']}', style: TextStyle(color: pal.ink, fontSize: 10.5, fontWeight: FontWeight.w800)),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Center(child: Text('Needs 2+ flyers · winner takes the pot', style: TextStyle(color: pal.muted, fontSize: 10, fontWeight: FontWeight.w600))),
        ],
      );
    } else if (state == 'playing') {
      final receivedAt = (g['_receivedAt'] is num) ? (g['_receivedAt'] as num).toInt() : DateTime.now().millisecondsSinceEpoch;
      final startsIn = (g['startsInMs'] is num) ? (g['startsInMs'] as num).toInt() : 0;
      final startAt = receivedAt + startsIn;
      final seed = (g['seed'] is num) ? (g['seed'] as num).toInt() : 0;
      // Rejoining a run that is already under way means you have crashed out of it.
      final late = me != null && startsIn < -800 && me['dead'] != true;
      final canvasH = math.max(260.0, MediaQuery.of(context).size.height * 0.75 - 32 - 26 - 3 * 27 - 8);
      body = Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (me != null)
            SizedBox(
              height: canvasH,
              child: AspectRatio(
                aspectRatio: 3 / 4,
                child: FlappyRunView(
                  key: ValueKey('flappy_$seed'),
                  seed: seed,
                  startAtMs: startAt,
                  startDead: me['dead'] == true || late,
                  initialScore: (me['score'] as num?)?.toInt() ?? 0,
                  onScore: (sc) => widget.app?.reportFlappy(roomId, sc, false),
                  onDead: (sc) => widget.app?.reportFlappy(roomId, sc, true),
                ),
              ),
            )
          else
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 16),
              decoration: BoxDecoration(color: const Color(0x2294A3B8), borderRadius: BorderRadius.circular(14)),
              child: Center(child: Text('🐤 Race in progress — watch the scores climb', style: TextStyle(color: pal.ink, fontSize: 12.5, fontWeight: FontWeight.w800))),
            ),
          const SizedBox(height: 4),
          _flBoard(pal, players, maxRows: 3),
        ],
      );
    } else {
      final r = g['result'] is Map ? Map<String, dynamic>.from(g['result'] as Map) : const <String, dynamic>{};
      body = Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Text(
              '🏆 ${r['winnerName'] ?? '—'} wins ${_fmtK((r['won'] as num?) ?? 0)} with a score of ${r['score'] ?? 0}',
              textAlign: TextAlign.center,
              style: const TextStyle(color: Color(0xFFB45309), fontSize: 13.5, fontWeight: FontWeight.w900),
            ),
          ),
          _flBoard(pal, players),
        ],
      );
    }

    return Container(
      color: pal.bg,
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 8),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _gameHeader(
            pal: pal,
            secs: secs,
            totalSecs: _totalSecs,
            title: 'Flappy Run',
            pill: pill,
            meta: pot > 0 ? 'pot ${_fmtK(pot)}' : '',
            pillGold: state == 'result',
            showCollapse: !flying,
          ),
          const SizedBox(height: 8),
          body,
        ],
      ),
    );
  }

  Widget _tpPillBtn(String label, Color bg, VoidCallback? onTap) {
    return ElevatedButton(
      style: ElevatedButton.styleFrom(
        backgroundColor: bg,
        foregroundColor: Colors.white,
        disabledBackgroundColor: const Color(0xFF475569),
        disabledForegroundColor: Colors.white70,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        minimumSize: const Size(0, 32),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
      ),
      onPressed: onTap,
      child: Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
    );
  }

  Widget _feltPill(String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.30),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: Colors.white.withValues(alpha: 0.15)),
      ),
      child: Text(text, style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800)),
    );
  }
}
