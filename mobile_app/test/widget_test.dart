import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mig33_app/core/app_state.dart';
import 'package:mig33_app/screens/onboarding_screen.dart';
import 'package:mig33_app/widgets/room_game_panel.dart';

/// A real card face, looked up by file name (e.g. 'KH' is the king of hearts).
/// A card showing its face, e.g. `KH` or `2H`.
Finder card(String code) {
  const suits = {'S': '♠', 'H': '♥', 'D': '♦', 'C': '♣'};
  final rank = code.substring(0, code.length - 1), suit = suits[code[code.length - 1]];
  return find.byWidgetPredicate((w) => w is PlayingCardWidget && !w.faceDown && w.rank == rank && w.suit == suit);
}

/// The pictured face, which only J, Q and K have.
Finder picture(String code) => find.byWidgetPredicate((w) => w is Image && w.image is AssetImage && (w.image as AssetImage).assetName == 'assets/cards/$code.png');

void main() {
  testWidgets('Onboarding: Skip lands on the location, contacts and analytics choices, and no means no', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final app = AppState();
    await tester.pumpWidget(MaterialApp(home: OnboardingScreen(app: app)));
    expect(find.text('Meet your mig33 buddy'), findsOneWidget);
    await tester.tap(find.text('Skip'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(find.text('Turn on location'), findsOneWidget);
    expect(find.text('Skip'), findsNothing);
    await tester.tap(find.text('Not now'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(find.text('Find your friends'), findsOneWidget);
    await tester.tap(find.text('Not now'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    await tester.tap(find.text('No thanks'));
    await tester.pump(const Duration(milliseconds: 200));
    expect(app.analyticsAllowed, isFalse);
    expect(app.onboardingSeen, isTrue);
  });

  testWidgets('Royale Battle native table renders betting options', (tester) async {
    String? sentCmd;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: RoomGamePanel(
            game: {
              'type': 'royalebattle',
              'label': 'Royale Battle',
              'icon': '⚔️',
              'state': 'betting',
              'tallies': {'red': 3, 'blue': 2},
              'history': [
                {'side': 'red', 'handCode': 'J'},
                {'side': 'blue', 'handCode': ''},
              ],
              'sides': {
                'red': {'count': 2, 'total': 1000},
                'blue': {'count': 0, 'total': 0},
              },
              'categories': {},
            },
            onCommand: (c) => sentCmd = c,
          ),
        ),
      ),
    ));
    expect(find.text('Red'), findsOneWidget);
    expect(find.text('Blue'), findsOneWidget);
    expect(find.text('Tirel'), findsOneWidget);
    await tester.tap(find.text('Red'));
    await tester.pump();
    await tester.tap(find.textContaining('Bet 500 on RED'));
    await tester.pump();
    expect(sentCmd, '!bet red 500');
  });

  testWidgets('LowCard renders actual playing cards with rank and suit', (tester) async {
    String? sentCmd;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: RoomGamePanel(
          game: {
            'type': 'lowcard',
            'label': 'LowCard',
            'icon': '🃏',
            'state': 'drawing',
            'round': 1,
            'bet': 10,
            'pot': 20,
            'players': [
              {
                'id': 1,
                'name': 'alice',
                'alive': true,
                'drawn': true,
                'card': 'K♥',
                'cardObj': {'rank': 'K', 'suit': '♥', 'value': 13, 'isRed': true, 'isLowest': false},
              },
              {
                'id': 2,
                'name': 'bob',
                'alive': true,
                'drawn': false,
                'card': null,
              },
            ],
          },
          selfUserId: 2,
          onCommand: (c) => sentCmd = c,
        ),
      ),
    ));
    expect(card('KH'), findsOneWidget);
    expect(picture('KH'), findsOneWidget);
    await tester.tap(find.textContaining('Draw Card'));
    await tester.pump();
    expect(sentCmd, '!d');
  });

  testWidgets('Royale Battle slowly reveals cards over time before showing winner', (tester) async {
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: RoomGamePanel(
            game: {
              'type': 'royalebattle',
              'label': 'Royale Battle',
              'icon': '⚔️',
              'state': 'reveal',
              'round': 4,
              'remainingMs': 9000,
              'revealDurationMs': 9000,
              'tallies': {'red': 2, 'blue': 2},
              'history': [],
              'sides': {'red': {'count': 1, 'total': 500}, 'blue': {'count': 0, 'total': 0}},
              'categories': {},
              'reveal': {
                'redCards': [
                  {'rank': 'A', 'suit': '♥', 'isRed': true},
                  {'rank': 'K', 'suit': '♠', 'isRed': false},
                  {'rank': 'Q', 'suit': '♣', 'isRed': false},
                ],
                'blueCards': [
                  {'rank': '7', 'suit': '♦', 'isRed': true},
                  {'rank': '4', 'suit': '♠', 'isRed': false},
                  {'rank': '2', 'suit': '♥', 'isRed': true},
                ],
                'redHand': 'High Card',
                'blueHand': 'High Card',
                'winSide': 'red',
                'winHandKey': 'high',
                'winHandName': 'High Card',
                'winners': [{'name': 'asha', 'payout': 900}],
              },
            },
            onCommand: (_) {},
          ),
        ),
      ),
    ));

    // At t = 0, cards are still face-down and revealing
    expect(find.textContaining('Revealing cards'), findsOneWidget);
    expect(card('AH'), findsNothing);
    expect(card('2H'), findsNothing);

    // Pump incrementally (like real frames) to t = 1.2s: Red #1 ('A') has flipped while Blue #3 ('2') is still face-down
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(card('AH'), findsOneWidget);
    expect(card('2H'), findsNothing);
    expect(find.textContaining('Revealing cards'), findsOneWidget);

    // Advance past full staggered reveal (~4.6s total)
    for (int i = 0; i < 18; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(card('AH'), findsOneWidget);
    expect(card('7D'), findsOneWidget);
    expect(picture('7D'), findsOneWidget);
    expect(picture('KS'), findsOneWidget);
    expect(card('2H'), findsOneWidget);
    expect(find.textContaining('RED won'), findsOneWidget);
  });
}
