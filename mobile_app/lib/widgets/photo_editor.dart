import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image/image.dart' as img;

Uint8List _encodeJpeg((Uint8List, int, int) a) => img.encodeJpg(
      img.Image.fromBytes(width: a.$2, height: a.$3, bytes: a.$1.buffer, numChannels: 4, order: img.ChannelOrder.rgba),
      quality: 85,
    );

/// Crop / rotate / flip / brightness / contrast. Pops with JPEG bytes (tick), or null (cross).
class PhotoEditor extends StatefulWidget {
  final Uint8List bytes;
  const PhotoEditor({super.key, required this.bytes});

  static Future<Uint8List?> open(BuildContext context, Uint8List bytes) =>
      Navigator.of(context, rootNavigator: true).push<Uint8List>(
        MaterialPageRoute(fullscreenDialog: true, builder: (_) => PhotoEditor(bytes: bytes)),
      );

  @override
  State<PhotoEditor> createState() => _PhotoEditorState();
}

enum _Drag { none, move, nw, ne, sw, se }

class _PhotoEditorState extends State<PhotoEditor> {
  ui.Image? _src;
  int _rot = 0;
  bool _flip = false;
  double _bright = 1;
  double _contrast = 1;
  double _ar = 0;
  // Crop rectangle as fractions (0..1) of the rotated image.
  Rect _n = const Rect.fromLTWH(0, 0, 1, 1);
  bool _busy = false;
  _Drag _drag = _Drag.none;
  Rect _dragStart = Rect.zero;
  Offset _dragOrigin = Offset.zero;

  static const _ratios = <(String, double)>[('Free', 0), ('1:1', 1), ('4:5', 0.8), ('3:4', 0.75), ('4:3', 4 / 3), ('16:9', 16 / 9)];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final codec = await ui.instantiateImageCodec(widget.bytes);
    final frame = await codec.getNextFrame();
    if (mounted) setState(() => _src = frame.image);
  }

  @override
  void dispose() {
    _src?.dispose();
    super.dispose();
  }

  bool get _swap => _rot.isOdd;
  double get _rw => (_swap ? _src!.height : _src!.width).toDouble();
  double get _rh => (_swap ? _src!.width : _src!.height).toDouble();

  ColorFilter get _filter {
    final s = _bright * _contrast;
    final o = 255 * 0.5 * (1 - _contrast);
    return ColorFilter.matrix([s, 0, 0, 0, o, 0, s, 0, 0, o, 0, 0, s, 0, o, 0, 0, 0, 1, 0]);
  }

  void _resetCrop() {
    if (_src == null) return;
    if (_ar <= 0) {
      _n = const Rect.fromLTWH(0, 0, 1, 1);
      return;
    }
    final pixelRatio = _rw / _rh;
    var w = 1.0;
    var h = pixelRatio / _ar;
    if (h > 1) {
      h = 1;
      w = _ar / pixelRatio;
    }
    _n = Rect.fromLTWH((1 - w) / 2, (1 - h) / 2, w, h);
  }

  // Transform that draws the source into a (rw x rh) rotated frame.
  void _applyTransform(Canvas canvas) {
    canvas.translate(_rw / 2, _rh / 2);
    canvas.rotate(_rot * math.pi / 2);
    if (_flip) canvas.scale(-1, 1);
    canvas.translate(-_src!.width / 2, -_src!.height / 2);
  }

  Rect _fit(Size area) {
    final f = math.min(area.width / _rw, area.height / _rh);
    final w = _rw * f;
    final h = _rh * f;
    return Rect.fromLTWH((area.width - w) / 2, (area.height - h) / 2, w, h);
  }

  Rect _px(Rect fit) => Rect.fromLTWH(_n.left * fit.width, _n.top * fit.height, _n.width * fit.width, _n.height * fit.height);

  void _onDown(Offset p, Rect fit) {
    final c = _px(fit).shift(fit.topLeft);
    const hit = 40.0;
    _Drag d = _Drag.none;
    if ((p - c.topLeft).distance < hit) {
      d = _Drag.nw;
    } else if ((p - c.topRight).distance < hit) {
      d = _Drag.ne;
    } else if ((p - c.bottomLeft).distance < hit) {
      d = _Drag.sw;
    } else if ((p - c.bottomRight).distance < hit) {
      d = _Drag.se;
    } else if (c.contains(p)) {
      d = _Drag.move;
    }
    _drag = d;
    _dragStart = _n;
    _dragOrigin = p;
  }

  void _onMove(Offset p, Rect fit) {
    if (_drag == _Drag.none) return;
    final dw = fit.width;
    final dh = fit.height;
    final start = Rect.fromLTWH(_dragStart.left * dw, _dragStart.top * dh, _dragStart.width * dw, _dragStart.height * dh);
    Rect r;
    if (_drag == _Drag.move) {
      final d = p - _dragOrigin;
      final x = (start.left + d.dx).clamp(0.0, dw - start.width);
      final y = (start.top + d.dy).clamp(0.0, dh - start.height);
      r = Rect.fromLTWH(x, y, start.width, start.height);
    } else {
      final anchor = switch (_drag) {
        _Drag.nw => start.bottomRight,
        _Drag.ne => start.bottomLeft,
        _Drag.sw => start.topRight,
        _ => start.topLeft,
      };
      final local = p - fit.topLeft;
      final left = local.dx < anchor.dx;
      final up = local.dy < anchor.dy;
      final roomX = left ? anchor.dx : dw - anchor.dx;
      final roomY = up ? anchor.dy : dh - anchor.dy;
      var w = (local.dx - anchor.dx).abs().clamp(48.0, math.max(48.0, roomX)).toDouble();
      var h = (local.dy - anchor.dy).abs().clamp(48.0, math.max(48.0, roomY)).toDouble();
      if (_ar > 0) {
        w = math.min(w, math.min(roomX, roomY * _ar));
        h = w / _ar;
      }
      r = Rect.fromLTWH(left ? anchor.dx - w : anchor.dx, up ? anchor.dy - h : anchor.dy, w, h);
    }
    setState(() => _n = Rect.fromLTWH(r.left / dw, r.top / dh, r.width / dw, r.height / dh));
  }

  Future<void> _done() async {
    final src = _src;
    if (src == null || _busy) return;
    setState(() => _busy = true);
    try {
      final cropW = _n.width * _rw;
      final cropH = _n.height * _rh;
      final k = math.min(1.0, 1280 / math.max(cropW, cropH));
      final w = math.max(1, (cropW * k).round());
      final h = math.max(1, (cropH * k).round());
      final rec = ui.PictureRecorder();
      final canvas = Canvas(rec);
      canvas.scale(k);
      canvas.translate(-_n.left * _rw, -_n.top * _rh);
      _applyTransform(canvas);
      canvas.drawImage(src, Offset.zero, Paint()..colorFilter = _filter..filterQuality = FilterQuality.medium);
      final out = await rec.endRecording().toImage(w, h);
      final raw = (await out.toByteData(format: ui.ImageByteFormat.rawRgba))!.buffer.asUint8List();
      out.dispose();
      final jpeg = await compute(_encodeJpeg, (raw, w, h));
      if (mounted) Navigator.pop(context, jpeg);
    } catch (_) {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not process that photo.')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final src = _src;
    return Scaffold(
      backgroundColor: const Color(0xFF0B0F17),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                children: [
                  _round(Icons.close_rounded, Colors.white24, () => Navigator.pop(context), 'Cancel'),
                  const Expanded(
                    child: Text('Edit photo', textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800)),
                  ),
                  _busy
                      ? const SizedBox(width: 44, height: 44, child: Padding(padding: EdgeInsets.all(10), child: CircularProgressIndicator(strokeWidth: 3, color: Colors.white)))
                      : _round(Icons.check_rounded, const Color(0xFF22C55E), _done, 'Use photo'),
                ],
              ),
            ),
            Expanded(
              child: src == null
                  ? const Center(child: CircularProgressIndicator(color: Colors.white))
                  : LayoutBuilder(builder: (_, box) {
                      final area = Size(box.maxWidth - 24, box.maxHeight - 24);
                      final fit = _fit(area).shift(const Offset(12, 12));
                      return GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onPanStart: (d) => _onDown(d.localPosition, fit),
                        onPanUpdate: (d) => _onMove(d.localPosition, fit),
                        onPanEnd: (_) => _drag = _Drag.none,
                        child: CustomPaint(
                          size: Size(box.maxWidth, box.maxHeight),
                          painter: _EditPainter(this, fit),
                        ),
                      );
                    }),
            ),
            Container(
              color: const Color(0xFF111827),
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox(
                    height: 38,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: [
                        for (final r in _ratios)
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: Text(r.$1),
                              selected: _ar == r.$2,
                              onSelected: (_) => setState(() {
                                _ar = r.$2;
                                _resetCrop();
                              }),
                            ),
                          ),
                      ],
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceAround,
                    children: [
                      _tool(Icons.rotate_left_rounded, 'Rotate', () => setState(() {
                            _rot = (_rot + 3) % 4;
                            _resetCrop();
                          })),
                      _tool(Icons.flip_rounded, 'Flip', () => setState(() => _flip = !_flip)),
                      _tool(Icons.refresh_rounded, 'Reset', () => setState(() {
                            _rot = 0;
                            _flip = false;
                            _bright = 1;
                            _contrast = 1;
                            _ar = 0;
                            _resetCrop();
                          })),
                    ],
                  ),
                  _slider(Icons.wb_sunny_rounded, _bright, (v) => setState(() => _bright = v)),
                  _slider(Icons.contrast_rounded, _contrast, (v) => setState(() => _contrast = v)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _round(IconData icon, Color bg, VoidCallback onTap, String label) => Semantics(
        button: true,
        label: label,
        child: Material(
          color: bg,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: SizedBox(width: 44, height: 44, child: Icon(icon, color: Colors.white)),
          ),
        ),
      );

  Widget _tool(IconData icon, String label, VoidCallback onTap) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, color: Colors.white),
            Text(label, style: const TextStyle(color: Colors.white70, fontSize: 11)),
          ]),
        ),
      );

  Widget _slider(IconData icon, double value, ValueChanged<double> onChanged) => Row(
        children: [
          Icon(icon, color: Colors.white70, size: 20),
          Expanded(child: Slider(min: 0.6, max: 1.4, value: value, onChanged: onChanged)),
        ],
      );
}

class _EditPainter extends CustomPainter {
  final _PhotoEditorState s;
  final Rect fit;
  _EditPainter(this.s, this.fit);

  @override
  void paint(Canvas canvas, Size size) {
    final src = s._src!;
    canvas.save();
    canvas.translate(fit.left, fit.top);
    canvas.scale(fit.width / s._rw);
    s._applyTransform(canvas);
    canvas.drawImage(src, Offset.zero, Paint()..colorFilter = s._filter..filterQuality = FilterQuality.medium);
    canvas.restore();

    final c = s._px(fit).shift(fit.topLeft);
    final dim = Path()
      ..addRect(Offset.zero & size)
      ..addRect(c)
      ..fillType = PathFillType.evenOdd;
    canvas.drawPath(dim, Paint()..color = Colors.black.withValues(alpha: 0.6));
    canvas.drawRect(c, Paint()..style = PaintingStyle.stroke..strokeWidth = 2..color = Colors.white);
    final grid = Paint()..color = Colors.white38..strokeWidth = 1;
    for (var i = 1; i < 3; i++) {
      canvas.drawLine(Offset(c.left + c.width * i / 3, c.top), Offset(c.left + c.width * i / 3, c.bottom), grid);
      canvas.drawLine(Offset(c.left, c.top + c.height * i / 3), Offset(c.right, c.top + c.height * i / 3), grid);
    }
    for (final p in [c.topLeft, c.topRight, c.bottomLeft, c.bottomRight]) {
      canvas.drawCircle(p, 12, Paint()..color = Colors.white);
      canvas.drawCircle(p, 12, Paint()..style = PaintingStyle.stroke..strokeWidth = 3..color = const Color(0xFF0B0F17));
    }
  }

  @override
  bool shouldRepaint(covariant _EditPainter old) => true;
}
