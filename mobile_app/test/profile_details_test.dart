import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mig33_app/widgets/profile_details.dart';

void main() {
  testWidgets('a full profile lays out on a narrow phone', (tester) async {
    tester.view.physicalSize = const Size(360, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final data = {
      'user': {'createdAt': '2026-01-05 10:00:00', 'loginStreak': 12, 'footprints': 4, 'giftsReceived': 1500000, 'xp': 900},
      'achievements': [for (var i = 0; i < 6; i++) {'icon': '🏆', 'name': 'A rather long badge name $i'}],
      'gifts': [for (var i = 0; i < 12; i++) {'icon': '🌹', 'name': 'Rose', 'c': 100 + i}],
      'stats': {
        'friends': 20000, 'mutualCount': 3, 'giftsSent': 9, 'rank': 12, 'messages': 123456, 'posts': 8,
        'mutual': [for (var i = 0; i < 8; i++) {'id': i, 'username': 'very_long_username_$i', 'avatar': <String, dynamic>{}}],
        'games': {'played': 40, 'wins': 22, 'list': [{'game': 'royalebattle', 'games': 40, 'wins': 22}]},
        'topFan': {'username': 'very_long_username_fan', 'count': 31},
      },
    };
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: SingleChildScrollView(child: Padding(padding: const EdgeInsets.all(16), child: ProfileDetails(data: data, baseUrl: 'http://localhost')))),
    ));
    expect(tester.takeException(), isNull);
    expect(find.text('55%'), findsOneWidget);
    expect(find.text('Mutual friends'), findsOneWidget);
  });
}
