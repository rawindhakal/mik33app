import 'dart:ui' as ui;
import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';
import '../widgets/mig_icons.dart';

/// Colour matrices shared with the web camera (public/js/camera.js).
const cameraFilters = <(String, List<double>)>[
  ('Original', [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0]),
  ('Glow', [1.12, 0.04, 0, 0, 12, 0.02, 1.08, 0.02, 0, 10, 0, 0.04, 1.06, 0, 12]),
  ('Golden', [1.2, 0.1, 0, 0, 8, 0.05, 1.05, 0, 0, 4, 0, 0, 0.82, 0, 0]),
  ('Frost', [0.9, 0, 0.05, 0, 0, 0, 1.02, 0.08, 0, 6, 0.05, 0.1, 1.2, 0, 14]),
  ('Retro', [0.39, 0.54, 0.13, 0, 12, 0.35, 0.69, 0.12, 0, 4, 0.27, 0.45, 0.2, 0, 0]),
  ('Noir', [0.32, 0.9, 0.1, 0, -22, 0.32, 0.9, 0.1, 0, -22, 0.32, 0.9, 0.1, 0, -22]),
  ('Neon', [1.45, -0.2, 0.1, 0, 0, -0.15, 1.25, 0.05, 0, 0, 0.15, -0.1, 1.5, 0, 6]),
  ('Sunset', [1.15, 0.12, 0.05, 0, 14, 0, 0.9, 0.08, 0, 0, 0.1, 0, 0.95, 0, 12]),
];

ColorFilter cameraColorFilter(int i) => ColorFilter.matrix([...cameraFilters[i].$2, 0, 0, 0, 1, 0]);

Uint8List encodeRgbaJpeg((Uint8List, int, int) a) => img.encodeJpg(
      img.Image.fromBytes(width: a.$2, height: a.$3, bytes: a.$1.buffer, numChannels: 4, order: img.ChannelOrder.rgba),
      quality: 82,
    );

/// Live camera with filters. Pops with JPEG bytes, or null if closed.
class CameraScreen extends StatefulWidget {
  const CameraScreen({super.key});

  static Future<Uint8List?> open(BuildContext context) => Navigator.of(context, rootNavigator: true)
      .push<Uint8List>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => const CameraScreen()));

  @override
  State<CameraScreen> createState() => _CameraScreenState();
}

class _CameraScreenState extends State<CameraScreen> with WidgetsBindingObserver {
  List<CameraDescription> _cameras = const [];
  CameraController? _ctrl;
  CameraLensDirection _facing = CameraLensDirection.front;
  Uint8List? _still;
  bool _mirror = false;
  int _filter = 0;
  bool _busy = false;
  String _error = '';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _ctrl?.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // The camera must be released while the app is in the background.
    if (state == AppLifecycleState.inactive) {
      _stop();
    } else if (state == AppLifecycleState.resumed && _still == null && _ctrl == null) {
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
      final ctrl = CameraController(desc, ResolutionPreset.high, enableAudio: false);
      await ctrl.initialize();
      if (!mounted) return await ctrl.dispose();
      setState(() {
        _ctrl = ctrl;
        _error = '';
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'No camera access. Pick a photo from your gallery instead.');
    }
  }

  Future<void> _flip() async {
    _stop();
    _facing = _facing == CameraLensDirection.front ? CameraLensDirection.back : CameraLensDirection.front;
    await _start();
  }

  Future<void> _shoot() async {
    final ctrl = _ctrl;
    if (ctrl == null || _busy) return;
    setState(() => _busy = true);
    try {
      final bytes = await (await ctrl.takePicture()).readAsBytes();
      _mirror = ctrl.description.lensDirection == CameraLensDirection.front;
      _stop();
      setState(() => _still = bytes);
    } catch (e) {
      setState(() => _error = 'Could not take the photo.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _gallery() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1280, maxHeight: 1280);
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    _mirror = false;
    _stop();
    setState(() {
      _still = bytes;
      _error = '';
    });
  }

  void _retake() {
    setState(() => _still = null);
    _start();
  }

  // Bakes the filter (and the selfie mirror) into a JPEG no larger than 1280 px.
  Future<void> _use() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final codec = await ui.instantiateImageCodec(_still!);
      final source = (await codec.getNextFrame()).image;
      final longest = source.width > source.height ? source.width : source.height;
      final scale = longest > 1280 ? 1280 / longest : 1.0;
      final w = (source.width * scale).round();
      final h = (source.height * scale).round();
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder);
      if (_mirror) {
        canvas.translate(w.toDouble(), 0);
        canvas.scale(-1, 1);
      }
      canvas.drawImageRect(
        source,
        Rect.fromLTWH(0, 0, source.width.toDouble(), source.height.toDouble()),
        Rect.fromLTWH(0, 0, w.toDouble(), h.toDouble()),
        Paint()
          ..colorFilter = cameraColorFilter(_filter)
          ..filterQuality = FilterQuality.medium,
      );
      final out = await recorder.endRecording().toImage(w, h);
      final raw = (await out.toByteData(format: ui.ImageByteFormat.rawRgba))!.buffer.asUint8List();
      final jpeg = await compute(encodeRgbaJpeg, (raw, w, h));
      source.dispose();
      out.dispose();
      if (mounted) Navigator.pop(context, jpeg);
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'Could not process that photo.';
        });
      }
    }
  }

  Widget _round(String icon, String label, VoidCallback? onTap, {double size = 52, Color? color}) => Semantics(
        button: true,
        label: label,
        child: Material(
          color: color ?? Colors.white12,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: SizedBox(width: size, height: size, child: Center(child: MigIcon(icon, size: size * .46, color: Colors.white))),
          ),
        ),
      );

  Widget _view() {
    if (_still != null) {
      return Transform.flip(flipX: _mirror, child: Image.memory(_still!, fit: BoxFit.contain, gaplessPlayback: true));
    }
    if (_ctrl != null) return CameraPreview(_ctrl!);
    return Padding(
      padding: const EdgeInsets.all(32),
      child: Text(_error.isEmpty ? 'Starting camera…' : _error, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70, fontWeight: FontWeight.w700)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final reviewing = _still != null;
    return Scaffold(
      backgroundColor: const Color(0xFF05070B),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(10),
              child: Row(
                children: [
                  _round('close', 'Close camera', () => Navigator.pop(context), size: 44),
                  const Spacer(),
                  if (!reviewing) _round('flip', 'Switch camera', _ctrl == null ? null : _flip, size: 44),
                ],
              ),
            ),
            Expanded(child: Center(child: ColorFiltered(colorFilter: cameraColorFilter(_filter), child: _view()))),
            SizedBox(
              height: 52,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                children: [
                  for (var i = 0; i < cameraFilters.length; i++)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(cameraFilters[i].$1),
                        selected: i == _filter,
                        showCheckmark: false,
                        selectedColor: Colors.white,
                        backgroundColor: const Color(0xFF1B2232),
                        labelStyle: TextStyle(color: i == _filter ? const Color(0xFF0B1220) : Colors.white, fontWeight: FontWeight.w700),
                        side: BorderSide.none,
                        onSelected: (_) => setState(() => _filter = i),
                      ),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  _round('image', 'Choose from gallery', _gallery),
                  if (reviewing)
                    _round('check', 'Use photo', _busy ? null : _use, size: 76, color: const Color(0xFFFF2E63))
                  else
                    Semantics(
                      button: true,
                      label: 'Take photo',
                      child: GestureDetector(
                        onTap: _shoot,
                        child: Container(
                          width: 76,
                          height: 76,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: _busy ? Colors.white54 : Colors.white,
                            border: Border.all(color: Colors.white38, width: 5),
                          ),
                        ),
                      ),
                    ),
                  if (reviewing) _round('refresh', 'Retake', _retake) else const SizedBox(width: 52),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
