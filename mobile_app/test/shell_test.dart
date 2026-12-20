import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mig33_app/core/app_state.dart';
import 'package:mig33_app/core/models.dart';
import 'package:mig33_app/core/theme.dart';
import 'package:mig33_app/screens/main_shell.dart';
import 'package:mig33_app/screens/me_screen.dart';
import 'package:mig33_app/widgets/mig_icons.dart';

void main() {
  testWidgets('every section lays out on a small phone and Me lists no option twice', (tester) async {
    tester.view.physicalSize = const Size(720, 1400);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    final app = AppState()
      ..me = const MigUser(id: 1, username: 'a_rather_long_username_x', displayName: 'A Rather Long Display Name Here', role: 'super_admin', level: 1000, mikCredit: 123456789, footprints: 4321);
    for (final dark in [false, true]) {
      await tester.pumpWidget(MaterialApp(key: ValueKey(dark), theme: dark ? buildMigDarkTheme() : buildMigLightTheme(), home: MainShell(app: app)));
      for (var tab = 0; tab <= 5; tab++) {
        app.selectBottomTab(tab);
        // The tab pager slides to the new page over a few frames.
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));
        await tester.pump(const Duration(milliseconds: 300));
        expect(tester.takeException(), isNull, reason: 'section $tab, dark $dark');
      }
    }

    expect(find.byType(MeScreen), findsOneWidget);
    // The old option lists now live in the side bar, behind the Menu button.
    expect(find.text('Settings'), findsNothing);
    await tester.tap(find.byWidgetPredicate((w) => w is MigIcon && w.name == 'menu').first);
    await tester.pump(const Duration(milliseconds: 400));
    for (final label in ['Friends', 'Discover people', 'Leaderboards', 'Announcements', 'Avatar maker', 'Store', 'Settings', 'Log out']) {
      await tester.scrollUntilVisible(find.text(label), 200, scrollable: find.descendant(of: find.byKey(const ValueKey('side-menu-list')), matching: find.byType(Scrollable)));
      expect(find.text(label), findsOneWidget, reason: label);
    }
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 30));
  });
}
