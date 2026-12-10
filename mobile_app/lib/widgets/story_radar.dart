import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'mig_icons.dart';
import 'mig_widgets.dart';

/// Current position, asking for permission only when the user taps a location feature.
Future<(double, double)?> myPosition() async {
  try {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) return null;
    final p = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.low, timeLimit: Duration(seconds: 10)),
    );
    return (p.latitude, p.longitude);
  } catch (_) {
    return null;
  }
}

class _Spot {
  final int group;
  final Map<String, dynamic> owner;
  final String place;
  final double km;
  final double bearing;
  _Spot(this.group, this.owner, this.place, this.km, this.bearing);

  String get label => '${place.isEmpty ? '' : '$place · '}${km < 2 ? 'close by' : '${km.round()} km'}';
}

/// Friends' located stories around you. Pops with the tapped group's index.
/// Your own position stays on the phone.
class StoryRadar extends StatefulWidget {
  final List<Map<String, dynamic>> groups;
  const StoryRadar({super.key, required this.groups});

  @override
  State<StoryRadar> createState() => _StoryRadarState();
}

class _StoryRadarState extends State<StoryRadar> {
  List<_Spot>? _spots;
  bool _denied = false;

  @override
  void initState() {
    super.initState();
    _locate();
  }

  Future<void> _locate() async {
    final me = await myPosition();
    if (!mounted) return;
    if (me == null) return setState(() => _denied = true);
    final spots = <_Spot>[];
    for (var i = 0; i < widget.groups.length; i++) {
      final g = widget.groups[i];
      if (g['mine'] == true) continue;
      final located = (g['stories'] as List).whereType<Map>().where((s) => s['lat'] != null && s['lng'] != null);
      if (located.isEmpty) continue;
      final s = located.last;
      final lat = (s['lat'] as num).toDouble();
      final lng = (s['lng'] as num).toDouble();
      final km = Geolocator.distanceBetween(me.$1, me.$2, lat, lng) / 1000;
      final bearing = math.atan2((lng - me.$2) * math.cos(me.$1 * math.pi / 180), lat - me.$1);
      spots.add(_Spot(i, g, '${s['place'] ?? ''}', km, bearing));
    }
    spots.sort((a, b) => a.km.compareTo(b.km));
    setState(() => _spots = spots);
  }

  @override
  Widget build(BuildContext context) {
    final spots = _spots ?? const <_Spot>[];
    final far = spots.fold<double>(5, (m, s) => math.max(m, s.km));
    final status = _denied
        ? 'Allow location to see who is near.'
        : _spots == null
            ? 'Finding you…'
            : spots.isEmpty
                ? 'No friend has shared a location in the last 24 hours.'
                : '${spots.length} on the map';
    return Scaffold(
      backgroundColor: const Color(0xFF07111D),
      appBar: AppBar(backgroundColor: const Color(0xFF07111D), foregroundColor: Colors.white, title: const Text('Story radar')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(status, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70)),
          const SizedBox(height: 14),
          AspectRatio(
            aspectRatio: 1,
            child: LayoutBuilder(
              builder: (context, box) {
                final side = box.maxWidth;
                return Stack(
                  children: [
                    Positioned.fill(child: CustomPaint(painter: _ScopePainter())),
                    for (final s in spots)
                      () {
                        // Log scale keeps neighbours apart while friends abroad still fit.
                        final d = (.12 + .30 * (math.log(1 + s.km) / math.log(1 + far))) * side;
                        return Positioned(
                          left: side / 2 + d * math.sin(s.bearing) - 20,
                          top: side / 2 - d * math.cos(s.bearing) - 20,
                          child: GestureDetector(
                            onTap: () => Navigator.pop(context, s.group),
                            child: MigAvatar(
                              avatar: s.owner['avatar'] is Map ? Map<String, dynamic>.from(s.owner['avatar'] as Map) : const {},
                              name: '${s.owner['username']}',
                              size: 40,
                            ),
                          ),
                        );
                      }(),
                  ],
                );
              },
            ),
          ),
          const SizedBox(height: 14),
          for (final s in spots)
            Card(
              color: Colors.white10,
              child: ListTile(
                leading: const MigIcon('pin', color: Color(0xFF5EEAD4)),
                title: Text('${s.owner['username']}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                trailing: Text(s.label, style: const TextStyle(color: Colors.white60)),
                onTap: () => Navigator.pop(context, s.group),
              ),
            ),
        ],
      ),
    );
  }
}

class _ScopePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final ring = Paint()
      ..style = PaintingStyle.stroke
      ..color = const Color(0x445EEAD4);
    for (var i = 1; i <= 3; i++) {
      canvas.drawCircle(c, size.width / 2 * i / 3 - 1, ring);
    }
    canvas.drawCircle(c, 7, Paint()..color = const Color(0xFF5EEAD4));
    canvas.drawCircle(c, 14, Paint()..color = const Color(0x335EEAD4));
  }

  @override
  bool shouldRepaint(_ScopePainter old) => false;
}
