import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mig33_app/core/app_state.dart';
import 'package:mig33_app/core/models.dart';
import 'package:mig33_app/screens/chat_screen.dart';
import 'package:mig33_app/widgets/emojis.dart';

void main() {
  test('Emoji tokens become pictures and previews', () {
    final spans = withEmojis([const TextSpan(text: 'hi :panda_happy: and :ass_wink:!')]);
    final parts = (spans.single as TextSpan).children!;
    expect(parts.whereType<WidgetSpan>().length, 2);
    expect(emojiText('ok :momo_love:'), 'ok 🙂');
    expect(emojiText('not :one_of: ours'), 'not :one_of: ours');
  });

  testWidgets('Chat keeps your place while you read, and follows the keyboard', (tester) async {
    tester.view.physicalSize = const Size(360, 720);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final app = AppState();
    final session = OpenChatSession(MigRoom.fromJson({'id': 1, 'name': 'Lobby', 'slug': 'lobby', 'capacity': 25}));
    MigMessage message(int id) => MigMessage(id: id, roomId: 1, userId: 5, isSystem: true, content: 'line $id');
    session.messages.addAll([for (var i = 1; i <= 60; i++) message(i)]);

    var tick = 0;
    late StateSetter rebuild;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: StatefulBuilder(builder: (_, setState) {
          rebuild = setState;
          return ChatScreen(app: app, session: session, key: const ValueKey('chat'));
        }),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.text('line 60'), findsOneWidget);

    // Scroll up, then let a new message arrive.
    await tester.drag(find.text('line 55'), const Offset(0, 400));
    await tester.pumpAndSettle();
    expect(find.text('line 60'), findsNothing);
    expect(session.holdHistory, isTrue);
    session.messages.add(message(61));
    rebuild(() => tick++);
    await tester.pumpAndSettle();
    expect(find.text('line 61'), findsNothing);
    expect(find.text('↓ 1 new'), findsOneWidget);

    await tester.tap(find.text('↓ 1 new'));
    await tester.pumpAndSettle();
    expect(find.text('line 61'), findsOneWidget);
    expect(session.holdHistory, isFalse);

    // The keyboard takes the bottom 300px; the newest line stays above it.
    tester.view.viewInsets = const FakeViewPadding(bottom: 300);
    await tester.pumpAndSettle();
    expect(tester.getBottomLeft(find.text('line 61')).dy, lessThan(720 - 300));
    expect(tester.getBottomLeft(find.byType(TextField)).dy, lessThan(720 - 300));
    expect(tester.takeException(), isNull);
  });
}
