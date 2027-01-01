import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

/// Pictures that live on the server instead of inside the APK (emojis, playing cards). Each one is
/// downloaded once and kept on the phone; [prefetch] fetches them all quietly on first run.
class ServerFiles {
  ServerFiles._();
  static final ServerFiles I = ServerFiles._();

  String base = '';
  Directory? _dir;
  final Map<String, Future<File?>> _files = {};
  /// Files already on the phone, so they draw at once without a placeholder.
  final Map<String, File> ready = {};
  bool _prefetching = false;

  Future<Directory> _root() async => _dir ??= Directory('${(await getApplicationSupportDirectory()).path}/server_files');

  /// [path] is the address on the server, e.g. `emojis/momo_happy.png`.
  Future<File?> get(String path) => _files.putIfAbsent(path, () async {
    try {
      final file = File('${(await _root()).path}/$path');
      if (await file.exists()) return ready[path] = file;
      if (base.isEmpty) throw StateError('no server');
      final res = await http.get(Uri.parse('$base/$path')).timeout(const Duration(seconds: 20));
      final isImage = (res.headers['content-type'] ?? '').startsWith('image/');
      if (res.statusCode != 200 || !isImage || res.bodyBytes.isEmpty) throw StateError('not there');
      await file.parent.create(recursive: true);
      // Written aside first, so a lost connection never leaves half a picture behind.
      final part = File('${file.path}.part');
      await part.writeAsBytes(res.bodyBytes, flush: true);
      return ready[path] = await part.rename(file.path);
    } catch (_) {
      unawaited(Future(() => _files.remove(path))); // try again next time it is asked for
      return null;
    }
  });

  /// Downloads whatever is still missing, a few at a time. Safe to call on every start.
  Future<void> prefetch(List<String> paths) async {
    if (_prefetching) return;
    _prefetching = true;
    try {
      var next = 0, misses = 0;
      Future<void> worker() async {
        // A run of failures means there is no connection: stop and leave the rest for next time.
        while (next < paths.length && misses < 12) {
          final got = await get(paths[next++]);
          misses = got == null ? misses + 1 : 0;
        }
      }
      await Future.wait([for (var i = 0; i < 4; i++) worker()]);
    } finally {
      _prefetching = false;
    }
  }
}

/// A picture from [ServerFiles]. Shows [fallback] (or empty space) until it is on the phone.
class ServerImage extends StatelessWidget {
  final String path;
  final double? width, height;
  final BoxFit? fit;
  final String? semanticLabel;
  final Widget? fallback;
  const ServerImage(this.path, {super.key, this.width, this.height, this.fit, this.semanticLabel, this.fallback});

  Widget _blank() => SizedBox(width: width, height: height, child: fallback);

  Widget _show(File f) => Image.file(f,
      width: width, height: height, fit: fit, semanticLabel: semanticLabel,
      filterQuality: FilterQuality.medium, gaplessPlayback: true, errorBuilder: (_, _, _) => _blank());

  @override
  Widget build(BuildContext context) {
    final have = ServerFiles.I.ready[path];
    if (have != null) return _show(have);
    return FutureBuilder<File?>(
      future: ServerFiles.I.get(path),
      builder: (_, snap) => snap.data == null ? _blank() : _show(snap.data!),
    );
  }
}
