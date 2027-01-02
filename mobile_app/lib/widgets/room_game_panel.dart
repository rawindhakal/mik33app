import '../core/server_files.dart';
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
  static const coral = Color(0xFFFF2E63);
  static const red = Color(0xFFDC2626);
  static const redLight = Color(0xFFF87171);
  static const blue = Color(0xFF2563EB);
  static const blueLight = Color(0xFF60A5FA);
  static const amber = Color(0xFFFCD34D);
  static const feltTop = Color(0xFF1C4C36);
  static const feltBot = Color(0xFF113122);
  static const feltBorder = Color(0xFF2B6047);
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
      child: ServerImage('cards/$rank${suitFile[suit] ?? 'S'}.png',
          fit: BoxFit.fill,
          // Until the picture has arrived the card can still be read.
          fallback: Center(child: Text('$rank$suit', style: TextStyle(fontWeight: FontWeight.w900, fontSize: width * 0.34, color: suit == '♥' || suit == '♦' ? const Color(0xFFDC2626) : Colors.black)))),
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
              color: pillGold ? const Color(0x33FBBF24) : const Color(0x2EFF2E63),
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
                                  style: TextStyle(fontFamily: 'PlusJakartaSans', color: pal.ink, fontSize: 13.5),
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
                          ? (pal.isDark ? const Color(0x2EFF2E63) : const Color(0xFFFFF1F2))
                          : (pal.isDark ? const Color(0x2438BDF8) : const Color(0xFFEFF6FF)),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: isMine
                            ? (pal.isDark ? const Color(0x8CFF2E63) : const Color(0xFFFDA4AF))
                            : (pal.isDark ? const Color(0x4738BDF8) : const Color(0xFFBFDBFE)),
                      ),
                    ),
                    child: RichText(
                      text: TextSpan(
                        style: TextStyle(fontFamily: 'PlusJakartaSans', 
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
          color: active ? _Mx.coral : const Color(0x1FFF2E63),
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
                // Up to 8 players: normal seats. 9-20: small cards, all visible. More than 20: the grid scrolls.
                Builder(builder: (context) {
                  final compact = players.length > 8;
                  final scrolls = players.length > 20;
                  final cw = compact ? 30.0 : 48.0;
                  final ch = compact ? 43.0 : 70.0;
                  final seatW = compact ? 58.0 : 96.0;
                  final grid = Wrap(
                  spacing: compact ? 5 : 8,
                  runSpacing: compact ? 5 : 8,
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
                        width: seatW,
                        padding: compact ? const EdgeInsets.fromLTRB(2, 4, 2, 3) : const EdgeInsets.fromLTRB(6, 8, 6, 6),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.07),
                          borderRadius: BorderRadius.circular(compact ? 9 : 12),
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
                                width: cw,
                                height: ch,
                                delay: const Duration(milliseconds: 60),
                                duration: const Duration(milliseconds: 850),
                                initialRevealed: _lcInitialCards.contains('${g['round'] ?? 0}:${p['id']}:$rank$suit'),
                              )
                            else if (showBack)
                              PlayingCardWidget(faceDown: true, width: cw, height: ch)
                            else
                              PlayingCardWidget(emptySlot: true, slotLabel: isAlive ? '✓' : '💀', width: cw, height: ch),
                            SizedBox(height: compact ? 3 : 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                if (!compact) Container(
                                  width: 18,
                                  height: 18,
                                  decoration: const BoxDecoration(color: Color(0xFF2B8A8E), shape: BoxShape.circle),
                                  alignment: Alignment.center,
                                  child: Text(uname.isNotEmpty ? uname[0].toUpperCase() : '?', style: const TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w900)),
                                ),
                                if (!compact) const SizedBox(width: 4),
                                Flexible(
                                  child: Text(uname, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white, fontSize: compact ? 9 : 11, fontWeight: FontWeight.w700)),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                );
                  return scrolls
                      ? ConstrainedBox(constraints: const BoxConstraints(maxHeight: 250), child: SingleChildScrollView(child: grid))
                      : grid;
                }),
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
  // --- TEEN PATTI: felt table with seats, turn banner, "You" row, action buttons, result banner ----
  ({String rank, String suit, bool isRed})? _tpCardOf(dynamic c) {
    if (c is Map) {
      final r = c['rank']?.toString();
      final st = c['suit']?.toString();
      if (r == null || st == null) return null;
      return (rank: r, suit: st, isRed: c['isRed'] == true || st == '♥' || st == '♦');
    }
    return PlayingCardWidget.parseCardString(c?.toString());
  }

  /// Name of a 3-card hand, same names as the server (Tirel, Double Run, Run, Color, Jutt, High Card).
  String _tpHandName(List<({String rank, String suit, bool isRed})> cards) {
    if (cards.length != 3) return '';
    const order = {'2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14};
    final v = cards.map((c) => order[c.rank] ?? 0).toList()..sort();
    final sameSuit = cards.every((c) => c.suit == cards.first.suit);
    final trail = v[0] == v[1] && v[1] == v[2];
    final seq = (v[1] == v[0] + 1 && v[2] == v[1] + 1) || (v[0] == 2 && v[1] == 3 && v[2] == 14);
    if (trail) return 'Tirel';
    if (seq && sameSuit) return 'Double Run';
    if (seq) return 'Run';
    if (sameSuit) return 'Color';
    if (v[0] == v[1] || v[1] == v[2]) return 'Jutt';
    return 'High Card';
  }

  Widget _tpTag(String text, Color bg, Color fg) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
        child: Text(text, style: TextStyle(color: fg, fontSize: 10.5, fontWeight: FontWeight.w800, height: 1.25)),
      );

  Widget _tpCoin(String text, {Color color = Colors.white}) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(width: 13, height: 13, alignment: Alignment.center, decoration: const BoxDecoration(shape: BoxShape.circle, color: Color(0xFFF5A524)), child: const Text('\$', style: TextStyle(fontSize: 8.5, fontWeight: FontWeight.w900, color: Colors.white, height: 1))),
          const SizedBox(width: 3),
          Text(text, style: TextStyle(color: color, fontSize: 11.5, fontWeight: FontWeight.w800)),
        ],
      );

  /// Avatar with a green ring (and the seconds left) while it is that player's turn.
  Widget _tpAvatar(Map<String, dynamic> p, double size, bool turn, int secs) {
    final av = p['avatar'] is Map ? Map<String, dynamic>.from(p['avatar'] as Map) : <String, dynamic>{};
    final nm = (p['name'] ?? '').toString();
    return SizedBox(
      width: size + 8,
      height: size + 8,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            width: size + 8,
            height: size + 8,
            decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: turn ? const Color(0xFF22C55E) : Colors.white24, width: turn ? 3 : 2)),
          ),
          MigAvatar(avatar: av, name: nm, size: size),
          if (turn)
            Positioned(
              top: -2,
              left: -2,
              child: Container(
                width: 22,
                height: 22,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: secs <= 5 ? const Color(0xFFEF4444) : const Color(0xFF0F2E1E), shape: BoxShape.circle, border: Border.all(color: const Color(0xFF22C55E), width: 1.6)),
                child: Text('$secs', style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w900, height: 1)),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildTeenPatti(int secs, bool compact) {
    final pal = MigPalette.of(context);
    final g = widget.game;
    final state = (g['state'] ?? '').toString();
    final pot = (g['pot'] is num) ? (g['pot'] as num).toInt() : 0;
    final boot = (g['boot'] is num) ? (g['boot'] as num).toInt() : 0;
    final stake = (g['stake'] is num) ? (g['stake'] as num).toInt() : boot;
    final callAmt = (g['callAmt'] is num) ? (g['callAmt'] as num).toInt() : stake;
    final raiseAmt = (g['raiseAmt'] is num) ? (g['raiseAmt'] as num).toInt() : stake * 2;
    final players = (g['players'] as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? const <Map<String, dynamic>>[];
    final activeCount = (g['activeCount'] is num) ? (g['activeCount'] as num).toInt() : players.length;
    final turnId = g['turnUserId'];
    final turnName = (g['turnName'] ?? '').toString();
    final result = g['result'] is Map ? Map<String, dynamic>.from(g['result'] as Map) : null;
    final selfId = widget.selfUserId;
    final me = players.where((p) => p['id'] == selfId).firstOrNull;
    final others = players.where((p) => p['id'] != selfId).toList();
    final joining = state == 'joining';
    final playing = state == 'playing';
    final finished = state == 'finished' && result != null;
    final myTurn = playing && turnId != null && turnId == selfId;
    final seen = widget.teenPattiHand?['seen'] == true;
    final handCards = ((widget.teenPattiHand?['cards'] as List?) ?? const []).map(_tpCardOf).whereType<({String rank, String suit, bool isRed})>().toList();
    final myPacked = me?['packed'] == true;
    final handsById = <dynamic, Map<String, dynamic>>{
      if (result != null) for (final h in (result['hands'] as List? ?? const []).whereType<Map>()) h['id']: Map<String, dynamic>.from(h),
    };
    List<({String rank, String suit, bool isRed})> cardsOf(Map<String, dynamic>? h) =>
        ((h?['cards'] as List?) ?? const []).map(_tpCardOf).whereType<({String rank, String suit, bool isRed})>().toList();

    Widget fan(List<({String rank, String suit, bool isRed})> cards, {double w = 26, double h = 37}) {
      if (cards.isEmpty) {
        return SizedBox(
          width: w * 2.1,
          height: h,
          child: Stack(children: [
            for (var i = 0; i < 3; i++) Positioned(left: i * (w * 0.55), child: PlayingCardWidget(faceDown: true, width: w, height: h)),
          ]),
        );
      }
      return Row(mainAxisSize: MainAxisSize.min, children: [
        for (final c in cards) Padding(padding: const EdgeInsets.symmetric(horizontal: 1.5), child: PlayingCardWidget(rank: c.rank, suit: c.suit, isRed: c.isRed, width: w, height: h)),
      ]);
    }

    Widget seat(Map<String, dynamic> p) {
      final isTurn = playing && turnId == p['id'];
      final packed = p['packed'] == true;
      final h = handsById[p['id']];
      final shown = finished && h != null ? cardsOf(h) : const <({String rank, String suit, bool isRed})>[];
      final put = (p['put'] is num) ? (p['put'] as num).toInt() : 0;
      return Opacity(
        opacity: packed ? 0.45 : 1,
        child: Container(
          width: 118,
          padding: const EdgeInsets.fromLTRB(6, 6, 6, 6),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: isTurn ? 0.20 : 0.08),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: isTurn ? const Color(0xFF86EFAC) : Colors.white24),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  _tpAvatar(p, 30, isTurn, secs),
                  const SizedBox(width: 6),
                  fan(shown, w: 24, h: 34),
                ],
              ),
              const SizedBox(height: 4),
              Text((p['name'] ?? '').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 12.5)),
              const SizedBox(height: 2),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (finished && h != null)
                    _tpTag((h['handName'] ?? '').toString(), const Color(0xFF111827), Colors.white)
                  else if (packed)
                    _tpTag('packed', const Color(0xFF475569), Colors.white)
                  else if (playing)
                    _tpTag(p['seen'] == true ? 'seen' : 'blind', p['seen'] == true ? const Color(0xFFD97706) : const Color(0xFFF59E0B), Colors.white),
                  if (put > 0) ...[const SizedBox(width: 5), _tpCoin(_fmtK(put))],
                ],
              ),
            ],
          ),
        ),
      );
    }

    // Result banner texts
    String bannerText = '';
    bool iWon = false;
    if (finished) {
      iWon = result['winnerId'] == selfId;
      final take = (result['take'] is num) ? (result['take'] as num).toInt() : 0;
      final myPut = (me?['put'] is num) ? (me!['put'] as num).toInt() : 0;
      bannerText = iWon ? 'You took the ${_fmtK(take)} pot · +${_fmtK((take - myPut).clamp(0, 1 << 40))}' : '${result['winnerName']} took the ${_fmtK(take)} pot';
    }

    final secsFor = secs;
    final myHand = finished ? cardsOf(handsById[selfId]) : (seen ? handCards : const <({String rank, String suit, bool isRed})>[]);
    final myHandName = _tpHandName(finished && myHand.isEmpty ? const [] : (myHand.isNotEmpty ? myHand : (finished ? handCards : const [])));

    Widget actionBtn(String top, String? sub, Color bg, VoidCallback? onTap, {IconData? icon}) => Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 3),
            child: Material(
              color: onTap == null ? pal.raised : bg,
              borderRadius: BorderRadius.circular(16),
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: onTap,
                child: Container(
                  height: 50,
                  alignment: Alignment.center,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(top, textAlign: TextAlign.center, style: TextStyle(color: onTap == null ? pal.muted : Colors.white, fontWeight: FontWeight.w900, fontSize: 13.5, height: 1.1)),
                      if (sub != null)
                        Row(mainAxisSize: MainAxisSize.min, children: [
                          if (icon != null) ...[Icon(icon, size: 11, color: onTap == null ? pal.muted : Colors.white70), const SizedBox(width: 3)],
                          Text(sub, style: TextStyle(color: onTap == null ? pal.muted : Colors.white.withValues(alpha: 0.9), fontWeight: FontWeight.w700, fontSize: 11.5, height: 1.1)),
                        ]),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );

    String status;
    if (joining) {
      status = me == null ? 'Tap Join to take a seat' : 'You are in — waiting for players';
    } else if (finished) {
      status = 'Hand over — next hand starts soon';
    } else if (myPacked) {
      status = 'You packed — watching this hand';
    } else if (myTurn) {
      status = 'Your turn — pick an action';
    } else {
      status = seen ? 'Seen — waiting for $turnName' : 'Playing blind — waiting for $turnName';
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
            totalSecs: joining ? 25 : 20,
            title: 'Teen Patti',
            pill: 'Boot $boot',
            meta: '${players.length}/${players.length} in · pot ${_fmtK(pot)}',
            showStop: false,
            onMenuTap: () => _showTpMenu(pal),
          ),
          const SizedBox(height: 4),
          // Felt table
          Container(
            padding: const EdgeInsets.fromLTRB(8, 10, 8, 8),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF2E8B57), Color(0xFF14532D)], begin: Alignment.topCenter, end: Alignment.bottomCenter),
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              children: [
                if (others.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Text(joining ? 'Waiting for opponents…' : 'No opponents', style: const TextStyle(color: Colors.white70, fontSize: 12.5, fontWeight: FontWeight.w700)),
                  )
                else
                  Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: [for (final p in others) seat(p)]),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.35), borderRadius: BorderRadius.circular(999), border: Border.all(color: const Color(0x66FACC15))),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('💰', style: TextStyle(fontSize: 18)),
                      const SizedBox(width: 6),
                      Text(pot.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ','), style: const TextStyle(color: Color(0xFFFEF08A), fontWeight: FontWeight.w900, fontSize: 20)),
                    ],
                  ),
                ),
                const SizedBox(height: 3),
                Text(finished ? 'Hand over' : (joining ? 'boot $boot each' : 'stake $stake'), style: const TextStyle(color: Colors.white70, fontSize: 12, fontWeight: FontWeight.w700)),
              ],
            ),
          ),
          const SizedBox(height: 6),
          // Turn / result banner
          if (finished)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(color: iWon ? const Color(0xFFFEF3C7) : pal.raised, borderRadius: BorderRadius.circular(14), border: iWon ? Border.all(color: const Color(0xFFFCD34D)) : null),
              child: Row(
                children: [
                  if (iWon) const Padding(padding: EdgeInsets.only(right: 8), child: Text('🏆', style: TextStyle(fontSize: 22))),
                  Expanded(child: Text(bannerText, style: TextStyle(color: iWon ? const Color(0xFF92400E) : pal.ink, fontWeight: FontWeight.w900, fontSize: 14))),
                  const Text('🎉', style: TextStyle(fontSize: 20)),
                ],
              ),
            )
          else if (playing)
            Container(
              height: 36,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: myTurn ? const Color(0xFFDCFCE7) : const Color(0xFFE6EEFB),
                borderRadius: BorderRadius.circular(14),
                border: myTurn ? Border.all(color: const Color(0xFF86EFAC)) : null,
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.play_arrow_rounded, size: 20, color: myTurn ? const Color(0xFF15803D) : const Color(0xFF1D4ED8)),
                  const SizedBox(width: 4),
                  Text(myTurn ? 'Your turn!' : "$turnName's turn", style: TextStyle(color: myTurn ? const Color(0xFF15803D) : const Color(0xFF1D4ED8), fontWeight: FontWeight.w900, fontSize: 15)),
                ],
              ),
            ),
          if (me != null) ...[
            const SizedBox(height: 6),
            // "You" row
            Container(
              padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
              decoration: BoxDecoration(
                color: iWon ? const Color(0xFFFEF3C7) : (myTurn ? const Color(0xFFE6F6EA) : pal.card),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: iWon ? const Color(0xFFFCD34D) : (myTurn ? const Color(0xFF86EFAC) : pal.border), width: myTurn || iWon ? 1.6 : 1),
              ),
              child: Row(
                children: [
                  Stack(clipBehavior: Clip.none, children: [
                    _tpAvatar(me, 40, myTurn, secsFor),
                    if (iWon) const Positioned(top: -10, right: -6, child: Text('🏆', style: TextStyle(fontSize: 18))),
                  ]),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(children: [
                          Text('You', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w900)),
                          const SizedBox(width: 6),
                          if (myPacked) _tpTag('packed', const Color(0xFF475569), Colors.white) else if (playing || finished) _tpTag(seen || finished ? 'seen' : 'blind', const Color(0xFFF59E0B), Colors.white),
                        ]),
                        const SizedBox(height: 3),
                        Wrap(
                          spacing: 6,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            _tpCoin('in ${(me['put'] is num) ? (me['put'] as num).toInt() : 0}', color: pal.ink),
                            if ((seen || finished) && myHandName.isNotEmpty) _tpTag(myHandName, const Color(0xFFB45309), Colors.white),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (myHand.isNotEmpty)
                    Row(children: [
                      for (var i = 0; i < myHand.length; i++)
                        Padding(
                          padding: const EdgeInsets.only(left: 3),
                          child: FlipPlayingCard(
                            key: ValueKey('tp_${i}_${myHand[i].rank}${myHand[i].suit}'),
                            rank: myHand[i].rank,
                            suit: myHand[i].suit,
                            isRed: myHand[i].isRed,
                            width: 36,
                            height: 52,
                            delay: Duration(milliseconds: i * 260),
                            duration: const Duration(milliseconds: 800),
                            initialRevealed: _tpWasSeen || finished,
                          ),
                        ),
                    ])
                  else if (playing || joining)
                    Row(children: [for (var i = 0; i < 3; i++) Padding(padding: const EdgeInsets.only(left: 3), child: PlayingCardWidget(faceDown: true, width: 36, height: 52))]),
                ],
              ),
            ),
          ],
          const SizedBox(height: 6),
          // Actions
          if (joining)
            Row(children: [
              if (me != null)
                actionBtn('Joined ✓', 'waiting for the table', pal.raised, null)
              else
                actionBtn('Join table', 'boot $boot', _Mx.coral, () => widget.onCommand('!j'), icon: Icons.paid_rounded),
            ])
          else if (playing && me != null && !myPacked)
            Row(children: [
              if (!seen)
                actionBtn('See\nyour cards', null, const Color(0xFFD97706), () => widget.onCommand('!see'))
              else
                actionBtn('Show', '$callAmt', const Color(0xFF1D6FE0), (myTurn && activeCount == 2) ? () => widget.onCommand('!show') : null, icon: Icons.paid_rounded),
              actionBtn('Call', '$callAmt', const Color(0xFF1D6FE0), myTurn ? () => widget.onCommand('!bet') : null, icon: Icons.paid_rounded),
              actionBtn('Raise', _fmtK(raiseAmt), const Color(0xFF1D6FE0), myTurn ? () => widget.onCommand('!raise') : null, icon: Icons.paid_rounded),
              actionBtn('Pack', 'fold', const Color(0xFFDC2626), myTurn ? () => widget.onCommand('!pack') : null),
            ]),
          const SizedBox(height: 4),
          Center(
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (myTurn || (seen && playing)) const Icon(Icons.check_circle_rounded, size: 16, color: Color(0xFF16A34A)) else if (finished) Icon(Icons.refresh_rounded, size: 16, color: pal.muted),
                const SizedBox(width: 5),
                Flexible(child: Text(status, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: myTurn ? const Color(0xFF15803D) : pal.muted, fontSize: 12.5, fontWeight: FontWeight.w700))),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// ⋯ menu of the Teen Patti table: invite room members, other open rooms, sounds.
  void _showTpMenu(MigPalette pal) {
    final app = widget.app;
    showModalBottomSheet(
      context: context,
      backgroundColor: pal.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.person_add_alt_1_rounded),
                title: Text('Invite room members', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  _showTpInvite(pal);
                },
              ),
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.menu_book_outlined),
                title: Text('How to play', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  showDialog(
                    context: context,
                    builder: (dCtx) => AlertDialog(
                      title: const Text('Teen Patti'),
                      content: const Text(
                        '• Everyone puts in the boot; 3 cards each.\n'
                        '• Play blind, or See your cards.\n'
                        '• On your turn: Call (match the stake), Raise (double it) or Pack (fold).\n'
                        '• Show — when 2 players are left, pay the stake and compare hands.\n'
                        '• Best hand: Tirel (trio) > Double Run (pure sequence) > Run (sequence) > Color > Jutt (pair) > High Card.',
                      ),
                      actions: [TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Got it'))],
                    ),
                  );
                },
              ),
              if (app != null)
                SwitchListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text('Game sounds', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
                  value: app.gaSounds,
                  onChanged: (v) async {
                    await app.setGaPref('sounds', v);
                    if (ctx.mounted) Navigator.pop(ctx);
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  /// "Invite to Teen Patti": room members who are not at the table yet.
  Future<void> _showTpInvite(MigPalette pal) async {
    final app = widget.app;
    if (app == null) return;
    final roomId = app.activeChatRoomId;
    final sess = roomId == null ? null : app.openChats[roomId];
    if (sess == null) return;
    final atTable = ((widget.game['players'] as List?) ?? const []).whereType<Map>().map((e) => e['id']).toSet();
    final members = sess.participants.where((m) => m.id != widget.selfUserId && !atTable.contains(m.id) && !m.isBot).toList();
    final invited = <int>{};
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: pal.bg,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.7),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 8),
                Container(width: 44, height: 5, decoration: BoxDecoration(color: pal.border, borderRadius: BorderRadius.circular(99))),
                Padding(
                  padding: const EdgeInsets.fromLTRB(18, 14, 10, 10),
                  child: Row(
                    children: [
                      Container(width: 46, height: 46, decoration: BoxDecoration(color: const Color(0x22FF2E63), borderRadius: BorderRadius.circular(15)), child: const Icon(Icons.person_add_alt_1_rounded, color: _Mx.coral)),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Invite to Teen Patti', style: TextStyle(color: pal.ink, fontSize: 19, fontWeight: FontWeight.w900)),
                            Text('Room members not at the table yet', style: TextStyle(color: pal.muted, fontSize: 13.5)),
                          ],
                        ),
                      ),
                      IconButton(onPressed: () => Navigator.pop(ctx), icon: Icon(Icons.close_rounded, color: pal.muted)),
                    ],
                  ),
                ),
                Flexible(
                  child: members.isEmpty
                      ? Padding(padding: const EdgeInsets.all(28), child: Text('Everyone in the room is already at the table.', style: TextStyle(color: pal.muted)))
                      : Container(
                          margin: const EdgeInsets.fromLTRB(14, 0, 14, 14),
                          decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(20)),
                          clipBehavior: Clip.antiAlias,
                          child: ListView.separated(
                            shrinkWrap: true,
                            itemCount: members.length,
                            separatorBuilder: (_, _) => Divider(height: 1, indent: 76, color: pal.border),
                            itemBuilder: (_, i) {
                              final m = members[i];
                              final done = invited.contains(m.id);
                              return Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                child: Row(
                                  children: [
                                    MigAvatar(avatar: m.avatar, name: m.username, size: 44),
                                    const SizedBox(width: 14),
                                    Expanded(child: Text(m.username, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: MigColors.usernameColor(username: m.username), fontSize: 17, fontWeight: FontWeight.w800))),
                                    FilledButton(
                                      onPressed: done
                                          ? null
                                          : () {
                                              widget.onCommand('@${m.username} join the Teen Patti table!');
                                              setS(() => invited.add(m.id));
                                            },
                                      style: FilledButton.styleFrom(backgroundColor: _Mx.coral, foregroundColor: Colors.white, shape: const StadiumBorder(), padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12)),
                                      child: Text(done ? 'Invited' : 'Invite', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
                ),
              ],
            ),
          ),
        ),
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
                  color: mine ? const Color(0x33FF2E63) : const Color(0x1F94A3B8),
                  borderRadius: BorderRadius.circular(10),
                  border: mine ? Border.all(color: const Color(0x8CFF2E63)) : null,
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
                    color: p['id'] == widget.selfUserId ? const Color(0x33FF2E63) : const Color(0x2294A3B8),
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
