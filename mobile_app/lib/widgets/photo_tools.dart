import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../screens/camera_screen.dart';
import 'mig_icons.dart';

String photoUrl(AppState app, String url) => url.startsWith('/') ? '${app.api.baseUrl}$url' : url;

String _mimeOf(List<int> b) {
  if (b.length > 3 && b[0] == 0x89 && b[1] == 0x50) return 'image/png';
  if (b.length > 3 && b[0] == 0x47 && b[1] == 0x49) return 'image/gif';
  if (b.length > 11 && b[0] == 0x52 && b[8] == 0x57) return 'image/webp';
  return 'image/jpeg';
}

/// Camera / Gallery sheet, then upload. Returns the server path, or null if cancelled or failed.
Future<String?> pickAndUploadPhoto(BuildContext context, AppState app) async {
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
  if (source == ImageSource.camera) return snapAndUploadPhoto(context, app);
  try {
    final file = await ImagePicker().pickImage(source: source, maxWidth: 1280, maxHeight: 1280, imageQuality: 80);
    if (file == null) return null;
    return await _upload(app, await file.readAsBytes());
  } catch (e) {
    app.showToast(e.toString(), isError: true);
    return null;
  }
}

/// Straight to the in-app camera, for stories.
Future<String?> snapAndUploadPhoto(BuildContext context, AppState app) async {
  final bytes = await CameraScreen.open(context);
  return bytes == null ? null : _upload(app, bytes);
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
