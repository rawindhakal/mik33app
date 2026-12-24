import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../screens/camera_screen.dart';
import 'mig_icons.dart';
import 'photo_editor.dart';

String photoUrl(AppState app, String url) => url.startsWith('/') ? '${app.api.baseUrl}$url' : url;

String _mimeOf(List<int> b) {
  if (b.length > 3 && b[0] == 0x89 && b[1] == 0x50) return 'image/png';
  if (b.length > 3 && b[0] == 0x47 && b[1] == 0x49) return 'image/gif';
  if (b.length > 11 && b[0] == 0x52 && b[8] == 0x57) return 'image/webp';
  return 'image/jpeg';
}

/// Camera / Gallery sheet, then the crop/edit screen. Returns the edited JPEG bytes (nothing is uploaded yet), or null.
Future<Uint8List?> pickLocalPhoto(BuildContext context, AppState app) async {
  final pal = MigPalette.of(context);
  final source = await showModalBottomSheet<ImageSource>(
    context: context,
    backgroundColor: pal.card,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ListTile(
            leading: const MigIcon('camera', color: MigColors.brand),
            title: Text('Camera', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
            onTap: () => Navigator.pop(ctx, ImageSource.camera),
          ),
          ListTile(
            leading: const MigIcon('image', color: MigColors.brand),
            title: Text('Gallery', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
            onTap: () => Navigator.pop(ctx, ImageSource.gallery),
          ),
          const SizedBox(height: 8),
        ],
      ),
    ),
  );
  if (source == null || !context.mounted) return null;
  try {
    Uint8List? bytes;
    if (source == ImageSource.camera) {
      final shot = await CameraScreen.open(context);
      bytes = shot == null ? null : Uint8List.fromList(shot);
    } else {
      final file = await ImagePicker().pickImage(source: source, maxWidth: 1600, maxHeight: 1600, imageQuality: 90);
      bytes = file == null ? null : await file.readAsBytes();
    }
    if (bytes == null || !context.mounted) return null;
    return await PhotoEditor.open(context, bytes);
  } catch (e) {
    app.showToast(e.toString(), isError: true);
    return null;
  }
}

/// Pick, edit and upload in one go (no progress UI). Returns the server path, or null.
Future<String?> pickAndUploadPhoto(BuildContext context, AppState app) async {
  final bytes = await pickLocalPhoto(context, app);
  return bytes == null ? null : _upload(app, bytes);
}

/// Straight to the in-app camera, for stories.
Future<String?> snapAndUploadPhoto(BuildContext context, AppState app) async {
  final shot = await CameraScreen.open(context);
  if (shot == null || !context.mounted) return null;
  final edited = await PhotoEditor.open(context, Uint8List.fromList(shot));
  return edited == null ? null : _upload(app, edited);
}

Future<String?> _upload(AppState app, List<int> bytes) async {
  try {
    if (bytes.length > 2 * 1024 * 1024) {
      app.showToast('That photo is too large (max 2 MB)', isError: true);
      return null;
    }
    app.showToast('Uploading photo…');
    final res = await app.api.post('/uploads/image', {'data': 'data:${_mimeOf(bytes)};base64,${base64Encode(bytes)}'});
    return res['url']?.toString();
  } catch (e) {
    app.showToast(e.toString(), isError: true);
    return null;
  }
}

/// A photo going up: shown from the device straight away, with a round progress ring.
class PhotoUpload extends ChangeNotifier {
  final Uint8List bytes;
  int pct = 0;
  bool failed = false;
  String? url;
  String caption = '';
  PhotoUpload(this.bytes);

  Future<void> start(AppState app) async {
    failed = false;
    pct = 0;
    notifyListeners();
    try {
      if (bytes.length > 2 * 1024 * 1024) throw 'That photo is too large (max 2 MB)';
      final res = await app.api.postWithProgress(
        '/uploads/image',
        {'data': 'data:${_mimeOf(bytes)};base64,${base64Encode(bytes)}'},
        (p) {
          pct = p;
          notifyListeners();
        },
      );
      url = res['url']?.toString();
      if (url == null || url!.isEmpty) throw 'Upload failed';
    } catch (e) {
      failed = true;
      app.showToast(e.toString(), isError: true);
    }
    notifyListeners();
  }
}

/// The local photo with a round progress ring on top until it is uploaded (tap to retry when it fails).
class UploadThumb extends StatelessWidget {
  final PhotoUpload upload;
  final VoidCallback onRetry;
  final double? width;
  final double? height;
  final BorderRadius radius;
  const UploadThumb({super.key, required this.upload, required this.onRetry, this.width, this.height, this.radius = const BorderRadius.all(Radius.circular(14))});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: upload,
      builder: (_, _) {
        final done = upload.url != null;
        return ClipRRect(
          borderRadius: radius,
          child: SizedBox(
            width: width,
            height: height,
            child: Stack(
              fit: StackFit.passthrough,
              children: [
                Image.memory(upload.bytes, fit: BoxFit.cover, width: width, height: height, gaplessPlayback: true),
                if (!done)
                  Positioned.fill(
                    child: GestureDetector(
                      onTap: upload.failed ? onRetry : null,
                      child: ColoredBox(
                        color: Colors.black45,
                        child: Center(
                          child: upload.failed
                              ? const Column(mainAxisSize: MainAxisSize.min, children: [
                                  Icon(Icons.refresh_rounded, color: Colors.white, size: 28),
                                  Text('Tap to retry', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                                ])
                              : SizedBox(
                                  width: 44,
                                  height: 44,
                                  child: Stack(alignment: Alignment.center, children: [
                                    CircularProgressIndicator(value: upload.pct / 100, strokeWidth: 4, color: Colors.white, backgroundColor: Colors.white30),
                                    Text('${upload.pct}%', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800)),
                                  ]),
                                ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Rounded photo thumbnail that opens full screen with pinch-zoom.
class MigPhoto extends StatelessWidget {
  final AppState app;
  final String url;
  final double maxHeight;
  final double? width;
  const MigPhoto({super.key, required this.app, required this.url, this.maxHeight = 220, this.width});

  @override
  Widget build(BuildContext context) {
    final full = photoUrl(app, url);
    return GestureDetector(
      onTap: () => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white),
          body: Center(child: InteractiveViewer(maxScale: 5, child: Image.network(full))),
        ),
      )),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: maxHeight, minHeight: 80, minWidth: 120),
          child: Image.network(
            full,
            width: width,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => const Padding(padding: EdgeInsets.all(16), child: Text('Photo unavailable')),
          ),
        ),
      ),
    );
  }
}

/// Upload a picture that is already on the device. Returns the server path, or null (the error is shown).
Future<String?> uploadPhotoBytes(AppState app, List<int> bytes) => _upload(app, bytes);
