import 'dart:async';
import 'dart:ui' as ui;
import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../core/app_state.dart';
import '../widgets/beam_screen.dart';
import '../widgets/mig_icons.dart';
import '../widgets/photo_tools.dart';
import 'camera_screen.dart';
import 'story_art.dart';

const _accent = Color(0xFFFF2E63);
const _sheetColor = Color(0xFF151C2B);
const _exportSize = Size(1080, 1920);

/// The story camera: opens straight into a live camera with filters and effects, then stickers,
/// text and drawing on the picture. Pops true when a story was posted.
class StoryStudio extends StatefulWidget {
  final AppState app;
  const StoryStudio({super.key, required this.app});

  static Future<bool?> open(BuildContext context, AppState app) =>
      Navigator.of(context, rootNavigator: true).push<bool>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => StoryStudio(app: app)));

  @override
  State<StoryStudio> createState() => _StoryStudioState();
}

class _StoryStudioState extends State<StoryStudio> with WidgetsBindingObserver, SingleTickerProviderStateMixin {
  late final AnimationController _tick = AnimationController(vsync: this, duration: const Duration(seconds: 1))..repeat();
  final _clock = Stopwatch()..start();

  List<CameraDescription> _cameras = const [];
  CameraController? _ctrl;
  CameraLensDirection _facing = CameraLensDirection.front;
  bool _editing = false;
  ui.Image? _still;
  bool _mirror = false;
  List<Color>? _background;

  int _filter = 0;
  String _effect = 'None';
  String _frame = 'None';
  int _tab = 0;
  final List<StoryItem> _items = [];
  final List<StoryStroke> _strokes = [];
  bool _drawing = false;
  Color _pen = Colors.white;
  Map<String, String>? _sticker;
  (double, double)? _spot;
  bool _flash = false;
  int _timer = 0;
  int _count = 0;
  bool _busy = false;
  bool _locating = false;
  String _error = '';
  double _zoom = 1, _maxZoom = 1, _zoomStart = 1;

  Size _stage = Size.zero;
  StoryItem? _grab;
  StoryStroke? _stroke;
  Offset _from = Offset.zero, _last = Offset.zero, _itemFrom = Offset.zero;
  double _scaleStart = 1, _rotStart = 0;
  int _fingers = 0;
  bool _moved = false, _pinched = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tick.dispose();
    _ctrl?.dispose();
    _still?.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // The camera must be released while the app is in the background.
    if (state == AppLifecycleState.inactive) {
      _stop();
    } else if (state == AppLifecycleState.resumed && !_editing && _ctrl == null) {
      _start();
    }
  }

  void _stop() {
    final old = _ctrl;
    _ctrl = null;
    old?.dispose();
    if (mounted) setState(() {});
  }

  Future<void> _start() async {
    try {
      if (_cameras.isEmpty) _cameras = await availableCameras();
      final desc = _cameras.firstWhere((c) => c.lensDirection == _facing, orElse: () => _cameras.first);
      final ctrl = CameraController(desc, ResolutionPreset.veryHigh, enableAudio: false);
      await ctrl.initialize();
      final max = await ctrl.getMaxZoomLevel();
      if (!mounted || _editing) return await ctrl.dispose();
      setState(() {
        _ctrl = ctrl;
        _zoom = 1;
        _maxZoom = max;
        _error = '';
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'No camera access.\nPick a photo from your gallery, or write a text story.');
    }
  }

  Future<void> _flip() async {
    _stop();
    _facing = _facing == CameraLensDirection.front ? CameraLensDirection.back : CameraLensDirection.front;
    await _start();
  }

  Future<void> _shoot() async {
    if (_ctrl == null || _busy) return;
    setState(() => _busy = true);
    try {
      for (var n = _timer; n > 0; n--) {
        setState(() => _count = n);
        await Future.delayed(const Duration(seconds: 1));
        if (!mounted) return;
      }
      setState(() => _count = 0);
      final ctrl = _ctrl;
      if (ctrl == null) return;
      await ctrl.setFlashMode(_flash ? FlashMode.always : FlashMode.off).catchError((_) {});
      final bytes = await (await ctrl.takePicture()).readAsBytes();
      await _edit(bytes, mirror: ctrl.description.lensDirection == CameraLensDirection.front);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not take the photo.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _edit(Uint8List bytes, {bool mirror = false}) async {
    final codec = await ui.instantiateImageCodec(bytes);
    final image = (await codec.getNextFrame()).image;
    if (!mounted) return image.dispose();
    setState(() {
      _still = image;
      _mirror = mirror;
      _editing = true;
      _error = '';
    });
    _stop();
  }

  Future<void> _gallery() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1920, maxHeight: 1920);
    if (file == null) return;
    try {
      await _edit(await file.readAsBytes());
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not open that photo.');
    }
  }

  Future<void> _write() async {
    setState(() {
      _background = storyBackgrounds.first;
      _editing = true;
    });
    _stop();
    await _textSheet();
  }

  void _retake() {
    setState(() {
      _editing = false;
      _still?.dispose();
      _still = null;
      _background = null;
      _items.clear();
      _strokes.clear();
      _drawing = false;
      _sticker = null;
      _error = '';
    });
    _start();
  }

  Future<void> _where() async {
    if (_spot != null) return setState(() => _spot = null);
    setState(() => _locating = true);
    final spot = await myPosition();
    if (!mounted) return;
    setState(() {
      _locating = false;
      _spot = spot;
    });
    widget.app.showToast(spot == null ? 'Could not get your location' : 'Location added (about 1 km)', isError: spot == null);
  }

  // ── picture ──────────────────────────────────────────────
  void _paintBase(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    if (_background != null) {
      canvas.drawRect(rect, Paint()..shader = LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: _background!).createShader(rect));
      return;
    }
    final image = _still;
    if (image == null) return;
    final iw = image.width.toDouble(), ih = image.height.toDouble();
    final fit = applyBoxFit(BoxFit.cover, Size(iw, ih), size);
    canvas.save();
    canvas.clipRect(rect);
    if (_mirror) {
      canvas.translate(size.width, 0);
      canvas.scale(-1, 1);
    }
    canvas.drawImageRect(
      image,
      Alignment.center.inscribe(fit.source, Rect.fromLTWH(0, 0, iw, ih)),
      rect,
      Paint()
        ..colorFilter = cameraColorFilter(_filter)
        ..filterQuality = FilterQuality.medium,
    );
    canvas.restore();
  }

  void _paintArt(Canvas canvas, Size size, {bool forExport = false}) {
    canvas.save();
    canvas.clipRect(Offset.zero & size);
    paintStoryEffect(canvas, _effect, size, _clock.elapsedMilliseconds / 1000);
    paintStoryFrame(canvas, _frame, size);
    paintStoryStrokes(canvas, _strokes, size);
    for (final item in _items) {
      // The interactive sticker is drawn by the story viewer, not burnt into the picture.
      if (!forExport || item.type != 'card') paintStoryItem(canvas, item, size);
    }
    canvas.restore();
  }

  Future<void> _share() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder);
      _paintBase(canvas, _exportSize);
      _paintArt(canvas, _exportSize, forExport: true);
      final w = _exportSize.width.toInt(), h = _exportSize.height.toInt();
      final out = await recorder.endRecording().toImage(w, h);
      final raw = (await out.toByteData(format: ui.ImageByteFormat.rawRgba))!.buffer.asUint8List();
      out.dispose();
      final jpeg = await compute(encodeRgbaJpeg, (raw, w, h));
      final url = await uploadPhotoBytes(widget.app, jpeg);
      if (url == null) {
        if (mounted) setState(() => _busy = false);
        return;
      }
      await widget.app.api.post('/stories', {
        'imageUrl': url,
        if (_sticker != null) 'sticker': _sticker,
        if (_spot != null) ...{'lat': _spot!.$1, 'lng': _spot!.$2},
      });
      widget.app.showToast('Added to your story');
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
      if (mounted) setState(() => _busy = false);
    }
  }

  // ── stickers and text ────────────────────────────────────
  void _add(StoryItem item) {
    if (item.type != 'card') item.y = .42 + (_items.length % 5) * .09;
    setState(() => _items.add(item));
  }

  Future<T?> _sheet<T>(WidgetBuilder builder) => showModalBottomSheet<T>(
        context: context,
        isScrollControlled: true,
        backgroundColor: _sheetColor,
        builder: (ctx) => Theme(
          data: ThemeData.dark(useMaterial3: true),
          child: Padding(
            padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.viewInsetsOf(ctx).bottom + 16),
            child: SafeArea(top: false, child: SingleChildScrollView(child: Builder(builder: builder))),
          ),
        ),
      );

  Future<void> _textSheet([StoryItem? item]) async {
    final input = TextEditingController(text: item?.text ?? '');
    var color = item?.color ?? Colors.white;
    var background = item?.bg != null;
    Color? backFor(Color c) => !background ? null : (c.computeLuminance() > .6 ? const Color(0xFF111827) : Colors.white);
    final ok = await _sheet<bool>((ctx) => StatefulBuilder(
          builder: (ctx, set) => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: input,
                autofocus: true,
                maxLength: 160,
                minLines: 1,
                maxLines: 4,
                textAlign: TextAlign.center,
                style: TextStyle(color: color, fontSize: 20, fontWeight: FontWeight.w800, height: 1.5),
                decoration: InputDecoration(hintText: 'Type something…', filled: true, fillColor: backFor(color) ?? Colors.black26),
              ),
              _swatches(color, (c) => set(() => color = c)),
              const SizedBox(height: 8),
              Row(children: [
                TextButton(onPressed: () => set(() => background = !background), child: Text(background ? 'No background' : 'Background')),
                const Spacer(),
                TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Done')),
              ]),
            ],
          ),
        ));
    final text = input.text.trim();
    if (ok != true || !mounted) return;
    if (item == null) {
      if (text.isNotEmpty) _add(StoryItem('text', text, color: color, bg: backFor(color)));
    } else {
      setState(() {
        if (text.isEmpty) {
          _items.remove(item);
        } else {
          item
            ..text = text
            ..color = color
            ..bg = backFor(color);
        }
      });
    }
  }

  Widget _swatches(Color selected, ValueChanged<Color> onPick) => Wrap(
        spacing: 10,
        runSpacing: 8,
        alignment: WrapAlignment.center,
        children: [
          for (final c in storyColors)
            Semantics(
              button: true,
              label: 'Colour',
              child: GestureDetector(
                onTap: () => onPick(c),
                child: Container(width: 30, height: 30, decoration: BoxDecoration(shape: BoxShape.circle, color: c, border: Border.all(color: Colors.white, width: c == selected ? 4 : 1.5))),
              ),
            ),
        ],
      );

  Future<void> _stickerSheet() async {
    String? interactive;
    final item = await _sheet<StoryItem>((ctx) {
      Widget chip(String text, Color bg, Color fg, StoryItem Function() make) => ActionChip(
            label: Text(text, style: TextStyle(color: fg, fontWeight: FontWeight.w700)),
            backgroundColor: bg,
            side: BorderSide.none,
            onPressed: () => Navigator.pop(ctx, make()),
          );
      final now = TimeOfDay.now().format(ctx);
      final today = MaterialLocalizations.of(ctx).formatMediumDate(DateTime.now());
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Wrap(spacing: 8, alignment: WrapAlignment.center, children: [
            for (final (text, bg, fg) in storyLabels) chip(text, bg, fg, () => StoryItem('label', text, color: fg, bg: bg)),
            chip('🕒 Time', const Color(0xFF111827), Colors.white, () => StoryItem('label', now, bg: const Color(0xFF111827))),
            chip('📅 Date', Colors.white, const Color(0xFF111827), () => StoryItem('label', today, color: const Color(0xFF111827), bg: Colors.white)),
          ]),
          const SizedBox(height: 8),
          GridView.count(
            crossAxisCount: 6,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            children: [
              for (final e in storyEmoji) InkWell(onTap: () => Navigator.pop(ctx, StoryItem('emoji', e)), child: Center(child: Text(e, style: const TextStyle(fontSize: 30)))),
            ],
          ),
          Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
            for (final (kind, label) in const [('poll', '📊 Poll'), ('ask', '❓ Question'), ('slider', '😍 Slider')])
              TextButton(
                onPressed: () {
                  interactive = kind;
                  Navigator.pop(ctx);
                },
                child: Text(label),
              ),
          ]),
        ],
      );
    });
    if (!mounted) return;
    if (item != null) _add(item);
    if (interactive != null) await _interactiveSheet(interactive!);
  }

  Future<void> _interactiveSheet(String kind) async {
    final q = TextEditingController(), a = TextEditingController(), b = TextEditingController(), e = TextEditingController(text: '😍');
    var hint = '';
    final ok = await _sheet<bool>((ctx) => StatefulBuilder(
          builder: (ctx, set) => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: q, autofocus: true, maxLength: 80, decoration: const InputDecoration(labelText: 'Question')),
              if (kind == 'poll') ...[
                TextField(controller: a, maxLength: 24, decoration: const InputDecoration(labelText: 'Option A')),
                TextField(controller: b, maxLength: 24, decoration: const InputDecoration(labelText: 'Option B')),
              ],
              if (kind == 'slider') TextField(controller: e, maxLength: 2, decoration: const InputDecoration(labelText: 'Emoji')),
              if (hint.isNotEmpty) Text(hint, style: const TextStyle(color: Color(0xFFFCA5A5))),
              Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                FilledButton(
                  onPressed: () {
                    if (q.text.trim().isEmpty || (kind == 'poll' && (a.text.trim().isEmpty || b.text.trim().isEmpty))) {
                      set(() => hint = kind == 'poll' ? 'Write a question and both options' : 'Write a question first');
                    } else {
                      Navigator.pop(ctx, true);
                    }
                  },
                  child: const Text('Add'),
                ),
              ]),
            ],
          ),
        ));
    if (ok != true || !mounted) return;
    final emoji = e.text.trim().isEmpty ? '😍' : e.text.trim();
    setState(() {
      _sticker = {'t': kind, 'q': q.text.trim(), 'a': a.text.trim(), 'b': b.text.trim(), 'e': emoji};
      _items.removeWhere((i) => i.type == 'card');
    });
    _add(StoryItem('card', q.text.trim(), y: .68, hint: kind == 'poll' ? '${a.text.trim()}  ·  ${b.text.trim()}' : (kind == 'ask' ? 'Type your answer…' : '$emoji slide')));
  }

  // ── fingers: drag stickers (two resize and turn), draw, pinch to zoom, swipe for filters
  Offset _norm(Offset p) => Offset(p.dx / _stage.width, p.dy / _stage.height);

  StoryItem? _hit(Offset p) {
    for (final i in _items.reversed) {
      final d = p - Offset(i.x * _stage.width, i.y * _stage.height);
      if (d.dx.abs() <= i.w / 2 + 12 && d.dy.abs() <= i.h / 2 + 12) return i;
    }
    return null;
  }

  void _scaleStartAt(ScaleStartDetails d) {
    _fingers = d.pointerCount;
    _from = _last = d.localFocalPoint;
    _moved = false;
    if (_fingers > 1) {
      _pinched = true;
      _stroke = null;
      _zoomStart = _zoom;
      _grab ??= _editing && _items.isNotEmpty ? _items.last : null;
      _scaleStart = _grab?.scale ?? 1;
      _rotStart = _grab?.rot ?? 0;
      if (_grab != null) _itemFrom = Offset(_grab!.x, _grab!.y);
      return;
    }
    _pinched = false;
    if (_drawing) {
      _stroke = StoryStroke(_pen, [_norm(_from)]);
      setState(() => _strokes.add(_stroke!));
      return;
    }
    _grab = _editing ? _hit(_from) : null;
    if (_grab != null) _itemFrom = Offset(_grab!.x, _grab!.y);
  }

  void _scaleUpdate(ScaleUpdateDetails d) {
    _last = d.localFocalPoint;
    if ((_last - _from).distance > 6) _moved = true;
    if (d.pointerCount > 1) {
      if (!_editing) {
        final z = (_zoomStart * d.scale).clamp(1.0, _maxZoom).toDouble();
        _zoom = z;
        _ctrl?.setZoomLevel(z).catchError((_) {});
      } else if (_grab != null) {
        setState(() {
          _grab!.scale = (_scaleStart * d.scale).clamp(.35, 5.0).toDouble();
          _grab!.rot = _rotStart + d.rotation;
        });
      }
      return;
    }
    if (_stroke != null) {
      setState(() => _stroke!.points.add(_norm(_last)));
    } else if (_grab != null && !_pinched) {
      final delta = _norm(_last - _from);
      setState(() {
        _grab!.x = _itemFrom.dx + delta.dx;
        _grab!.y = _itemFrom.dy + delta.dy;
      });
    }
  }

  bool get _overTrash => _grab != null && !_pinched && _moved && _last.dy > _stage.height * .86;

  void _scaleEnd(ScaleEndDetails d) {
    final delta = _last - _from;
    if (!_pinched && _stroke == null) {
      if (_grab != null) {
        if (_overTrash) {
          _items.remove(_grab);
          if (_grab!.type == 'card') _sticker = null;
        }
      } else if (_background == null && delta.dx.abs() > _stage.width * .18 && delta.dy.abs() < _stage.height * .15) {
        _filter = (_filter + (delta.dx < 0 ? 1 : -1)) % cameraFilters.length;
        _tab = 0;
      }
    }
    setState(() {
      _grab = null;
      _stroke = null;
    });
  }

  void _tap(TapUpDetails d) {
    if (_drawing) {
      setState(() => _strokes.add(StoryStroke(_pen, [_norm(d.localPosition)])));
      return;
    }
    if (!_editing) return;
    final item = _hit(d.localPosition);
    if (item?.type == 'text') {
      _textSheet(item);
    } else if (item == null && _background != null) {
      setState(() => _background = storyBackgrounds[(storyBackgrounds.indexOf(_background!) + 1) % storyBackgrounds.length]);
    }
  }

  // ── screen ───────────────────────────────────────────────
  Widget _round(String label, Widget child, VoidCallback? onTap, {double size = 44, bool on = false}) => Semantics(
        button: true,
        label: label,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Material(
            color: on ? Colors.white : const Color(0x8C0F172A),
            shape: const CircleBorder(),
            child: InkWell(customBorder: const CircleBorder(), onTap: onTap, child: SizedBox(width: size, height: size, child: Center(child: child))),
          ),
        ),
      );

  Widget _icon(String name, {bool on = false}) => MigIcon(name, size: 21, color: on ? const Color(0xFF0B1220) : Colors.white);
  Widget _glyph(String s, {bool on = false}) => Text(s, style: TextStyle(color: on ? const Color(0xFF0B1220) : Colors.white, fontSize: 15, fontWeight: FontWeight.w800));

  Widget _camera() {
    final ctrl = _ctrl;
    if (ctrl == null || !ctrl.value.isInitialized) return const SizedBox.expand();
    final preview = ctrl.value.previewSize!;
    return ColorFiltered(
      colorFilter: cameraColorFilter(_filter),
      child: ClipRect(
        child: FittedBox(fit: BoxFit.cover, child: SizedBox(width: preview.height, height: preview.width, child: CameraPreview(ctrl))),
      ),
    );
  }

  Widget _stageView() => Center(
        child: AspectRatio(
          aspectRatio: 9 / 16,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(18),
            child: LayoutBuilder(builder: (context, box) {
              _stage = box.biggest;
              return Stack(
                fit: StackFit.expand,
                children: [
                  const ColoredBox(color: Color(0xFF05070B)),
                  if (!_editing) _camera(),
                  GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onScaleStart: _scaleStartAt,
                    onScaleUpdate: _scaleUpdate,
                    onScaleEnd: _scaleEnd,
                    onTapUp: _tap,
                    onDoubleTap: _editing ? null : _flip,
                    child: CustomPaint(painter: _StagePainter(this, _tick), child: const SizedBox.expand()),
                  ),
                  if (_error.isNotEmpty)
                    IgnorePointer(child: Center(child: Padding(padding: const EdgeInsets.all(28), child: Text(_error, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700))))),
                  if (_count > 0) IgnorePointer(child: Center(child: Text('$_count', style: const TextStyle(color: Colors.white, fontSize: 96, fontWeight: FontWeight.w900, shadows: [Shadow(blurRadius: 16)])))),
                  if (_grab != null && !_pinched && _moved)
                    Positioned(
                      left: 0,
                      right: 0,
                      bottom: 20,
                      child: IgnorePointer(
                        child: Center(child: CircleAvatar(radius: _overTrash ? 34 : 28, backgroundColor: _overTrash ? const Color(0xFFEF4444) : const Color(0xB30F172A), child: _icon('trash'))),
                      ),
                    ),
                  Positioned(left: 10, top: 10, child: _round('Close', _icon('close'), () => Navigator.pop(context))),
                  Positioned(
                    right: 10,
                    top: 10,
                    child: Column(
                      children: _editing
                          ? [
                              _round('Add text', _glyph('Aa'), _textSheet),
                              _round('Stickers', _icon('smile'), _stickerSheet),
                              _round('Draw', _icon('edit', on: _drawing), () => setState(() => _drawing = !_drawing), on: _drawing),
                              _round('Add my location', _icon('pin', on: _spot != null), _locating ? null : _where, on: _spot != null),
                            ]
                          : [
                              _round('Flash', Icon(_flash ? Icons.flash_on_rounded : Icons.flash_off_rounded, size: 21, color: _flash ? const Color(0xFF0B1220) : Colors.white), () => setState(() => _flash = !_flash), on: _flash),
                              _round('Timer', _timer == 0 ? const Icon(Icons.timer_outlined, size: 21, color: Colors.white) : _glyph('${_timer}s', on: true), () => setState(() => _timer = _timer == 0 ? 3 : (_timer == 3 ? 10 : 0)), on: _timer > 0),
                              _round('Switch camera', _icon('flip'), _ctrl == null ? null : _flip),
                            ],
                    ),
                  ),
                  if (_drawing)
                    Positioned(
                      left: 8,
                      right: 8,
                      bottom: 10,
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        _swatches(_pen, (c) => setState(() => _pen = c)),
                        TextButton(onPressed: _strokes.isEmpty ? null : () => setState(() => _strokes.removeLast()), child: const Text('Undo', style: TextStyle(color: Colors.white))),
                      ]),
                    ),
                ],
              );
            }),
          ),
        ),
      );

  Widget _choices() {
    final names = _tab == 0 ? [for (final f in cameraFilters) f.$1] : (_tab == 1 ? storyEffects : storyFrames);
    final selected = _tab == 0 ? cameraFilters[_filter].$1 : (_tab == 1 ? _effect : _frame);
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Row(children: [
        for (final (i, label) in const [(0, 'Filters'), (1, 'Effects'), (2, 'Frames')])
          TextButton(
            onPressed: () => setState(() => _tab = i),
            child: Text(label, style: TextStyle(color: _tab == i ? Colors.white : Colors.white54, fontWeight: FontWeight.w800, decoration: _tab == i ? TextDecoration.underline : null, decorationColor: Colors.white)),
          ),
      ]),
      SizedBox(
        height: 40,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          itemCount: names.length,
          separatorBuilder: (_, _) => const SizedBox(width: 8),
          itemBuilder: (_, i) {
            final on = names[i] == selected;
            return GestureDetector(
              onTap: () => setState(() {
                if (_tab == 0) {
                  _filter = i;
                } else if (_tab == 1) {
                  _effect = names[i];
                } else {
                  _frame = names[i];
                }
              }),
              child: Container(
                alignment: Alignment.center,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                decoration: BoxDecoration(color: on ? Colors.white : Colors.white12, borderRadius: BorderRadius.circular(20)),
                child: Text(names[i], style: TextStyle(color: on ? const Color(0xFF0B1220) : Colors.white, fontWeight: FontWeight.w700, fontSize: 13)),
              ),
            );
          },
        ),
      ),
    ]);
  }

  Widget _actions() => Padding(
        padding: const EdgeInsets.only(top: 10),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          children: _editing
              ? [
                  _round('Back to camera', _icon('refresh'), _busy ? null : _retake, size: 52),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: _accent, foregroundColor: Colors.white, minimumSize: const Size(190, 52)),
                      onPressed: _busy ? null : _share,
                      child: Text(_busy ? 'Sharing…' : 'Your story  ➤', style: const TextStyle(fontWeight: FontWeight.w800)),
                    ),
                  ),
                  const SizedBox(width: 52),
                ]
              : [
                  _round('Choose from gallery', _icon('image'), _gallery, size: 52),
                  Semantics(
                    button: true,
                    label: 'Take photo',
                    child: GestureDetector(
                      onTap: _shoot,
                      child: Container(
                        width: 74,
                        height: 74,
                        margin: const EdgeInsets.only(bottom: 10),
                        decoration: BoxDecoration(shape: BoxShape.circle, color: _busy ? Colors.white54 : Colors.white, border: Border.all(color: Colors.white38, width: 5)),
                      ),
                    ),
                  ),
                  _round('Text story', _glyph('Aa'), _write, size: 52),
                ],
        ),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: const Color(0xFF05070B),
        resizeToAvoidBottomInset: false,
        body: SafeArea(child: Column(children: [Expanded(child: _stageView()), _choices(), _actions()])),
      );
}

class _StagePainter extends CustomPainter {
  final _StoryStudioState s;
  _StagePainter(this.s, Listenable repaint) : super(repaint: repaint);

  @override
  void paint(Canvas canvas, Size size) {
    if (s._editing) s._paintBase(canvas, size);
    s._paintArt(canvas, size);
  }

  @override
  bool shouldRepaint(_StagePainter old) => true;
}
