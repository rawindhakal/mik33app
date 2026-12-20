import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

/// "How to play" guides. The text is served by the site (/howto.json), the same file the web app reads.
List<Map<String, dynamic>>? _cache;

Future<List<Map<String, dynamic>>> _load(String baseUrl) async {
  if (_cache != null) return _cache!;
  final res = await http.get(Uri.parse('$baseUrl/howto.json')).timeout(const Duration(seconds: 12));
  if (res.statusCode != 200) throw Exception('HTTP ${res.statusCode}');
  final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
  return _cache = (data['games'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
}

/// Opens one game's guide ([id]), or the list of every game when [id] is empty.
void showHowTo(BuildContext context, String baseUrl, {String id = ''}) {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: const Color(0xFF0B1020),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => FractionallySizedBox(heightFactor: .78, child: _HowTo(baseUrl: baseUrl, id: id)),
  );
}

class _HowTo extends StatefulWidget {
  final String baseUrl, id;
  const _HowTo({required this.baseUrl, required this.id});
  @override
  State<_HowTo> createState() => _HowToState();
}

class _HowToState extends State<_HowTo> {
  late String _id = widget.id;
  late final Future<List<Map<String, dynamic>>> _games = _load(widget.baseUrl);

  static const _white = TextStyle(color: Colors.white, fontSize: 14, height: 1.45);

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: FutureBuilder<List<Map<String, dynamic>>>(
        future: _games,
        builder: (context, snap) {
          if (snap.hasError) return const Center(child: Text('Could not load the guide. Check your connection.', style: _white));
          if (!snap.hasData) return const Center(child: CircularProgressIndicator());
          final games = snap.data!;
          final match = games.where((g) => g['id'] == _id);
          return ListView(padding: const EdgeInsets.all(18), children: match.isEmpty ? _list(games) : _detail(match.first));
        },
      ),
    );
  }

  List<Widget> _list(List<Map<String, dynamic>> games) {
    String group = '';
    final out = <Widget>[const Text('❓ How to play', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900))];
    for (final g in games) {
      if (g['group'] != group) {
        group = '${g['group']}';
        out.add(Padding(padding: const EdgeInsets.only(top: 14, bottom: 4), child: Text(group.toUpperCase(), style: const TextStyle(color: Colors.white54, fontSize: 11.5, fontWeight: FontWeight.w800))));
      }
      out.add(ListTile(
        contentPadding: EdgeInsets.zero,
        dense: true,
        leading: Text('${g['icon']}', style: const TextStyle(fontSize: 22)),
        title: Text('${g['name']}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
        trailing: const Icon(Icons.chevron_right_rounded, color: Colors.white38),
        onTap: () => setState(() => _id = '${g['id']}'),
      ));
    }
    return out;
  }

  List<Widget> _detail(Map<String, dynamic> g) {
    final steps = (g['steps'] as List).map((e) => '$e').toList();
    return [
      Row(children: [
        IconButton(onPressed: () => setState(() => _id = ''), icon: const Icon(Icons.arrow_back_rounded, color: Colors.white)),
        Expanded(child: Text('${g['icon']} ${g['name']}', style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w900))),
      ]),
      const SizedBox(height: 8),
      Text('🎯 ${g['goal']}', style: _white.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 10),
      for (var i = 0; i < steps.length; i++)
        Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 24, child: Text('${i + 1}.', style: _white.copyWith(color: Colors.white60))),
          Expanded(child: Text(steps[i], style: _white)),
        ])),
      Container(
        margin: const EdgeInsets.only(top: 6),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0x33F59E0B), borderRadius: BorderRadius.circular(14)),
        child: Text('🏆 ${g['win']}', style: _white.copyWith(fontWeight: FontWeight.w800)),
      ),
      const SizedBox(height: 14),
      FilledButton(onPressed: () => Navigator.pop(context), child: const Text('Got it')),
    ];
  }
}
