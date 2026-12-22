// A small OpenStreetMap view with one pin, for event locations.
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/theme.dart';

const double _tile = 256;

Future<void> openDirections(num lat, num lon) => launchUrl(Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$lat,$lon'), mode: LaunchMode.externalApplication);

/// With [onChanged] the map can be dragged under the pin; without it, it is a picture.
class MapView extends StatefulWidget {
  final double lat, lon;
  final int zoom;
  final void Function(double lat, double lon)? onChanged;
  const MapView({super.key, required this.lat, required this.lon, this.zoom = 15, this.onChanged});
  @override
  State<MapView> createState() => _MapViewState();
}

class _MapViewState extends State<MapView> {
  late double _lat = widget.lat, _lon = widget.lon;
  late int _zoom = widget.zoom;

  @override
  void didUpdateWidget(MapView old) {
    super.didUpdateWidget(old);
    if (old.lat != widget.lat || old.lon != widget.lon) {
      _lat = widget.lat;
      _lon = widget.lon;
    }
    if (old.zoom != widget.zoom) _zoom = widget.zoom;
  }

  (double, double) _project(double lat, double lon) {
    final s = math.sin(lat.clamp(-85, 85) * math.pi / 180);
    final size = _tile * (1 << _zoom);
    return ((lon + 180) / 360 * size, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * size);
  }

  void _pan(Offset delta) {
    final (x, y) = _project(_lat, _lon);
    final size = _tile * (1 << _zoom);
    final n = math.pi - 2 * math.pi * (y - delta.dy) / size;
    setState(() {
      _lat = 180 / math.pi * math.atan((math.exp(n) - math.exp(-n)) / 2);
      _lon = ((x - delta.dx) / size * 360) % 360 - 180;
    });
  }

  @override
  Widget build(BuildContext context) {
    final picking = widget.onChanged != null;
    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: LayoutBuilder(builder: (context, box) {
        final (cx, cy) = _project(_lat, _lon);
        final left = cx - box.maxWidth / 2, top = cy - box.maxHeight / 2;
        final max = 1 << _zoom;
        final map = Stack(children: [
          Positioned.fill(child: ColoredBox(color: MigPalette.of(context).border)),
          for (var x = (left / _tile).floor(); x * _tile < left + box.maxWidth; x++)
            for (var y = (top / _tile).floor(); y * _tile < top + box.maxHeight; y++)
              if (y >= 0 && y < max)
                Positioned(
                  key: ValueKey('$_zoom/$x/$y'),
                  left: x * _tile - left,
                  top: y * _tile - top,
                  width: _tile,
                  height: _tile,
                  child: Image.network(
                    'https://tile.openstreetmap.org/$_zoom/${x % max}/$y.png',
                    headers: const {'User-Agent': 'mig33-app/1.0'},
                    gaplessPlayback: true,
                    errorBuilder: (_, _, _) => const SizedBox.shrink(),
                  ),
                ),
          // The tip of the pin sits on the centre.
          Positioned(left: box.maxWidth / 2 - 20, top: box.maxHeight / 2 - 38, child: const Icon(Icons.location_on, size: 40, color: MigColors.brand)),
          Positioned(
            right: 8,
            top: 8,
            child: Column(children: [
              for (final step in const [1, -1])
                Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Material(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    child: InkWell(
                      onTap: () => setState(() => _zoom = (_zoom + step).clamp(3, 19)),
                      child: Padding(padding: const EdgeInsets.all(6), child: Icon(step > 0 ? Icons.add : Icons.remove, color: Colors.black87, semanticLabel: step > 0 ? 'Zoom in' : 'Zoom out')),
                    ),
                  ),
                ),
            ]),
          ),
          Positioned(
            right: 4,
            bottom: 2,
            child: Container(color: const Color(0xD9FFFFFF), padding: const EdgeInsets.symmetric(horizontal: 4), child: const Text('© OpenStreetMap contributors', style: TextStyle(fontSize: 9, color: Colors.black87))),
          ),
        ]);
        if (!picking) return map;
        return GestureDetector(onPanUpdate: (d) => _pan(d.delta), onPanEnd: (_) => widget.onChanged!(_lat, _lon), child: map);
      }),
    );
  }
}
