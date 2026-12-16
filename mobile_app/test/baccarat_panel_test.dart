import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mig33_app/core/theme.dart';
import 'package:mig33_app/widgets/baccarat_panel.dart';

void main() {
  testWidgets('Baccarat panel lays out on a small phone and takes bets', (tester) async {
    tester.view.physicalSize = const Size(720, 1400);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    const game = {
      'type': 'baccarat', 'roomId': 3, 'minBet': 100, 'maxTotal': 500000,
      'chips': [100, 500, 1000, 5000, 10000, 50000],
    };
    for (final dark in [false, true]) {
      await tester.pumpWidget(MaterialApp(
        theme: dark ? buildMigDarkTheme() : buildMigLightTheme(),
        home: const Scaffold(body: SingleChildScrollView(child: BaccaratPanel(app: null, game: game))),
      ));
      await tester.pump(const Duration(milliseconds: 100));
      expect(tester.takeException(), isNull);
      expect(find.text('Place a bet'), findsOneWidget);
      await tester.tap(find.text('Banker'));
      await tester.pump();
      await tester.tap(find.text('Tie'));
      await tester.pump();
      expect(find.text('Deal 2,000'), findsOneWidget);
      await tester.tap(find.text('Clear'));
      await tester.pump();
      expect(find.text('Place a bet'), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });
}
